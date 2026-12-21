import { readFileSync as read, writeFileSync } from "node:fs";
import { join } from "node:path";
import { network, browserProfiles } from "./complex.mjs";
const [folder, index] = process.argv.slice(2);
const models = ["", "balanced"].map((type) =>
  network(JSON.parse(read(join(folder, type, "complex.json")))),
);
const rows = JSON.parse(read(index));
const floats = (path) => {
  const b = read(path);
  return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
};
const results = [];
for (const { signal } of rows) {
  const chroma = floats(join(signal, "chroma.f32"));
  const heads = floats(join(signal, "heads.f32"));
  const n = heads.length / 100;
  if (!Number.isInteger(n)) throw new Error("Invalid heads");
  const t = performance.now();
  const inputs = browserProfiles(chroma, heads.subarray(n * 73, n * 86));
  const prepare = performance.now() - t;
  const times = [];
  const predictions = models.map((run) => {
    const start = performance.now();
    const pred = inputs.map(run);
    times.push(performance.now() - start);
    return pred;
  });
  results.push({ signal, prepare, times, predictions });
  if (results.length % 100 === 0) console.log(results.length);
}
writeFileSync(join(folder, "browser.json"), JSON.stringify(results));
