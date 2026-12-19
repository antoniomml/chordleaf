import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import manifest from "../../public/models/lv-chordia-web-v1/manifest.json" with { type: "json" };
import {
  waveTrack,
  waveEvents,
  refineWave,
  pitchNetwork,
} from "../../src/browser-audio/wave.js";
import { decodeChordProbabilities } from "../../src/browser-audio/chord-decoder.js";
import { guitarChord } from "../../src/guitar-chords.js";
import { chordRE } from "../../src/music.js";
const [, , cache, folder] = process.argv;
const dev = process.argv.includes("--dev");
const delta = manifest.hop / manifest.sampleRate;
function floats(path) {
  const b = readFileSync(path);
  return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
}
const examples = floats(join(folder, "examples.f32"));
const run = pitchNetwork(),
  out = new Float64Array(48);
let tp = 0,
  fp = 0,
  fn = 0,
  roots = 0;
for (let i = 196608 * 26; i < examples.length; i += 26) {
  run(examples, i + 14, out);
  for (let j = 0; j < 12; j++) {
    const y = examples[i + 2 + j];
    if (out[j] >= 0.5) {
      tp += y;
      fp += 1 - y;
    } else fn += y;
  }
  roots += Number(
    out.indexOf(Math.max(...out.subarray(12, 24)), 12) === 12 + examples[i],
  );
}
console.log({ tp, fp, fn, roots });
function replay(dir, aam) {
  const read = (name) => JSON.parse(readFileSync(join(dir, name + ".json")));
  const { duration } = read("result");
  const chroma = floats(join(dir, "chroma.f32"));
  const track = waveTrack(chroma);
  const solo = waveEvents(track, delta, duration);
  for (const strict of aam ? [false] : [false, true]) {
    let old;
    if (aam) {
      const data = floats(join(dir, "heads.f32")),
        frames = data.length / manifest.sizes.reduce((a, b) => a + b);
      let offset = 0;
      const heads = manifest.sizes.map((n) =>
        data.subarray(offset, (offset += n * frames)),
      );
      old = decodeChordProbabilities(
        heads,
        manifest,
        duration,
        chroma,
        undefined,
        undefined,
        undefined,
        false,
      );
    } else old = read(strict ? "bands-strict" : "bands").hybrid;
    const hybrid = refineWave(old, track, delta);
    for (const e of hybrid)
      if (e.label !== "N" && !chordRE.test(e.label)) throw Error(e.label);
    writeFileSync(
      join(dir, strict ? "wave-strict.json" : "wave.json"),
      JSON.stringify({
        previous: old,
        hybrid,
        solo,
        oldGuitar: old.map((e) => guitarChord(e.label)),
        guitar: hybrid.map((e) => guitarChord(e.label)),
      }),
    );
  }
}
for (const name of readdirSync(join(folder, "aam"))) {
  if (!dev || Number(name) <= 6) replay(join(folder, "aam", name), true);
}
for (const dir of readdirSync(cache).filter((x) =>
  /^(?:(?:separated|demucs|mixed)-)?(?:test|development|extra)$/.test(x),
)) {
  if (dev && !dir.endsWith("development")) continue;
  for (const stem of readdirSync(join(cache, dir)))
    replay(join(cache, dir, stem), false);
}
