import test from "node:test";
import assert from "node:assert/strict";
import { partialFeatures } from "../src/browser-audio/partials.js";
import { observe } from "../experiments/audio/temporal-peaks.mjs";
import {
  temporalChoice,
  isolatedChoice,
  sustained,
} from "../experiments/audio/temporal-choice.mjs";
import { pitchFeatures } from "../experiments/audio/voicing.mjs";

const features = () => Array.from({ length: 12 }, () => Array(36).fill(0));
test("recording ends have the same partials as explicit silence, even after reusing a frame", () => {
  const n = 22050;
  const pcm = Float32Array.from(
    { length: n },
    (_, i) => Math.sin(i * 0.074) + 0.1 * Math.cos(i * 0.019),
  );
  const events = [
    { label: "C", start: 0, end: 0.5 },
    { label: "G", start: 0.5, end: 1 },
  ];
  const expected = partialFeatures(pcm, events);
  const padded = new Float32Array(n * 3);
  padded.set(pcm, n);
  assert.deepEqual(
    expected,
    partialFeatures(
      padded,
      events.map((e) => ({ ...e, start: e.start + 1, end: e.end + 1 })),
    ),
  );
  pcm[1300] = NaN;
  const replaced = partialFeatures(pcm, events);
  pcm[1300] = 0;
  assert.deepEqual(partialFeatures(pcm, events), replaced);
});

test("low votes count at most once per threshold and skip weak subharmonics", () => {
  const peaks = new Float64Array(128),
    rows = features();
  peaks[28] = 0.24;
  peaks[31] = 0.4;
  peaks[40] = 0.85;
  peaks[43] = 0.95;
  observe(peaks, rows, 0.45);
  assert.deepEqual(rows[7].slice(28), [0, 1, 0, 1, 0, 0.4, 1, 0]);
  assert.deepEqual(rows[4].slice(28), [1, 0, 0, 0, 0, 0, 0, 1]);
  assert.equal(
    rows.reduce((n, r) => n + r[35], 0),
    1,
  );
  assert.deepEqual(pitchFeatures(rows, 7).slice(40), rows[7].slice(28));
  assert.deepEqual(
    pitchFeatures(rows, 7).slice(0, 40),
    pitchFeatures(
      rows.map((r) => r.slice(0, 28)),
      7,
    ),
  );
});

test("brief low notes cannot trigger the sustained inversion rule", () => {
  const rows = features();
  const w = [Array(48).fill(0), Array(48).fill(0)];
  w[0][0] = 10;
  w[1][41] = 12;
  const model = { layers: [{ w, b: [-5, 0] }] };
  for (const p of [0, 4, 7]) rows[p][0] = 1;
  rows[4][29] = 0.75;
  rows[4][28] = 1;
  rows[4][30] = 0.3;
  rows[4][31] = 0.45;
  assert.equal(sustained(rows[4]), false);
  const events = [
    { label: "C" },
    { label: "C/G" },
    { label: "C", secondListen: true },
    { label: "C", recovered: true },
    { label: "N" },
  ];
  for (const choose of [isolatedChoice, temporalChoice]) {
    const run = () =>
      choose(
        events,
        events.map(() => rows),
        model,
      ).map((p) => p?.label ?? null);
    assert.ok(run().every((x) => x === null));
    rows[4][30] = rows[4][31] = rows[4][32] = 0.25;
    assert.deepEqual(run(), ["C/E", null, null, null, null]);
    rows[4][32] = 0;
  }
});

test("an audible major or minor third vetoes a suspension and a seventh is protected", () => {
  const rows = features();
  const w = [Array(48).fill(0), Array(48).fill(0)];
  w[0][0] = 10;
  const model = { layers: [{ w, b: [-5, 0] }] };
  for (const p of [0, 5, 7]) rows[p][0] = 1;
  const run = () =>
    temporalChoice([{ label: "C" }, { label: "C7" }], [rows, rows], model).map(
      (p) => p?.label ?? null,
    );
  assert.deepEqual(run(), ["Csus4", null]);
  for (const p of [3, 4]) {
    rows[p][0] = 1;
    assert.deepEqual(run(), [null, null]);
    rows[p][0] = 0;
  }
});
