import test from "node:test";
import assert from "node:assert/strict";
import { classify } from "../experiments/audio/complex-adapter.mjs";
import {
  decode,
  display,
  movements,
  propose,
  pitchFeatures,
  vetoContradictions,
} from "../experiments/audio/voicing.mjs";
import adapter from "../experiments/audio/models/complex/adapter.json" with { type: "json" };

test("suspensions, omitted fifths and relative bass survive spelling changes", () => {
  for (const name of [
    "G7sus4",
    "C9sus4",
    "F#sus2/C#",
    "Bbm7b5/Db",
    "Dno5/Gb",
    "Cmaj7/E",
    "G5",
  ]) {
    const value = decode(name);
    assert.deepEqual(decode(display(value)), value);
  }
  assert.deepEqual(decode("G7sus4"), [7, 1185, 0]);
  assert.deepEqual(decode("Dno5/Gb"), [2, 17, 4]);
  assert.equal(display([1, 1, 0]), undefined);
});

test("conservative adapter protects inversions, second listens and rare suspensions", () => {
  const events = [
    { label: "G7sus4", rawLabel: "G:sus4(b7)", start: 0, end: 1 },
    { label: "C/E", rawLabel: "C:maj/3", start: 1, end: 2 },
    { label: "Dm", rawLabel: "D:min", start: 2, end: 3, secondListen: true },
  ];
  const heads = [73, 13, 4, 4, 3, 3].map((n) =>
    new Float32Array(150 * n).fill(1 / n),
  );
  const result = classify(events, new Float32Array(1800), heads, adapter, true);
  assert.deepEqual(
    result.map((r) => r.slice(1)),
    events.map((e) => decode(e.label)),
  );
});

test("progressions are invariant to transposition and do not cross songs", () => {
  const songs = [
    [
      [0, 145],
      [7, 1169],
    ],
    [
      [7, 161],
      [7, 145],
    ],
  ];
  assert.deepEqual(
    movements(songs),
    movements(songs.map((s) => s.map(([r, m]) => [(r + 5) % 12, m]))),
  );
  assert.equal(movements([[[0, 145]], [[7, 1169]]])[145], undefined);
});

test("only lower pitches contribute to competition for the bass", () => {
  const rows = Array.from({ length: 12 }, () => Array(24).fill(0));
  rows[4][0] = 1;
  assert.deepEqual(pitchFeatures(rows, 4).slice(24, 27), [0, 0, 0]);
  assert.deepEqual(pitchFeatures(rows, 5).slice(24, 27), [1, 0, 1]);
});

test("the optional suggestion leaves protected events and input data intact", () => {
  const rows = Array.from({ length: 12 }, () => Array(24).fill(0));
  rows[4][0] = 1;
  const w = [Array(33).fill(0), Array(33).fill(0)];
  w[1][0] = 12;
  const model = { layers: [{ w, b: [0, 0] }], transitions: {} };
  const events = [
    { label: "C" },
    { label: "C/G" },
    { label: "C", secondListen: true },
    { label: "C", recovered: true },
    { label: "N" },
  ];
  const snapshot = structuredClone(events);
  const changes = propose(
    events,
    events.map(() => rows),
    model,
  );
  assert.equal(changes[0].label, "C/E");
  assert.ok(changes.slice(1).every((p) => p === null));
  assert.deepEqual(events, snapshot);
  assert.throws(() => propose(events, [], model), /Misaligned/);
});

test("a veto can only restore the original label and bass", () => {
  const events = [{ label: "C", start: 0 }];
  const rows = Array.from({ length: 12 }, () => Array(24).fill(0));
  const w = [Array(33).fill(0), Array(33).fill(0)];
  w[0][0] = 10;
  const model = { layers: [{ w, b: [-5, 0] }] };
  const strict = [[0, 0, 1169, 0]];
  assert.deepEqual(vetoContradictions(events, [rows], model, strict), [
    [0, 0, 145, 0],
  ]);
  rows[10][0] = 1;
  assert.deepEqual(vetoContradictions(events, [rows], model, strict), strict);
  assert.throws(
    () => vetoContradictions(events, [rows], model, [[0, 1, 145, 0]]),
    /root mismatch/,
  );
});

test("the added octave starts at E1 and contributes to higher prefixes only", () => {
  const rows = Array.from({ length: 12 }, () => Array(28).fill(0));
  rows[4][24] = 0.8;
  rows[4][25] = 0.7;
  rows[3][24] = 0.2;
  assert.deepEqual(
    pitchFeatures(rows, 4).slice(28, 34),
    [0, 0, 0, 0.8, 0.7, 1],
  );
  assert.deepEqual(pitchFeatures(rows, 5).slice(28, 31), [0.8, 0.7, 0.8]);
});

test("strict suggestions require sustained bass and preserve existing slashes and sevenths", async () => {
  const { registerChoice } =
    await import("../experiments/audio/register-choice.mjs");
  const rows = Array.from({ length: 12 }, () => Array(28).fill(0));
  const w = [Array(40).fill(0), Array(40).fill(0)];
  w[0][0] = 10;
  w[1][24] = 14;
  const model = { layers: [{ w, b: [-5, 0] }] };
  for (const p of [0, 5, 7]) rows[p][0] = 1;
  const events = [
    { label: "C" },
    { label: "C7" },
    { label: "C/E" },
    { label: "C", secondListen: true },
    { label: "C", recovered: true },
  ];
  function run() {
    return registerChoice(
      events,
      events.map(() => rows),
      model,
      { strict: true },
    ).map((r) => r?.label ?? null);
  }
  rows[0][24] = 1;
  assert.deepEqual(run(), [null, null, null, null, null]);
  rows[0][25] = 1;
  assert.deepEqual(run(), ["Csus4", null, null, null, null]);
  rows[4][0] = 1;
  assert.deepEqual(run(), [null, null, null, null, null]);
  rows[0][24] = 0;
  rows[4][24] = rows[4][25] = 1;
  assert.deepEqual(run(), ["C/E", "C7/E", null, null, null]);
});

test("corroborating a passing bass, a pedal or a suspension uses only original neighbors", async () => {
  const { corroborated } =
    await import("../experiments/audio/register-choice.mjs");
  const middle = (a, b, c, label, kind = "bass") =>
    corroborated(
      [a, b, c].map((label) => ({ label })),
      [null, { label, kind }, null],
    )[1]?.label;
  assert.equal(middle("D", "C", "F", "C/E"), "C/E");
  assert.equal(middle("E", "C", "Em", "C/E"), "C/E");
  assert.equal(middle("D", "C", "Am", "C/E"), undefined);
  assert.equal(middle("N", "C", "F", "C/E"), undefined);
  assert.equal(middle("D", "C5", "C", "Csus4", "sus"), "Csus4");
  assert.equal(middle("Am", "C5", "G", "Csus4", "sus"), undefined);
});
