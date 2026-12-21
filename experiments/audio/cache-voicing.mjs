// Reconstruct the existing spectral measurements without touching the old cache.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { partialFeatures } from "../../src/browser-audio/partials.js";
const folder = process.argv[2];
const read = (file) => JSON.parse(readFileSync(file));
const rows = read("artifacts/fusion/features.json");
const sources = read("artifacts/second/run/sources.json");
assert.equal(sources.length, 856);
for (const [i, { dir, signal }] of sources.entries()) {
  const row = rows[i];
  assert.equal(signal, row.signal);
  const buffer = readFileSync(join(dir, "audio.f32"));
  const audio = new Float32Array(
    buffer.buffer,
    buffer.byteOffset,
    buffer.byteLength / 4,
  );
  assert.equal(audio.length / 22050, row.duration);
  const features = partialFeatures(
    audio,
    row.events.map((e) => (e.recovered ? { ...e, label: "N" } : e)),
  );
  writeFileSync(
    join(folder, "partials-" + i + ".json"),
    JSON.stringify(features),
    { flag: "wx" },
  );
}
