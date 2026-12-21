import test from "node:test";
import assert from "node:assert/strict";
import { observe } from "../experiments/audio/harmonic-peaks.mjs";
import {
  profile,
  route,
  routeName,
  select,
} from "../experiments/audio/piano-choice.mjs";
import { pitchFeatures } from "../experiments/audio/voicing.mjs";

const frame = () => Array.from({ length: 12 }, () => Array(44).fill(0));
test("a missing fundamental needs two partials and never replaces an observed peak", () => {
  const peaks = new Float64Array(128);
  peaks[36] = 0.7;
  const one = frame();
  observe(peaks, one, 0.45);
  assert.equal(one[0][36], 0);
  assert.equal(one[0][42], 0);
  peaks[43] = 0.6;
  peaks[48] = 0.5;
  const two = frame();
  const prior = peaks.slice();
  observe(peaks, two, 0.45);
  assert.deepEqual(peaks, prior);
  assert.deepEqual(two[0].slice(36, 39), [0.6, 0.5, 0]);
  assert.equal(two[0][42], 1);
  assert.equal(two[0][43], 0.54);
  const full = pitchFeatures(two, 0);
  assert.deepEqual(
    full.slice(0, 48),
    pitchFeatures(
      two.map((x) => x.slice(0, 36)),
      0,
    ),
  );
  assert.deepEqual(full.slice(48), two[0].slice(36));
});
test("register and overtones exclude silent, recovered and second-listen evidence", () => {
  const rows = frame();
  rows[2][34] = 0.45;
  rows[2][43] = 0.7;
  const events = [
    { label: "C" },
    { label: "N" },
    { label: "D7", recovered: true },
    { label: "F7", secondListen: true },
  ];
  assert.deepEqual(profile(events, [rows, frame(), frame(), frame()]), {
    low: 0.45,
    overtones: 0.7,
    rich: 2 / 3,
  });
  assert.throws(() => profile(events, []), /Misaligned/);
  assert.equal(routeName({ low: 0.5, rich: 0.02, overtones: 0.65 }), "skip");
  assert.equal(
    routeName({ low: 0.01, rich: 0.5, overtones: 0.65 }),
    "harmonic",
  );
  assert.equal(routeName({ low: 0.04, rich: 0.5, overtones: 0.4 }), "temporal");
  assert.equal(routeName({ low: 0.32, rich: 0.6, overtones: 0.48 }), "guard");
});
test("a low register and simple sequence can abstain without loading either network", () => {
  const rows = frame();
  rows[3][34] = 0.6;
  const events = [{ label: "C" }, { label: "Fm" }, { label: "G" }];
  assert.deepEqual(
    route(
      events,
      events.map(() => rows),
      {},
    ),
    [null, null, null],
  );
});
test("the guarded piano path respects bass spelling, the second listen and gap recovery", () => {
  const rows = frame();
  rows[4][34] = 0.7;
  const events = [
    { label: "C/E" },
    { label: "C7", secondListen: true },
    { label: "Fm", recovered: true },
  ];
  assert.deepEqual(
    select(
      events,
      events.map(() => rows),
      {},
      true,
    ),
    [null, null, null],
  );
});

import { pooledEvidence, evidence } from "../experiments/audio/voicing.mjs";

test("one shared prefix scan preserves every output even after scratch reuse", () => {
  let seed = 3;
  const sample = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32 - 0.5;
  const vector = (n) => Array.from({ length: n }, sample);
  for (const width of [40, 48, 56]) {
    const weights = [12, 8, 2].map((n, i) => ({
      w: Array.from({ length: n }, () => vector([width, 12, 8][i])),
      b: vector(n),
    }));
    const infer = pooledEvidence(weights);
    for (let root = 0; root < 12; root++) {
      const rows = Array.from({ length: 12 }, () =>
        vector(width - 12).map(Math.abs),
      );
      assert.deepEqual(infer(rows, root), evidence(rows, weights, root));
    }
    assert.throws(() => infer([[], [], [], [], []], 0), /width/);
  }
});
