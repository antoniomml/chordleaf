import { network } from "./complex.mjs";
import { readFileSync as read } from "node:fs";
import assert from "node:assert/strict";
const [file, x, y] = process.argv.slice(2);
const run = network(JSON.parse(read(file)));
const a = read(x),
  b = read(y);
const features = new Float32Array(a.buffer, a.byteOffset, a.length / 4);
const targets = new Int32Array(b.buffer, b.byteOffset, b.length / 4);
assert.equal(features.length / 96, targets.length / 3);
let errors = 0;
for (let i = 0; i < targets.length / 3; i++) {
  const result = run(features.subarray(i * 96, i * 96 + 96));
  if (result.slice(0, 3).some((v, j) => v !== targets[i * 3 + j])) errors++;
}
console.log(file, targets.length / 3, errors, "different");
assert.equal(errors, 0);
