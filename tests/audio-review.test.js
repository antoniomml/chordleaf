import test from "node:test";
import assert from "node:assert/strict";
import { analysisToText } from "../src/audio-import.js";
import {
  rememberAudioReview,
  audioReview,
  correctAudioChord,
  saveReview,
  reviewChoices,
  reviewSameBass,
  reviewVariants,
} from "../src/audio-review.js";
import { chordChoices } from "../src/browser-audio/chord-choices.js";

function fixture(labels, guitar = false) {
  const timeline = [],
    marks = [];
  const source = {
    version: 1,
    duration: labels.length,
    words: [],
    chords: labels.map((label, start) => ({
      start,
      end: start + 1,
      label,
      review: start === 0 || start === 2,
    })),
  };
  const copy = structuredClone(source);
  const song = { text: analysisToText(source, marks, { guitar, timeline }) };
  assert.deepEqual(source, copy);
  rememberAudioReview(song, {
    timeline,
    file: new Blob(["PRIVATE RECORDING"]),
  });
  return { song, marks, state: audioReview(song) };
}

test("simplified chords retain their original interval and suggestions without saving audio", () => {
  const { song, state, marks } = fixture(["G7/B", "Gmaj7", "N", "G"], true);
  assert.equal(song.text, "[G] [G]");
  assert.deepEqual(marks, [{ line: 0, offset: 0 }]);
  assert.deepEqual(
    state.entries.map((e) => [e.start, e.end]),
    [
      [0, 2],
      [3, 4],
    ],
  );
  assert.deepEqual(reviewChoices(state.entries[0], state.entries).slice(0, 2), [
    "G7/B",
    "Gmaj7",
  ]);
  assert.deepEqual(Object.keys(song), ["text"]);
  assert.equal(audioReview(structuredClone(song)), undefined);
});
test("batch changes only exact tokens across lines, leaving lyrics and other review anchors intact", () => {
  const { state, song } = fixture([
    "G",
    "G7",
    "C",
    "G",
    "G/B",
    "D",
    "E",
    "F",
    "G",
  ]);
  const before = song.text;
  const result = correctAudioChord(state, 0, " Bbmaj7 ", true);
  assert.equal(
    result.text,
    "[Bbmaj7] [G7] [C] [Bbmaj7] [G/B] [D] [E] [F]\n[Bbmaj7]",
  );
  assert.equal(result.count, 3);
  assert.equal(result.entries[2].review, true);
  assert.equal(result.entries[0].review, false);
  for (const e of result.entries)
    assert.ok(
      result.text.split("\n")[e.line].startsWith("[" + e.label + "]", e.offset),
    );
  saveReview(result.text, state, result.entries);
  song.text = result.text;
  assert.equal(correctAudioChord(state, 2, "Em", false).count, 1);
  song.text = before;
  assert.equal(audioReview(song).entries[0].review, true);
  assert.equal(state.entries[2].offset, 9);
});
test("confirming preserves text, bad chords never modify the document, and ambiguous anchors disappear", () => {
  const { state, song } = fixture(["C", "F", "G"]);
  for (const s of ["", "[G]", "C] [G", "C\nD", "xyz"])
    assert.equal(correctAudioChord(state, 0, s, false), undefined);
  const confirmed = correctAudioChord(state, 0, "C", false);
  assert.equal(confirmed.text, song.text);
  assert.equal(confirmed.entries[0].review, false);
  assert.equal(state.entries[0].review, true);
  song.text = "[C]Hola\n[F]y [G]adiós";
  assert.equal(audioReview(song).entries[2].offset, 5);
  const next = correctAudioChord(state, 1, "F#m", false);
  assert.equal(next.text, "[C]Hola\n[F#m]y [G]adiós");
  song.text = "[C]Hola\n[C]otra letra";
  assert.deepEqual(
    audioReview(song).entries.map((e) => e.label),
    ["C"],
  );
});
test("alternative triads come from the right time span, excluding silence and the current chord", () => {
  const triads = new Float32Array(4 * 73);
  for (let i = 0; i < 4; i++) {
    triads[i * 73] = 0.1;
    triads[i * 73 + 1] = 0.55;
    triads[i * 73 + (i < 2 ? 13 : 8)] = 0.35;
  }
  const current = [
    { start: 0, end: 2, label: "C" },
    { start: 2, end: 4, label: "C" },
  ];
  const choices = chordChoices(
    current,
    [current[0], { label: "Cadd9" }],
    triads,
    1,
  );
  assert.deepEqual(
    choices.map((c) => c.alternatives),
    [["Cm"], ["Cadd9", "G"]],
  );
  assert.equal(current[0].alternatives, undefined);
});

test("manual bass and suspension choices retain spelling and skip duplicates", () => {
  assert.deepEqual(reviewVariants("C", ["Csus4"]), ["C/E", "C/G", "Csus2"]);
  assert.deepEqual(reviewVariants("G7/B", ["G7/D"]), [
    "G7/F",
    "Gsus2",
    "Gsus4",
    "G7sus4",
  ]);
  assert.deepEqual(reviewVariants("Bbm7", ["Bbm7/C#"]), [
    "Bbm7/F",
    "Bbm7/Ab",
    "Bbsus2",
    "Bbsus4",
  ]);
  assert.deepEqual(reviewVariants("Dsus4", []), [
    "Dsus4/G",
    "Dsus4/A",
    "Dsus2",
  ]);
  assert.deepEqual(reviewVariants("F#maj7", []).slice(0, 3), [
    "F#maj7/A#",
    "F#maj7/C#",
    "F#maj7/E#",
  ]);
  assert.deepEqual(reviewVariants("N", []), []);
});

test("compare upper notes without changing the bass or removing a seventh", () => {
  assert.deepEqual(reviewSameBass("G7/B", []), ["G9/B", "G/B"]);
  assert.deepEqual(reviewSameBass("Dm9/F", []), ["Dm7/F", "Dmadd9/F"]);
  assert.deepEqual(reviewSameBass("Cmaj9/B", []), ["Cmaj7/B"]);
  assert.deepEqual(reviewSameBass("Cmadd9/Eb", ["Cm/D#"]), ["Cm9/Eb"]);
  assert.deepEqual(reviewSameBass("Cadd9/D", []), [
    "Csus2/D",
    "C9/D",
    "Cmaj9/D",
  ]);
  assert.deepEqual(reviewSameBass("C7sus4/F", []), ["Csus4/F", "C9sus4/F"]);
  assert.deepEqual(reviewSameBass("Gsus4/D", []), ["G/D", "Gm/D", "G7sus4/D"]);
  assert.deepEqual(reviewSameBass("C/E", ["C7/E", "Cmaj7/E"]), ["Cadd9/E"]);
  assert.deepEqual(reviewSameBass("N", []), []);
  assert.deepEqual(reviewSameBass("Cm7b5", []), []);
});
test("same-bass buttons do not repeat other choices", () => {
  for (const label of [
    "C",
    "Am",
    "B♭add9/D",
    "G7/B",
    "Fm7",
    "Dsus2",
    "A7sus4",
    "Cadd9/E",
  ]) {
    const choices = reviewChoices({ label }, [{ label }]);
    const variants = reviewVariants(label, choices);
    const old = [...choices, ...variants];
    const same = reviewSameBass(label, old);
    assert.ok(same.length > 0);
    for (const name of same) assert(!old.includes(name) && name !== label);
  }
});
