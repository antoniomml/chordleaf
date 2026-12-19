import test from "node:test";
import assert from "node:assert/strict";
import {
  tonalCenter,
  beatGrid,
  refineHarmony,
} from "../src/browser-audio/musical-context.js";
import manifest from "../public/models/lv-chordia-web-v1/manifest.json" with { type: "json" };
import { analysisToText } from "../src/audio-import.js";

test("tonal evidence is transposition invariant and uniform noise has no key", () => {
  assert.equal(tonalCenter(Array(12).fill(1)), null);
  for (let root = 0; root < 12; root++) {
    const pitches = Array(12).fill(0);
    for (const [i, p] of [
      [0, 10],
      [4, 6],
      [7, 7],
      [5, 4],
      [2, 3],
      [9, 4],
      [11, 2],
    ])
      pitches[(root + i) % 12] = p;
    assert.equal(tonalCenter(pitches).root, root);
    assert.equal(tonalCenter(pitches).minor, false);
  }
});
test("meter follows recurring accents in three and four, not silence", () => {
  const delta = 512 / 22050;
  assert.equal(beatGrid(new Float32Array(12000), delta), null);
  for (const meter of [3, 4]) {
    const chroma = new Float32Array(24 * 24 * 12);
    for (let beat = 0; beat < 24; beat++)
      chroma[(beat * 24 + 5) * 12] = beat % meter === 0 ? 1 : 0.4;
    const grid = beatGrid(chroma, delta);
    assert.equal(grid.meter, meter);
    assert.ok(Math.abs(grid.period - 24) < 0.1);
  }
});
function phrase(labels, weak) {
  const frames = labels.length * 22;
  const events = labels.map((label, i) => ({
    start: i * 22,
    end: (i + 1) * 22,
    state: manifest.dictionary.find((s) => s.label === label),
  }));
  const heads = manifest.sizes.map((size, h) => {
    const values = new Float32Array(frames * size).fill(0.00001);
    for (const [i, event] of events.entries())
      for (let j = event.start; j < event.end; j++) {
        values[j * size + event.state.array[h] + Number(h === 1)] = 0.99;
        if (h === 0 && weak.includes(i)) {
          values[j * size + 13] = 0.34;
          values[j * size + 1] = 0.31;
          values[j * size + 4] = 0.35;
        }
      }
    return values;
  });
  return refineHarmony(
    events,
    heads,
    manifest,
    new Float32Array(frames * 12),
    512 / 22050,
  );
}
test("a repeated progression can settle an ambiguous third but not overwrite a clear variation", () => {
  const labels = ["F", "C", "G", "Am", "F", "Cm", "G", "Am"];
  const ambiguous = phrase(labels, [5]);
  assert.equal(ambiguous[5].state.label, "C");
  assert.equal(ambiguous[5].review, true);
  assert.equal(ambiguous[1].review, false);
  assert.equal(phrase(labels, [])[5].state.label, "Cm");
});
test("review positions follow emitted chords and never change exported text", () => {
  const song = {
    version: 1,
    duration: 3,
    chords: [
      { label: "C", start: 0, end: 1 },
      { label: "C", start: 1, end: 2, review: true },
      { label: "G7", start: 2, end: 3 },
    ],
    words: [],
  };
  const marks = [];
  assert.equal(analysisToText(song, marks), "[C] [G7]");
  assert.deepEqual(marks, [{ line: 0, offset: 0 }]);
  assert.equal(song.chords[0].review, undefined);
});
