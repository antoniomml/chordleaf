import test from "node:test";
import assert from "node:assert/strict";
import { analysisToText } from "../src/audio-import.js";
import { guitarChord } from "../src/guitar-chords.js";
import {
  hybridChord,
  noteEvidence,
  predictNotes,
} from "../src/browser-audio/note-evidence.js";
import notes from "../src/browser-audio/notes.json" with { type: "json" };
import { chordRE } from "../src/music.js";

test("guitar mode preserves the harmonic family, strips slash bass and colour notes", () => {
  for (const [full, basic] of Object.entries({
    "G7/B": "G",
    Cmaj7: "C",
    Am9: "Am",
    D7sus4: "Dsus4",
    Ab6: "Ab",
    Cm7b5: "Cdim",
    Edim7: "Edim",
    Daug7: "Daug",
    Eb5: "Eb5",
    "F#sus2": "F#sus2",
    Badd9no5: "B",
    "Bbmaj9/D": "Bb",
    Dm7no5: "Dm",
    N: "N",
  })) {
    assert.equal(guitarChord(full), basic);
    assert.equal(guitarChord(basic), basic);
  }
});
test("simplification merges adjacent repeats before placing review marks, without mutating input", () => {
  const data = {
    version: 1,
    duration: 4,
    words: [],
    chords: ["Cmaj7", "C/E", "N", "Cadd9"].map((label, start) => ({
      label,
      start,
      end: start + 1,
      review: start === 1,
    })),
  };
  const marks = [];
  assert.equal(analysisToText(data, marks, { guitar: true }), "[C] [C]");
  assert.deepEqual(marks, [{ line: 0, offset: 0 }]);
  assert.equal(analysisToText(data), "[Cmaj7] [C/E] [Cadd9]");
});
test("dynamic interval combinations preserve valid inversions and mark changes", () => {
  const event = {
    start: 4,
    end: 50,
    state: { label: "C/E", rawLabel: "C:maj/3" },
  };
  const p = new Float32Array(12),
    row = new Float32Array(92);
  for (const i of [0, 2, 4, 7]) p[i] = row[12 + i] = 0.9;
  const changed = hybridChord(event, { row, p });
  assert.equal(changed.state.label, "Cadd9/E");
  assert.equal(changed.state.rawLabel, "C:maj(2)/3");
  assert.equal(changed.review, true);
  assert.equal(changed.start, event.start);
  p[7] = row[19] = 0;
  const omitted = hybridChord(event, { row, p });
  assert.equal(omitted.state.label, "Cadd9no5/E");
  assert.ok(chordRE.test(omitted.state.label));
  const bass = { ...event, state: { label: "C/G", rawLabel: "C:maj/5" } };
  assert.ok(!hybridChord(bass, { row, p }).state.label.includes("no5"));
  assert.equal(hybridChord(event, null), event);
});
test("the trained note model ignores short events and silent frames and uses relative intervals", () => {
  const heads = [73, 13, 4, 4, 3, 3].map((n) => new Float32Array(n * 16));
  const chroma = new Float32Array(16 * 12);
  const event = { start: 0, end: 16, state: { array: [1] } };
  assert.deepEqual(noteEvidence([event], heads, chroma), [null]);
  for (let f = 0; f < 16; f++)
    for (const j of [0, 4, 7]) chroma[f * 12 + j] = 1;
  const [v, short] = noteEvidence([event, { ...event, end: 5 }], heads, chroma);
  assert.equal(short, null);
  assert.ok(notes.every((w) => w.length === v.length + 1));
  const shifted = Float32Array.from(chroma, (_, i) => chroma[(i + 10) % 12]);
  const [v2] = noteEvidence(
    [{ ...event, state: { array: [3] } }],
    heads,
    shifted,
  );
  assert.deepEqual(v, v2);
  assert.ok(
    predictNotes([v], notes)[0].p.every(
      (x) => Number.isFinite(x) && x >= 0 && x <= 1,
    ),
  );
});

import types from "../src/browser-audio/band-types.json" with { type: "json" };
import { verifyType } from "../src/browser-audio/note-evidence.js";
test("Billboard transfer preserves relative features and the original interval inputs", () => {
  const heads = [73, 13, 4, 4, 3, 3].map((n) => new Float32Array(32 * n));
  function run(root, bands) {
    const c = new Float32Array(12 * 32);
    for (let i = 0; i < 32; i++)
      for (const pitch of [0, i < 16 ? 4 : 3, 7])
        c[i * 12 + ((root + pitch) % 12)] = 1;
    return noteEvidence(
      [{ start: 0, end: 16, state: { array: [root + 1] } }],
      heads,
      c,
      bands,
    )[0];
  }
  const row = run(0, true);
  assert.deepEqual(row.slice(0, 92), run(0, false));
  assert.equal(row.length, 148);
  assert.ok(
    types.length === 5 && types.every((w) => w.length === row.length + 1),
  );
  assert.ok(row.every(Number.isFinite));
  for (let root = 1; root < 12; root++) assert.deepEqual(run(root, true), row);
});
test("transfer marks extensions for review and leaves fifths, inversions and short chords alone", () => {
  const row = new Float64Array(148),
    p = new Float64Array(12);
  for (const i of [0, 4, 7]) row[12 + i] = p[i] = 0.9;
  row[22] = 0.5;
  const model = [-10, 10, -10, 10, -10].map((b) => [
    b,
    ...new Array(148).fill(0),
  ]);
  const event = { start: 0, end: 24, state: { label: "C", rawLabel: "C:maj" } };
  const changed = verifyType(event, { row, p }, model);
  assert.equal(changed.state.label, "C7");
  assert.equal(changed.review, true);
  assert.equal(p[10], 0);
  assert.equal(verifyType(event, null, model), event);
  const fifth = { ...event, strongFifth: true };
  assert.equal(verifyType(fifth, { row, p }, model), fifth);
  const inversion = { ...event, state: { label: "C/E", rawLabel: "C:maj/3" } };
  assert.equal(verifyType(inversion, { row, p }, model), inversion);
});
