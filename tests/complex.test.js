import test from "node:test";
import assert from "node:assert/strict";
import { network } from "../experiments/audio/complex.mjs";
import { classify } from "../experiments/audio/complex-adapter.mjs";
import main from "../experiments/audio/models/complex/complex.json" with { type: "json" };
import balanced from "../experiments/audio/models/complex/balanced.json" with { type: "json" };
import adapter from "../experiments/audio/models/complex/adapter.json" with { type: "json" };

test("complex networks rotate every pitch channel and preserve relative bass", () => {
  for (const model of [main, balanced]) {
    assert.equal(new Set(model.masks).size, 26);
    const x = Float64Array.from(
      { length: 96 },
      (_, i) => Math.sin(i * i) * 0.4 + 0.5,
    );
    const y = x.map((_, i) => x[i - (i % 12) + (((i % 12) + 7) % 12)]);
    const run = network(model);
    const [r, q, b, p] = run(x),
      [root, quality, bass, confidence] = run(y);
    assert.deepEqual([root, quality, bass], [(r + 5) % 12, q, b]);
    assert.ok(p > 0 && Math.abs(p - confidence) < 1e-8);
  }
});
test("adapter skips gaps, keeps the root, and does not change the editor's events", () => {
  const events = [
    { label: "N", rawLabel: "N", start: 0, end: 1 },
    { label: "G7/B", rawLabel: "G:7/3", start: 1, end: 3 },
  ];
  const before = structuredClone(events);
  const heads = [73, 13, 4, 4, 3, 3].map((size) =>
    new Float32Array(150 * size).fill(1 / size),
  );
  const rows = classify(events, new Float32Array(1800), heads, adapter);
  assert.equal(rows.length, 1);
  assert.equal(rows[0][1], 7);
  assert.ok(rows[0].every(Number.isFinite));
  assert.deepEqual(events, before);
});
