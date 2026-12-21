import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { classify } from "./complex-adapter.mjs";
import { analysisToText } from "../../src/audio-import.js";
import {
  rememberAudioReview,
  audioReview,
  saveReview,
  correctAudioChord,
  reviewChoices,
} from "../../src/audio-review.js";
import { decode, movements, propose, vetoContradictions } from "./voicing.mjs";
const [folder, split] = process.argv.slice(2);
assert.ok(["dev", "test"].includes(split));
const read = (file) => JSON.parse(readFileSync(file));
const load = (file) => read(join(folder, file + ".json"));
const model = {
  layers: load("voicing"),
  transitions: movements(load("splits").train),
};
const rows = read("artifacts/fusion/features.json");
const {
  rows: folds,
  masks,
  lookup,
  folds: weights,
} = read("artifacts/complex/parity.json");
const history = new Map(folds.map((r) => [r.index, r]));
function floats(file) {
  const b = readFileSync(file);
  return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
}
function conservative(row, id) {
  if (row.conservative) return row.conservative;
  const chroma = floats(join(row.signal, "chroma.f32"));
  const values = floats(join(row.signal, "heads.f32"));
  let offset = 0;
  const heads = [73, 13, 4, 4, 3, 3].map((size) =>
    values.subarray(offset, (offset += (values.length / 100) * size)),
  );
  const layers = weights[history.get(id).fold];
  return classify(row.events, chroma, heads, { masks, lookup, layers }, true);
}
const step = 512 / 22050;
const frame = (t) => Math.ceil(t / step);
const variants = {
  acoustic: { context: false },
  context: {},
  guarded: { guard: true },
};
function replay(row, partials, id) {
  const events = row.events;
  const adapter = row.adapter ?? history.get(id).results;
  const strict = conservative(row, id);
  const prior = new Map(adapter.map((v) => [v[0], v]));
  const veto = vetoContradictions(events, partials, model, strict);
  const versions = {},
    times = [];
  for (const [key, config] of Object.entries(variants)) {
    const options = { ...config, history: config.guard ? prior : undefined };
    const t = performance.now();
    versions[key] = propose(events, partials, model, options);
    times.push(performance.now() - t);
  }
  const input = {
    version: 1,
    duration: row.duration,
    words: [],
    chords: events,
  };
  const entries = [];
  const text = analysisToText(input, [], { timeline: entries });
  const song = { text };
  rememberAudioReview(song, { timeline: entries });
  const snapshot = structuredClone(entries);
  const spans = new Map(entries.map((e, i) => [frame(e.start), i]));
  const results = [];
  for (const [i, e] of events.entries()) {
    if (e.label === "N") continue;
    const a = frame(e.start),
      b = frame(e.end),
      base = decode(e.label);
    const k = spans.get(a),
      entry = entries[k];
    const whole = entry?.label === e.label && frame(entry.end) === b;
    const changes = {};
    for (const [key, proposals] of Object.entries(versions)) {
      const p = proposals[i];
      if (!p) continue;
      const proposal = decode(p.label);
      assert.equal(proposal[0], base[0]);
      const duplicate =
        whole &&
        reviewChoices(entry, entries).some(
          (label) => String(decode(label)) === String(proposal),
        );
      changes[key] = { chord: proposal, kind: p.kind, whole, duplicate };
      if (!whole || key !== "context") continue;
      const state = audioReview(song);
      const changed = correctAudioChord(state, k, p.label, false);
      assert.equal(changed.count, 1);
      const lines = changed.text.split("\n");
      for (const [j, item] of changed.entries.entries()) {
        assert.equal(item.start, entries[j].start);
        assert.equal(item.end, entries[j].end);
        assert.equal(item.label, j === k ? p.label : entries[j].label);
        assert.ok(
          lines[item.line].startsWith("[" + item.label + "]", item.offset),
        );
      }
      saveReview(changed.text, state, changed.entries);
      song.text = changed.text;
      assert.equal(audioReview(song).entries[k].label, p.label);
      song.text = text;
      assert.deepEqual(audioReview(song).entries, snapshot);
    }
    results.push({ a, b, base, changes, review: !!e.review });
  }
  assert.deepEqual(entries, snapshot);
  const choices = entries.map((e) => [
    frame(e.start),
    frame(e.end),
    decode(e.label),
    reviewChoices(e, entries).map(decode),
  ]);
  return { id, times, results, choices, adapter, strict, veto };
}
const web = [];
for (const [i, row] of rows.slice(0, 856).entries()) {
  const dev =
    row.group.includes("development") || row.group.startsWith("train-");
  if (dev !== (split === "dev")) continue;
  web.push(replay(row, load("partials-" + i), i));
}
const rendered = load(split).map((r, i) => replay(r, r.partials, "s" + i));
console.log(split, web.length, rendered.length);
writeFileSync(
  join(folder, "decisions-" + split + ".json"),
  JSON.stringify({ web, rendered }),
  { flag: "wx" },
);
