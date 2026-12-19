import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { partialFeatures } from "../../src/browser-audio/partials.js";
import { analyzeSpectrum } from "../../src/browser-audio/tuning.js";
const [, , v, n, cache, mode] = process.argv;
function floats(path) {
  const b = readFileSync(path);
  return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
}
const guitar = !["aam", "singing"].includes(mode);
const dirs =
  mode === "guitar"
    ? [
        "development",
        "extra",
        "test",
        "mixed-development",
        "mixed-extra",
        "mixed-test",
      ]
    : guitar
      ? ["development", "extra", "test"].map((s) => mode + "-" + s)
      : [mode];
for (const dir of dirs) {
  const root = dir === "aam" ? n : v;
  for (const name of readdirSync(join(root, dir))) {
    const out = join(root, dir, name);
    const from = guitar ? join(cache, dir, name) : out;
    const audio = floats(join(out, "audio.f32"));
    const read = (file) => JSON.parse(readFileSync(join(from, file)));
    const chords =
      dir === "singing" ? read("result.json").chords : read("wave.json").hybrid;
    if (guitar) {
      const chroma = analyzeSpectrum(audio).chroma;
      const ref = floats(join(from, "chroma.f32"));
      if (
        chroma.length !== ref.length ||
        chroma.some((x, i) => Math.abs(x - ref[i]) > 0.0001)
      )
        throw Error("Audio mismatch: " + out);
    }
    writeFileSync(
      join(out, "partials.json"),
      JSON.stringify(partialFeatures(audio, chords)),
    );
  }
  console.log(dir);
}
