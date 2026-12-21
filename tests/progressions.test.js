import test from "node:test";
import assert from "node:assert/strict";
import {
  progressionInput,
  progressionScores,
  progressionChoices,
} from "../experiments/audio/progressions.js";

function render(shift) {
  const tones = [
    [0, 4, 7],
    [7, 11, 2],
    [9, 0, 4],
    [5, 9, 0],
  ];
  const frames = new Float32Array(400 * 12);
  for (let f = 0; f < 400; f++)
    for (const k of tones[Math.floor(f / 100)])
      frames[12 * f + ((k + shift) % 12)] = 1;
  return progressionInput(frames);
}

test("temporal network transposes all roots and preserves major/minor", () => {
  const a = progressionScores(render(0)),
    b = progressionScores(render(5));
  assert.equal(a.length, 40);
  for (let i = 0; i < 40; i++)
    for (let j = 0; j < 24; j++)
      assert.ok(
        Math.abs(a[i][j] - b[i][((j + 5) % 12) + (j >= 12 ? 12 : 0)]) < 1e-5,
      );
});
test("temporal scores depend on order even with identical global and local evidence", () => {
  const input = render(0);
  const a = progressionScores(input);
  [input.locals[9], input.locals[22]] = [input.locals[22], input.locals[9]];
  const b = progressionScores(input);
  assert.notDeepEqual(a[10], b[10]);
});
test("silent frames never reorder alternatives or overwrite the original", () => {
  const input = progressionInput(new Float32Array(12 * 100));
  const e = {
    start: 0,
    end: 2,
    review: true,
    label: "G",
    alternatives: ["D", "C"],
  };
  const scores = progressionScores(input);
  const result = progressionChoices(
    [e],
    input,
    scores,
    512 / 22050,
    new Float32Array(7300),
    () => {},
  );
  assert.equal(result[0], e);
});
