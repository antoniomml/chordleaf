import assert from "node:assert/strict";
import { analysisToText } from "../../src/audio-import.js";
import {
  reviewChoices,
  rememberAudioReview,
  audioReview,
  saveReview,
  correctAudioChord,
} from "../../src/audio-review.js";
import { decode } from "./voicing.mjs";
const frame = (t) => Math.ceil(t / (512 / 22050));
export function reviewReplay({ events, duration }, id, infer) {
  const methods = Object.keys(infer);
  const results = {},
    times = {};
  for (let k = 0; k <= methods.length; k++) {
    for (let j = 0; j < methods.length; j++) {
      const name = methods[(j + k) % methods.length];
      const t = performance.now();
      const record = infer[name]();
      const dt = performance.now() - t;
      if (!k) {
        results[name] = record;
        times[name] = 0;
      } else times[name] += dt / methods.length;
    }
  }
  const entries = [];
  const text = analysisToText(
    { version: 1, duration, words: [], chords: events },
    [],
    { timeline: entries },
  );
  const song = { text };
  rememberAudioReview(song, { timeline: entries });
  const spans = new Map(entries.map((e, i) => [frame(e.start), i]));
  const choices = entries.map((e) => [
    frame(e.start),
    frame(e.end),
    decode(e.label),
    reviewChoices(e, entries).map(decode),
  ]);
  const records = [];
  for (const [i, e] of events.entries()) {
    if (e.label === "N") continue;
    const a = frame(e.start),
      b = frame(e.end),
      k = spans.get(a);
    const whole = entries[k]?.label === e.label && frame(entries[k].end) === b;
    const changes = {};
    for (const name of methods) {
      const p = results[name][i];
      if (!p) continue;
      const chord = decode(p.label);
      const extra =
        whole && !choices[k][3].some((x) => String(x) === String(chord));
      changes[name] = { chord, extra, kind: p.kind };
      if (!extra) continue;
      const state = audioReview(song);
      const change = correctAudioChord(state, k, p.label, false);
      assert.equal(change.count, 1);
      saveReview(change.text, state, change.entries);
      song.text = change.text;
      assert.equal(audioReview(song).entries[k].label, p.label);
      song.text = text;
      assert.deepEqual(audioReview(song).entries, entries);
    }
    records.push({ a, b, base: decode(e.label), changes });
  }
  return { id, times, records, choices };
}
