// Score held-out compositions with the exact JS policy used by the browser.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import manifest from "../../public/models/lv-chordia-web-v1/manifest.json" with { type: "json" };
import { decodeChordProbabilities } from "../../src/browser-audio/chord-decoder.js";
import { guitarChord } from "../../src/guitar-chords.js";
import { chordRE } from "../../src/music.js";
const cache = process.argv[2];
const strict = process.argv.includes("--strict");
const bands = process.argv.includes("--bands");

const models = [1, 2, 3].map((n) =>
  JSON.parse(readFileSync(join(cache, "quality-" + n + ".json"))),
);

const notes = process.argv.includes("--hybrid")
  ? [1, 2, 3].map((n) =>
      JSON.parse(readFileSync(join(cache, "notes-" + n + ".json"))),
    )
  : null;
if ((bands || strict) && !notes)
  throw Error("--bands and --strict require --hybrid");
for (const dir of readdirSync(cache).filter((x) =>
  /^(?:(?:separated|demucs|mixed)-)?(?:test|development|extra)$/.test(x),
)) {
  if (process.argv.includes("--dev") && !dir.endsWith("development")) continue;
  for (const stem of readdirSync(join(cache, dir))) {
    const folder = join(cache, dir, stem);
    const group = Number(stem.split("_")[1].split("-")[0].at(-1));
    const key = group + "-" + Number(stem.split("_")[0]);
    const readModel = (name) =>
      JSON.parse(readFileSync(join(cache, name + "-" + key + ".json")));
    const model = strict ? readModel("quality") : models[group - 1];
    const floats = (file) => {
      const bytes = readFileSync(join(folder, file));
      return new Float32Array(
        bytes.buffer,
        bytes.byteOffset,
        bytes.byteLength / 4,
      );
    };
    const chroma = floats("chroma.f32"),
      data = floats("heads.f32");
    const frames = data.length / manifest.sizes.reduce((a, b) => a + b);
    let offset = 0;
    const heads = manifest.sizes.map((size) =>
      data.subarray(offset, (offset += size * frames)),
    );
    const { chords, duration } = JSON.parse(
      readFileSync(join(folder, "result.json")),
    );
    if (notes) {
      const intervals = strict ? readModel("notes") : notes[group - 1];
      const hybrid = decodeChordProbabilities(
        heads,
        manifest,
        duration,
        chroma,
        model,
        intervals,
        bands
          ? strict
            ? readModel("bands-notes")
            : JSON.parse(
                readFileSync(join(cache, "bands-notes-" + group + ".json")),
              )
          : null,
      );
      for (const c of hybrid)
        if (c.label !== "N" && !chordRE.test(c.label)) throw Error(c.label);
      const old = bands
        ? decodeChordProbabilities(
            heads,
            manifest,
            duration,
            chroma,
            model,
            intervals,
            null,
          )
        : strict
          ? decodeChordProbabilities(
              heads,
              manifest,
              duration,
              chroma,
              model,
              null,
            )
          : JSON.parse(readFileSync(join(folder, "guarded.json")));
      writeFileSync(
        join(
          folder,
          bands
            ? strict
              ? "bands-strict.json"
              : "bands.json"
            : strict
              ? "strict.json"
              : "hybrid.json",
        ),
        JSON.stringify({
          hybrid,
          previous: old,
          oldGuitar: old.map((c) => guitarChord(c.label)),
          guitar: hybrid.map((c) => guitarChord(c.label)),
        }),
      );
      continue;
    }
    const baseline = decodeChordProbabilities(
      heads,
      manifest,
      duration,
      chroma,
      null,
    );
    if (JSON.stringify(baseline) !== JSON.stringify(chords))
      throw Error("Baseline mismatch at " + folder);
    const corrected = decodeChordProbabilities(
      heads,
      manifest,
      duration,
      chroma,
      model,
    );
    writeFileSync(join(folder, "guarded.json"), JSON.stringify(corrected));
  }
}
