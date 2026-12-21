// Run both postprocessors on the same saved network outputs. No reference
// labels or file-specific policy are passed to either decoder.
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import manifest from "../../public/models/lv-chordia-web-v1/manifest.json" with { type: "json" };
import weights from "../../src/browser-audio/partials.json" with { type: "json" };
import { analysisToText } from "../../src/audio-import.js";
import { reviewChoices, reviewVariants } from "../../src/audio-review.js";
import { decode } from "./voicing.mjs";
const folder = process.argv[2];
const read = (file) => JSON.parse(readFileSync(file));
function floats(file) {
  const b = readFileSync(file);
  return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
}
async function load(path) {
  const base = pathToFileURL(resolve(path, "src/browser-audio") + "/");
  const modules = await Promise.all(
    [
      "chord-decoder",
      "partials",
      "chord-choices",
      "wave",
      ...(path ? [] : ["second-listen"]),
    ].map((name) => import(new URL(name + ".js", base))),
  );
  return Object.assign({}, ...modules);
}
const versions = [await load(join(folder, "baseline")), await load("")];
const rows = read("artifacts/fusion/features.json"),
  sources = read("artifacts/second/run/sources.json");
const delta = manifest.hop / manifest.sampleRate;
const frame = (t) => Math.ceil(t / delta);
const result = [];
for (const [id, { dir, signal, group }] of sources.entries()) {
  if (group.includes("development") || group.startsWith("train-")) continue;
  const { duration, events: reference } = rows[id];
  assert.equal(rows[id].signal, signal);
  const audio = floats(join(dir, "audio.f32")),
    chroma = floats(join(signal, "chroma.f32"));
  const raw = floats(join(signal, "heads.f32"));
  const n = raw.length / manifest.sizes.reduce((a, b) => a + b);
  let offset = 0;
  const heads = manifest.sizes.map((size) =>
    raw.subarray(offset, (offset += size * n)),
  );
  const data = [];
  for (const k of result.length % 2 ? [1, 0] : [0, 1]) {
    const v = versions[k];
    const t = performance.now();
    const track = k ? v.waveTrack(chroma) : null;
    const initial = k
      ? v.decodeChordProbabilities(
          heads,
          manifest,
          duration,
          chroma,
          undefined,
          undefined,
          undefined,
          track,
        )
      : v.decodeChordProbabilities(heads, manifest, duration, chroma);
    const refined = v.refinePartials(
      initial,
      v.partialFeatures(audio, initial),
      weights,
    );
    const annotated = v.chordChoices(refined, initial, heads[0], delta);
    const events = k
      ? v.recoverChordGaps(
          v.secondListen(audio, annotated, chroma, delta, track),
          chroma,
          delta,
          track,
        )
      : annotated;
    const ms = performance.now() - t;
    if (k) assert.deepEqual(events, reference, "Drift in " + id);
    const timeline = [];
    analysisToText({ version: 1, duration, words: [], chords: events }, [], {
      timeline,
    });
    data[k] = {
      ms,
      events: events.map((e) => [
        frame(e.start),
        frame(e.end),
        decode(e.label),
        e.recovered || false,
        e.secondListen || false,
      ]),
      choices: timeline.map((e) => {
        const choices = reviewChoices(e, timeline);
        return [
          frame(e.start),
          frame(e.end),
          decode(e.label),
          choices.map(decode),
          k ? reviewVariants(e.label, choices).map(decode) : [],
        ];
      }),
    };
  }
  result.push({ id, data });
}
assert.equal(result.length, 724);
writeFileSync(join(folder, "comparison.json"), JSON.stringify(result), {
  flag: "wx",
});
