import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import manifest from "../../public/models/lv-chordia-web-v1/manifest.json" with { type: "json" };
import { noteEvidence } from "../../src/browser-audio/note-evidence.js";
const bands = process.argv.includes("--bands");
const cache = process.argv[2],
  delta = manifest.hop / manifest.sampleRate;
for (const dir of ["test", "development", "extra"]) {
  for (const stem of readdirSync(join(cache, dir))) {
    const folder = join(cache, dir, stem);
    const floats = (file) => {
      const bytes = readFileSync(join(folder, file));
      return new Float32Array(
        bytes.buffer,
        bytes.byteOffset,
        bytes.byteLength / 4,
      );
    };
    const data = floats("heads.f32");
    const frames = data.length / manifest.sizes.reduce((a, b) => a + b);
    let offset = 0;
    const heads = manifest.sizes.map((size) =>
      data.subarray(offset, (offset += size * frames)),
    );
    const { chords } = JSON.parse(readFileSync(join(folder, "result.json")));
    const events = chords.map((c) => ({
      start: Math.round(c.start / delta),
      end: Math.round(c.end / delta),
      state: manifest.dictionary.find((s) => s.rawLabel === c.rawLabel),
    }));
    writeFileSync(
      join(folder, bands ? "bands-evidence.json" : "evidence.json"),
      JSON.stringify(noteEvidence(events, heads, floats("chroma.f32"), bands)),
    );
  }
}
