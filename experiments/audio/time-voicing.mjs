import { readFileSync as file } from "node:fs";
import { classify } from "./complex-adapter.mjs";
import { pathToFileURL } from "node:url";
const [folder, originalModule] = process.argv.slice(2);
const { classify: previous } = await import(pathToFileURL(originalModule));
import { vetoContradictions } from "./voicing.mjs";
import assert from "node:assert/strict";
const read = (p) => JSON.parse(file(p + ".json"));
const floats = (p) => {
  const b = file(p + ".f32");
  return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
};
const orig = read("artifacts/complex/parity");
const rows = read("artifacts/fusion/features");
const dir = folder + "/";
const layers = read(dir + "voicing");
const cases = read(dir + "decisions-test").web;
const ids = new Map(orig.rows.map((r) => [r.index, r.fold]));
const samples = [];
for (let pass = 0; pass < 3; pass++) {
  const times = [0, 0, 0];
  for (const { id, adapter, strict, veto } of cases) {
    const { signal, events } = rows[id];
    const chroma = floats(signal + "/chroma");
    const v = floats(signal + "/heads");
    const partials = read(dir + "partials-" + id);
    let a = 0;
    const heads = [73, 13, 4, 4, 3, 3].map((n) =>
      v.subarray(a, (a += (n * v.length) / 100)),
    );
    const model = {
      masks: orig.masks,
      lookup: orig.lookup,
      layers: orig.folds[ids.get(id)],
    };
    for (let j = 0; j < 3; j++) {
      const i = (j + pass) % 3;
      const t = performance.now();
      const result =
        i === 0
          ? previous(events, chroma, heads, model)
          : classify(events, chroma, heads, model, true);
      const checked =
        i === 2
          ? vetoContradictions(events, partials, { layers }, result)
          : result;
      times[i] += performance.now() - t;
      assert.deepEqual(checked, [adapter, strict, veto][i]);
    }
  }
  samples.push(times.map((t) => t / cases.length));
}
console.log(samples);
