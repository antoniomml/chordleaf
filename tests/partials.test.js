import test from "node:test";
import assert from "node:assert/strict";
import {
  partialFeatures,
  refinePartials,
} from "../src/browser-audio/partials.js";
import weights from "../src/browser-audio/partials.json" with { type: "json" };
const chord = (label) => ({ start: 0, end: 1, label, review: false });
test("spectral evidence isolates octaves and ignores silence, rests and short events", () => {
  const pcm = Float32Array.from({ length: 22050 }, (_, i) =>
    Math.sin((i * 2 * Math.PI * 110) / 22050),
  );
  const [x, n, short] = partialFeatures(pcm, [
    chord("A"),
    chord("N"),
    { ...chord("A"), end: 0.4 },
  ]);
  assert.equal(n, null);
  assert.equal(short, null);
  assert.equal(x.length, 12);
  assert.ok(x.every((row) => row.length === 24 && row.every(Number.isFinite)));
  assert.ok(x[9][0] > 0.95 && x[9][8] < 0.01 && x[8][0] < 0.01);
  assert.deepEqual(partialFeatures(new Float32Array(22050), [chord("C")]), [
    null,
  ]);
  assert.ok(weights[0].w.every((row) => row.length === 24));
});
test("repeated triads can resolve a weak seventh without altering time, bass, or input", () => {
  const model = [
    { w: [[1]], b: [0] },
    { w: [[20]], b: [-10] },
  ];
  const evidence = (tones) =>
    Array.from({ length: 12 }, (_, i) => [Number(tones.includes(i))]);
  const events = ["C7", "C", "C", "C/E", "Cmaj7/G", "Csus4"].map(chord);
  const result = refinePartials(
    events,
    events.map(() => evidence([0, 4, 7])),
    model,
  );
  assert.deepEqual(result[0], {
    ...events[0],
    label: "C",
    rawLabel: "C:maj",
    review: true,
  });
  assert.equal(events[0].label, "C7");
  assert.deepEqual(result.slice(1), events.slice(1));
  assert.equal(
    refinePartials(
      events,
      events.map(() => evidence([0, 4, 7, 10])),
      model,
    )[0],
    events[0],
  );
  assert.equal(
    refinePartials([events[0]], [evidence([0, 4, 7])], model)[0],
    events[0],
  );
});
test("an absent third alone must not trigger a power chord", () => {
  const model = [
    { w: [[1]], b: [0] },
    { w: [[20]], b: [-10] },
  ];
  const notes = Array.from({ length: 12 }, (_, i) => [
    Number([0, 7].includes(i)),
  ]);
  const c = chord("C");
  assert.equal(refinePartials([c], [notes], model)[0], c);
  const [first] = refinePartials([c, chord("C5")], [notes, null], model);
  assert.equal(first.label, "C5");
  assert.equal(first.review, true);
  assert.equal(first.rawLabel, "C:(1,5)");
});
