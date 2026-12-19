// Procedural PCM training examples. No soundfonts, samples or user audio.
import { openSync, writeSync, closeSync } from "node:fs";
import { join } from "node:path";
import { analyzeSpectrum } from "../../src/browser-audio/tuning.js";
const shapes = [
  [0, 4, 7],
  [0, 3, 7],
  [0, 7],
  [0, 4, 7, 10],
  [0, 3, 7, 10],
  [0, 4, 7, 11],
  [0, 5, 7],
  [0, 2, 7],
  [0, 3, 6],
  [0, 4, 8],
  [0, 4, 7, 9],
  [0, 3, 7, 9],
  [0, 4, 7, 10, 2],
  [0, 3, 7, 10, 2],
  [0, 3, 6, 10],
  [0, 4, 7, 2],
];
let seed = 8372026;
const random = () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const pick = (n) => Math.floor(random() * n);
const size = 2048,
  rate = 22050;
const sine = Float32Array.from({ length: 65536 }, (_, i) =>
  Math.sin((i * Math.PI) / 32768),
);
function render(pcm, labels) {
  pcm.fill(0);
  const root = pick(12),
    type = random() < 0.42 ? pick(2) : pick(shapes.length);
  const detune = (random() - 0.5) * 0.64;
  const piano = random() < 0.5;
  function tone(midi, gain, harmonics, decay, voice = false) {
    const freq =
      440 * 2 ** ((midi + detune + (random() - 0.5) * 0.08 - 69) / 12);
    const start = voice ? 0 : pick(360);
    for (let k = 1; k <= harmonics && freq * k < 8000; k++) {
      let phase = pick(65536);
      const step =
        ((65536 * freq * k) / rate) * (1 + (piano ? 0.00008 : 0) * k * k);
      let amplitude = (gain * (0.45 + random())) / k ** (voice ? 0.9 : 1.35);
      const envelope = 1 - decay * k;
      for (let j = start; j < size; j++) {
        pcm[j] += sine[(phase | 0) & 65535] * amplitude;
        phase += step + (voice ? 0.012 * step * sine[(j * 16) & 65535] : 0);
        amplitude *= envelope;
      }
    }
  }
  labels[0] = root;
  labels[1] = type;
  for (const interval of shapes[type]) {
    labels[2 + ((root + interval) % 12)] = 1;
    const midi = 40 + ((root + interval + 8) % 12) + 12 * pick(2);
    tone(midi, 0.25 + random(), piano ? 7 : 5, piano ? 0.00005 : 0.00021);
    if (random() < 0.28) tone(midi + 12, 0.35, 3, 0.0001);
  }
  if (random() < 0.8) tone(28 + ((root + 8) % 12), 0.4 + random(), 6, 0.00005);
  // A vibrato melody may disagree with the accompaniment.
  if (random() < 0.55) tone(54 + pick(24), random() * 0.94, 6, 0.00004, true);
  if (random() < 0.3) tone(32, 0.75, 2, 0.002);
  const delay = 220 + pick(1400),
    echo = random() * 0.48,
    noise = random() ** 3 * 0.25;
  let hit = random() < 0.4 ? random() : 0;
  for (let i = 0; i < size; i++) {
    pcm[i] +=
      (noise + hit) * (random() - 0.5) +
      (i >= delay ? echo * pcm[i - delay] : 0);
    hit *= 0.997;
  }
}
const out = openSync(join(process.argv[2], "examples.f32"), "w");
const batch = 128,
  audio = new Float32Array(batch * size);
for (let b = 0; b < 1600; b++) {
  const rows = new Float32Array(batch * 26);
  for (let i = 0; i < batch; i++)
    render(
      audio.subarray(i * size, (i + 1) * size),
      rows.subarray(i * 26, i * 26 + 14),
    );
  // Only the central frame has its entire Hann window inside this example.
  const { chroma } = analyzeSpectrum(audio);
  for (let i = 0; i < batch; i++) {
    const offset = (4 * i + 2) * 12;
    rows.set(chroma.subarray(offset, offset + 12), i * 26 + 14);
  }
  writeSync(out, rows);
  if (b % 100 === 0) console.log(b * batch);
}
closeSync(out);
