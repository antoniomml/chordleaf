import { readFileSync as read, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import manifest from "../../public/models/lv-chordia-web-v1/manifest.json" with { type: "json" };
import { decodeChordProbabilities } from "../../src/browser-audio/chord-decoder.js";
import { chordChoices } from "../../src/browser-audio/chord-choices.js";
import { secondListen } from "../../src/browser-audio/second-listen.js";
import { chordOdds } from "../../src/browser-audio/billboard.js";
import {
  progressionInput,
  progressionScores,
  progressionChoices,
} from "./progressions.js";
const delta = manifest.hop / manifest.sampleRate;
const floats = (path) => {
  const b = read(path);
  return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
};
const [out, index, clips] = process.argv.slice(2);
const sources = index === "-" ? [] : JSON.parse(read(index));
if (clips)
  for (const d of readdirSync(clips)) {
    const dir = join(clips, d);
    sources.push({ dir, signal: dir, group: "open" });
  }
const rows = [];
for (const { group, dir, signal } of sources) {
  const { hybrid, id } = JSON.parse(read(join(dir, "fine.json")));
  const chroma = floats(join(signal, "chroma.f32"));
  const audio = floats(join(dir, "audio.f32"));
  const heads = floats(join(signal, "heads.f32"));
  const frames = heads.length / manifest.sizes.reduce((a, b) => a + b);
  let offset = 0;
  const probs = manifest.sizes.map((size) =>
    heads.subarray(offset, (offset += frames * size)),
  );
  const first = decodeChordProbabilities(
    probs,
    manifest,
    audio.length / 22050,
    chroma,
  );
  const before = secondListen(
    audio,
    chordChoices(hybrid, first, probs[0], delta),
    chroma,
    delta,
  );
  const t = performance.now();
  const input = progressionInput(chroma);
  const scores = progressionScores(input);
  const ms = performance.now() - t;
  const prediction = (row, i) =>
    input.locals[i].some((v) => v > 0) ? row.indexOf(Math.max(...row)) : -1;
  const temporal = scores.map(prediction);
  const local = input.locals.map((x, i) =>
    prediction(chordOdds(x, input.song), i),
  );
  const cases = [];
  const after = progressionChoices(
    before,
    input,
    scores,
    delta,
    probs[0],
    (event, features) => cases.push({ event, features }),
  );
  rows.push({
    local,
    temporal,
    cases,
    group,
    signal,
    id,
    ms,
    duration: audio.length / 22050,
    events: before.length,
    review: before.filter((e) => e.review).length,
    suggestions: after.flatMap((e, i) =>
      e === before[i] ? [] : [{ ...before[i], choice: e.alternatives[0] }],
    ),
  });
  if (rows.length % 100 === 0) console.log(rows.length);
}
writeFileSync(out, JSON.stringify(rows));
