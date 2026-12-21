import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { partialFeatures as register, instrument } from "./low-register.mjs";
import { partialFeatures as original } from "../../src/browser-audio/partials.js";
import assert from "node:assert/strict";
const folder = process.argv[2];
const piano = process.argv[3] === "--piano";
const temporal = piano || process.argv[3] === "--temporal";
const partialFeatures = temporal
  ? await instrument(piano ? "piano" : true)
  : register;
const real = temporal ? "artifacts/real-chords" : folder;
const read = (file) => JSON.parse(readFileSync(file));
const rows = read("artifacts/fusion/features.json");
const sources = read("artifacts/second/run/sources.json");
const wind = read(join(real, "references.json"));
const mixes = new Map(read(join(real, "engine.json")).map((r) => [r.key, r]));
assert.equal(mixes.size, wind.length);
assert.equal(sources.length, 856);
const summary = [];
for (let i = 0; i < sources.length + wind.length; i++) {
  const w = wind[i - sources.length];
  const key = w ? w.key : i;
  const buffer = readFileSync(
    w ? join(real, key + ".f32") : join(sources[i].dir, "audio.f32"),
  );
  const audio = new Float32Array(
    buffer.buffer,
    buffer.byteOffset,
    buffer.byteLength / 4,
  );
  const row = w ? mixes.get(key) : rows[i];
  assert.equal(audio.length / 22050, row.duration);
  const events = row.events.map((e) =>
    e.recovered ? { ...e, label: "N" } : e,
  );
  const time = [0, 0];
  let base, extended;
  for (const j of [i % 2, 1 - (i % 2)]) {
    const t = performance.now();
    if (j) extended = partialFeatures(audio, events);
    else base = original(audio, events);
    time[j] = performance.now() - t;
  }
  const stored = w
    ? row.partials
    : read("artifacts/voicing/partials-" + i + ".json");
  if (temporal) {
    const archived = read(
      join(piano ? "artifacts/temporal" : real, "low-" + key + ".json"),
    );
    assert.deepEqual(
      extended.map((x, j) =>
        stored[j] ? x.map((r) => r.slice(24, piano ? 36 : 28)) : null,
      ),
      archived,
    );
  }
  const low = extended.map((x, j) => {
    assert.deepEqual(x?.map((r) => r.slice(0, 24)) ?? null, base[j]);
    if (!stored[j]) return null;
    assert.deepEqual(base[j], stored[j]);
    return x.map((r) => r.slice(24));
  });
  writeFileSync(join(folder, "low-" + key + ".json"), JSON.stringify(low), {
    flag: "wx",
  });
  summary.push(time);
}
writeFileSync(join(folder, "fft-times.json"), JSON.stringify(summary), {
  flag: "wx",
});
