import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fusionIndex, fusionFeatures } from "../experiments/audio/fusion.js";
import model from "../experiments/audio/fusion.json" with { type: "json" };
test("fusion cannot override confident events, recoveries or second-listen edits", () => {
  const cs = [{ values: [-2] }, { values: [2] }];
  const m = { weights: [1], bias: 0 };
  assert.equal(fusionIndex({ review: true }, cs, m), 1);
  for (const e of [
    {},
    { review: false },
    { review: true, recovered: true },
    { review: true, secondListen: true },
  ])
    assert.equal(fusionIndex(e, cs, m), 0);
  assert.equal(fusionIndex({ review: true }, null, m), 0);
  assert.equal(
    fusionIndex({ review: true }, cs, { weights: [0.1], bias: 0 }),
    0,
  );
});
test("fusion uses finite features and preserves unsupported passages", () => {
  const delta = 512 / 22050;
  const events = ["N", "C/E", "C7", "G"].map((label, i) => ({
    label,
    review: true,
    start: i,
    end: i + 1,
  }));
  const chroma = new Float32Array(180 * 12);
  const triads = new Float32Array(180 * 73);
  for (let i = 0; i < 180; i++) {
    for (const k of [0, 4, 7]) chroma[i * 12 + k] = 1;
    triads[i * 73 + 1] = 1;
  }
  const features = fusionFeatures(events, chroma, delta, triads);
  assert.deepEqual(features.slice(0, 2), [null, null]);
  assert.equal(features[2][0].label, "C7");
  assert.ok(features[2].some((c) => c.label === "C"));
  for (const c of features.slice(2).flat()) {
    assert.equal(c.values.length, model.weights.length);
    assert.ok(c.values.every(Number.isFinite));
  }
});
test("audio passage manifest has unique, non-overlapping triad labels", () => {
  const data = readFileSync(
    new URL("../experiments/audio/open-passages.tsv", import.meta.url),
    "utf8",
  )
    .trim()
    .split("\n");
  const ends = new Map();
  for (const row of data.slice(1)) {
    const [sha, id, artist, start, end, triad, selection] = row.split("\t");
    assert.match(sha, /^[a-f0-9]{64}$/);
    assert.ok(id && artist && +start >= (ends.get(sha) || 0) && +end > +start);
    ends.set(sha, +end);
    assert.match(triad, /^[A-G][b#]?m?$/);
    assert.ok(["initial", "review"].includes(selection));
  }
  assert.ok(ends.size >= 28);
});
