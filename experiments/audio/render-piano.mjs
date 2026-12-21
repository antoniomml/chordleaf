// Training only. Private CC0 Kawai attacks from VCSL, plus unrelated tones.
// None of the evaluation sequences or piano banks are read here.
import { readFileSync, openSync, writeSync, closeSync } from "node:fs";
import { join } from "node:path";
import { instrument } from "./low-register.mjs";
import { pitchFeatures } from "./voicing.mjs";
const folder = process.argv[2];
const extract = await instrument("piano");
const bytes = readFileSync(join(folder, "keys/kawai.f32"));
const samples = new Float32Array(
  bytes.buffer,
  bytes.byteOffset,
  bytes.byteLength / 4,
);
const rate = 22050;
let seed = 478;
const random = () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const int = (n) => Math.floor(random() * n);
const pick = (xs) => xs[int(xs.length)];
const pcs = Array.from({ length: 12 }, (_, k) => k);
const file = openSync(join(folder, "piano-train.f32"), "wx");
for (let batch = 0; batch < 256; batch++) {
  const length = pick([17640, 24255, 28665, 33075]);
  const audio = new Float32Array(length * 64);
  function note(k, start, n, gain) {
    if (k < 24 || k > 89) throw Error("Piano range");
    const count = Math.min(n, audio.length - start, 3 * rate);
    for (let j = 0; j < count; j++)
      audio[start + j] +=
        gain *
        samples[(k - 24) * 3 * rate + j] *
        Math.min(1, (count - j) / 500);
  }
  const chords = [];
  for (let i = 0; i < 64; i++) {
    const start = i * length,
      mask = pick([
        145, 137, 145, 137, 1169, 2193, 1161, 133, 161, 129, 149, 1185,
      ]);
    const root = int(12),
      members = pcs.filter((x) => mask & (1 << x));
    const bass = random() < 0.35 ? pick(members.slice(1)) : 0;
    chords.push([root, mask, bass]);
    const floor = pick([24, 28, 31, 36, 39, 43]);
    const low = floor + ((root + bass + 60 - floor) % 12);
    const pedal = int(0.35 * length),
      volume = 0.37 + random() * 1.25;
    const pattern = pick([1, 1, 2, 3, 4]);
    for (let j = 0; j < pattern; j++) {
      const k =
        j === 1 && pattern > 2 && random() < 0.7
          ? floor + ((root + pick(members) + 60 - floor) % 12)
          : low;
      note(
        k,
        start + Math.floor((j * length) / pattern),
        Math.floor(length / pattern) + int(0.35 * pedal),
        volume,
      );
    }
    if (random() < 0.4) note(low + 12, start, length, 0.6);
    const upper = Math.max(low + 1, pick([48, 52, 55, 59]));
    const step = random() < 0.5 ? int(0.12 * length) : int(0.02 * length);
    for (const [j, d] of members.entries()) {
      const key = upper + ((root + d + 60 - upper) % 12);
      const delay = step * j;
      note(key, start + delay, length + pedal - delay, 0.3 + random());
      if (random() < 0.38)
        note(
          key + 12,
          start + Math.floor(0.4 * length),
          Math.floor(0.55 * length),
          random() * 0.7,
        );
    }
    if (random() < 0.6) {
      const k = pick([2, 3, 4, 5, 7, 9, 10, 11]);
      note(
        60 + ((root + k) % 12),
        start + int(0.55 * length),
        Math.floor(length * (0.13 + 0.34 * random())),
        random() * 1.1,
      );
    }
    if (random() < 0.45) {
      const f = 440 * 2 ** ((55 + int(22) - 69) / 12);
      const amplitude = 1.6 * random();
      for (let j = 0; j < length; j++) {
        const t = j / rate;
        audio[start + j] +=
          amplitude * Math.sin(2 * Math.PI * f * t + 0.4 * Math.sin(35 * t));
      }
    }
    if (random() < 0.45) {
      for (let j = 0; j < length; j++) {
        const t = (j % Math.floor(length / 2)) / rate;
        audio[start + j] +=
          1.7 * Math.sin(2 * Math.PI * t * (95 - 65 * t)) * Math.exp(-20 * t) +
          (random() - 0.5) * Math.exp(-11 * t);
      }
    }
  }
  const lag = 900 + int(2500),
    echo = random() * 0.25;
  for (let j = lag; j < audio.length; j++)
    audio[j] += audio[j - lag] * echo + 0.02 * (random() - 0.5);
  const rows = extract(
    audio,
    chords.map((_, i) => ({
      label: "sound",
      start: (i * length) / rate,
      end: ((i + 1) * length) / rate,
    })),
  );
  const block = chords.flatMap(([r, m, b], i) =>
    pcs.flatMap((p) => [
      ...pitchFeatures(rows[i], p),
      (m >> ((p - r + 12) % 12)) & 1,
      Number((r + b) % 12 === p),
    ]),
  );
  writeSync(file, new Float32Array(block));
}
closeSync(file);
