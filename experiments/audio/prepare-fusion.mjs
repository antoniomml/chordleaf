import { readFileSync as read, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import manifest from "../../public/models/lv-chordia-web-v1/manifest.json" with { type: "json" };
import { decodeChordProbabilities } from "../../src/browser-audio/chord-decoder.js";
import { chordChoices } from "../../src/browser-audio/chord-choices.js";
import { secondListen } from "../../src/browser-audio/second-listen.js";
import { recoverChordGaps } from "../../src/browser-audio/wave.js";
import {
  partialFeatures,
  refinePartials,
} from "../../src/browser-audio/partials.js";
import weights from "../../src/browser-audio/partials.json" with { type: "json" };
import { fusionFeatures } from "./fusion.js";
const delta = manifest.hop / manifest.sampleRate;
const floats = (path) => {
  const b = read(path);
  return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
};
const [out, index, clips] = process.argv.slice(2);
const sources = JSON.parse(read(index));
for (const d of readdirSync(clips)) {
  const dir = join(clips, d);
  sources.push({ dir, signal: dir, group: "open", sha: d });
}
const rows = [];
for (const { group, dir, signal, sha } of sources) {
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
  const refined = refinePartials(first, partialFeatures(audio, first), weights);
  const events = recoverChordGaps(
    secondListen(
      audio,
      chordChoices(refined, first, probs[0], delta),
      chroma,
      delta,
    ),
    chroma,
    delta,
  );
  const t = performance.now();
  const features = fusionFeatures(events, chroma, delta, probs[0]);
  const ms = performance.now() - t;
  rows.push({
    group,
    signal,
    sha,
    ms,
    events,
    features,
    duration: audio.length / 22050,
  });
  if (rows.length % 100 === 0) console.log(rows.length);
}
writeFileSync(out, JSON.stringify(rows));
