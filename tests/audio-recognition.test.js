import test from "node:test";
import assert from "node:assert/strict";
import manifest from "../public/models/lv-chordia-web-v1/manifest.json" with { type: "json" };
import { decodeChordProbabilities } from "../src/browser-audio/chord-decoder.js";
import { analyzeSpectrum } from "../src/browser-audio/tuning.js";
import {
  languageChoice,
  detectSongLanguage,
  voiceChunks,
} from "../src/browser-audio/voice.js";
import { chordRE } from "../src/music.js";

function probabilities(labels) {
  return manifest.sizes.map((size, i) => {
    const values = new Float32Array(size * labels.length).fill(0.01);
    labels.forEach((label, frame) => {
      const state = manifest.dictionary.find((s) => s.label === label);
      const index = state.array[i] + Number(i === 1);
      if (index >= 0) values[frame * size + index] = 0.99;
    });
    return values;
  });
}
function decode(labels, chroma) {
  return decodeChordProbabilities(
    probabilities(labels),
    manifest,
    (labels.length * manifest.hop) / manifest.sampleRate,
    chroma,
  );
}
test("a crop can begin with sound or silence", () => {
  for (const label of ["C", "N", "Am"]) {
    const result = decode([label]);
    assert.equal(result[0].start, 0);
    assert.equal(result[0].label, label);
  }
});
test("isolated chord noise is suppressed but sustained transitions survive", () => {
  const a = Array(20).fill("C"),
    b = Array(20).fill("G");
  a[10] = "G";
  const events = decode([...a, ...b]);
  assert.deepEqual(
    events.map((x) => x.label),
    ["C", "G"],
  );
  assert.equal(events[0].end, events[1].start);
  assert.ok(Math.abs(events[1].start - (20 * 512) / 22050) < 1e-8);
  const invalid = probabilities(a);
  invalid[2][1] = NaN;
  assert.throws(
    () => decodeChordProbabilities(invalid, manifest, 1),
    /probabilities/,
  );
});
test("a sustained open fifth needs spectral evidence and no audible third", () => {
  for (const third of [0, 164.81, 155.56]) {
    const signal = Float32Array.from({ length: 22050 }, (_, i) =>
      [130.81, 196, third].reduce(
        (x, f) => x + Math.sin((2 * Math.PI * f * i) / 22050),
        0,
      ),
    );
    const { chroma } = analyzeSpectrum(signal);
    const label = third === 155.56 ? "Cm" : "C";
    const [event] = decode(Array(44).fill(label), chroma);
    assert.equal(event.label, third ? label : "C5");
    assert.ok(chordRE.test(event.label));
    assert.equal(event.rawLabel, decode([label])[0].rawLabel);
    assert.equal(decode([label], chroma)[0].label, label);
  }
  assert.equal(
    decode(
      Array(44).fill("C"),
      analyzeSpectrum(new Float32Array(22050)).chroma,
    )[0].label,
    "C",
  );
});
test("language detection respects supported languages and flags ambiguity", () => {
  assert.deepEqual(
    languageChoice([
      ["es", 9],
      ["en", 7],
    ]),
    { code: "es", uncertain: false },
  );
  assert.ok(
    languageChoice([
      ["es", 9],
      ["en", 8.5],
    ]).uncertain,
  );
  assert.deepEqual(
    languageChoice([
      ["eu", 9],
      ["es", 7],
    ]),
    { code: "es", uncertain: true },
  );
  assert.throws(() => languageChoice([]));
});
test("skip digital silence, preserve offsets and avoid a tiny final pass", () => {
  const audio = new Float32Array(52 * 16000);
  assert.deepEqual(voiceChunks(audio), []);
  audio.fill(0.00001, 25 * 16000);
  assert.deepEqual(voiceChunks(audio), [
    { start: 25 * 16000, end: audio.length },
  ]);
  audio.fill(0.01);
  const chunks = voiceChunks(audio);
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0].end, chunks[1].start);
  assert.equal(chunks[1].end, audio.length);
});

test("only ambiguous language detection probes a second passage", async () => {
  const long = new Float32Array(90 * 16000).fill(0.1);
  const chunks = voiceChunks(long);
  const calls = [];
  const model = {
    async languageScores(sample) {
      calls.push(sample.byteOffset);
      assert.equal(sample.buffer, long.buffer);
      return calls.length === 1
        ? [
            ["it", 10],
            ["es", 9.8],
          ]
        : [
            ["it", 7],
            ["es", 10],
          ];
    },
  };
  assert.deepEqual(await detectSongLanguage(model, long, chunks), {
    code: "es",
    uncertain: true,
  });
  assert.deepEqual(calls, [25 * 16000 * 4, 50 * 16000 * 4]);
  assert.deepEqual(await detectSongLanguage(model, long, chunks), {
    code: "es",
    uncertain: false,
  });
  assert.equal(calls.length, 3);
  const short = long.subarray(0, 40 * 16000);
  calls.length = 0;
  await detectSongLanguage(model, short, voiceChunks(short));
  assert.deepEqual(calls, [0, 7.5 * 16000 * 4]);
});

test("quality adjustments require sustained spectral evidence, retain bass and flag edits", () => {
  const labels = Array(40).fill("C");
  const chroma = new Float32Array(40 * 12);
  const weights = { 7: [5], maj: [0] };
  const apply = (events) =>
    decodeChordProbabilities(
      probabilities(events),
      manifest,
      (events.length * 512) / 22050,
      chroma,
      weights,
    )[0];
  for (let i = 0; i < 40; i++) chroma[i * 12] = 1;
  assert.equal(apply(labels).label, "C");
  for (let i = 0; i < 40; i++) chroma[i * 12 + 10] = 0.6;
  const revised = apply(labels);
  assert.equal(revised.label, "C7");
  assert.equal(revised.rawLabel, "C:7");
  assert.equal(revised.review, true);
  assert.equal(apply(labels.slice(0, 8)).label, "C");
  assert.equal(apply(Array(40).fill("Cm")).label, "Cm");
  assert.equal(apply(Array(40).fill("C/E")).label, "C/E");
});

test("chord path keeps the sign bit, adjacent words and final partial word distinct", () => {
  const states = [31, 32, 63, 64, 127, 128, 255, 256, 300, 0];
  const sequence = states.map((i) => manifest.dictionary[i].label);
  const input = sequence.flatMap((label) => Array(25).fill(label));
  const events = decode(input);
  assert.deepEqual(
    events.map((e) => e.label),
    sequence,
  );
  for (const [i, e] of events.entries()) {
    assert.equal(
      Math.round((e.start * manifest.sampleRate) / manifest.hop),
      i * 25,
    );
    assert.equal(
      Math.round((e.end * manifest.sampleRate) / manifest.hop),
      (i + 1) * 25,
    );
  }
});
