import { readFileSync as read } from "node:fs";
import { join } from "node:path";
import { classify } from "./complex-adapter.mjs";
const [folder, index] = process.argv.slice(2);
const { masks, lookup, folds, rows } = JSON.parse(
  read(join(folder, "parity.json")),
);
const data = JSON.parse(read(index));
const floats = (path) => {
  const b = read(path);
  return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
};
let errors = 0,
  n = 0,
  ms = 0;
for (const { index, fold, results } of rows) {
  const { events, signal } = data[index];
  const chroma = floats(join(signal, "chroma.f32"));
  const values = floats(join(signal, "heads.f32"));
  let offset = 0;
  const heads = [73, 13, 4, 4, 3, 3].map((size) =>
    values.subarray(offset, (offset += (values.length / 100) * size)),
  );
  const start = performance.now();
  const actual = classify(events, chroma, heads, {
    masks,
    lookup,
    layers: folds[fold],
  });
  ms += performance.now() - start;
  if (actual.length !== results.length) throw Error("Event count mismatch");
  for (let i = 0; i < actual.length; i++) {
    if (actual[i].some((v, j) => v !== results[i][j])) {
      if (errors < 5) console.log(signal, actual[i], results[i]);
      errors++;
    }
    n++;
  }
}
console.log(rows.length, n, errors, ms / rows.length);
if (errors) process.exitCode = 1;
