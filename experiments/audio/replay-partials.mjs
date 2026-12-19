import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { refinePartials } from "../../src/browser-audio/partials.js";
import { guitarChord } from "../../src/guitar-chords.js";
import { chordRE } from "../../src/music.js";
const [, , v, n, cache, ...modes] = process.argv;
const read = (p) => JSON.parse(readFileSync(p));
const nets = new Map([
  [
    "0",
    read(new URL("../../src/browser-audio/partials.json", import.meta.url)),
  ],
]);
for (const mode of modes) {
  const isSong = mode === "aam" || mode === "singing";
  const dirs = isSong
    ? [mode]
    : ["development", "extra", "test"].map((x) =>
        mode === "clean" ? x : mode + "-" + x,
      );
  for (const dir of dirs) {
    for (const name of readdirSync(join(mode === "aam" ? n : v, dir))) {
      const out = join(mode === "aam" ? n : v, dir, name);
      const from = isSong ? out : join(cache, dir, name);
      const features = read(join(out, "partials.json"));
      for (const strict of isSong ? [false] : [false, true]) {
        const fold = isSong
          ? "0"
          : name.split("_")[1].split("-")[0].at(-1) +
            (strict ? "-" + Number(name.split("_")[0]) : "");
        if (!nets.has(fold))
          nets.set(fold, read(join(v, "net-" + fold + ".json")));
        const previous =
          mode === "singing"
            ? read(join(out, "result.json")).chords
            : read(join(from, strict ? "wave-strict.json" : "wave.json"))
                .hybrid;
        if (previous.length !== features.length)
          throw Error("Event count mismatch: " + out);
        const hybrid = refinePartials(previous, features, nets.get(fold));
        for (const e of hybrid)
          if (e.label !== "N" && !chordRE.test(e.label)) throw Error(e.label);
        writeFileSync(
          join(out, strict ? "fine-strict.json" : "fine.json"),
          JSON.stringify({
            previous,
            hybrid,
            oldGuitar: previous.map((e) => guitarChord(e.label)),
            guitar: hybrid.map((e) => guitarChord(e.label)),
          }),
        );
      }
    }
  }
}
