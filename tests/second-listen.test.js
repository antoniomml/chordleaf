import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSpectrum } from "../src/browser-audio/tuning.js";
import { secondListen } from "../src/browser-audio/second-listen.js";

const rate = 22050;
const delta = 512 / rate;
// Major triad with an erroneous seventh in the initial transcript.
function render(notes) {
  const pcm = new Float32Array(2 * rate);
  for (const pitch of notes) {
    const hz = 440 * 2 ** ((pitch - 69) / 12);
    for (let i = 0; i < pcm.length; i++)
      pcm[i] += Math.sin((2 * Math.PI * hz * i) / rate) / notes.length;
  }
  return pcm;
}
const current = {
  start: 0,
  end: 2,
  label: "C7",
  rawLabel: "C:7",
  review: true,
  confidence: 0.3,
};
function run(first, other, notes = [48, 52, 55]) {
  const pcm = render(notes);
  const events = [
    first,
    ...other.map((label, i) => ({ label, start: i + 2, end: i + 3 })),
  ];
  const result = secondListen(pcm, events, analyzeSpectrum(pcm).chroma, delta);
  assert.deepEqual(result.slice(1), events.slice(1));
  return result[0];
}
test("a repeated triad can replace a weak extension, preserving review and timing", () => {
  const e = run(current, ["C", "F", "C", "G", "C", "F", "G", "C"]);
  assert.equal(e.label, "C");
  assert.equal(e.alternatives[0], "C7");
  assert.equal(e.start, 0);
  assert.equal(e.end, 2);
  assert.ok(e.review && e.secondListen);
  assert.equal(current.label, "C7");
});
test("avoid rewriting isolated, silent, confident or inverted chords", () => {
  const context = ["C", "F", "C", "G", "C"];
  assert.equal(run(current, ["D", "G", "F"]).label, "C7");
  assert.equal(run(current, context, []).label, "C7");
  for (const event of [
    { ...current, review: false },
    { ...current, label: "C7/E" },
    { ...current, recovered: true },
  ])
    assert.deepEqual(run(event, context), event);
});
test("keep repeated or audible sevenths even with a common major triad", () => {
  const context = ["C", "F", "C", "G", "C", "F", "G", "C"];
  assert.equal(run(current, [...context, "C7"]).label, "C7");
  assert.equal(run(current, context, [48, 52, 55, 58]).label, "C7");
});
