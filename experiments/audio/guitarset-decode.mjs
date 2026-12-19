// Bridge for the offline GuitarSet benchmark. Use the same JS frontend and
// decoder as the worker even when running the five ONNX nets in Python.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import weights from "../../src/browser-audio/partials.json" with { type: "json" };
import {
  partialFeatures,
  refinePartials,
} from "../../src/browser-audio/partials.js";
import manifest from "../../public/models/lv-chordia-web-v1/manifest.json" with { type: "json" };
import { analyzeSpectrum } from "../../src/browser-audio/tuning.js";
import { decodeChordProbabilities } from "../../src/browser-audio/chord-decoder.js";
const [, , action, folder] = process.argv;
function floats(file) {
  const bytes = readFileSync(join(folder, file));
  return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
}
if (action === "tune") {
  const { tuning, chroma } = analyzeSpectrum(floats("audio.f32"));
  writeFileSync(join(folder, "chroma.f32"), chroma);
  console.log(tuning);
} else if (action === "decode") {
  const data = floats("heads.f32");
  const frames = data.length / manifest.sizes.reduce((a, b) => a + b);
  let offset = 0;
  const heads = manifest.sizes.map((size) =>
    data.subarray(offset, (offset += size * frames)),
  );
  const result = decodeChordProbabilities(
    heads,
    manifest,
    Number(process.argv[4]),
    floats("chroma.f32"),
    // Cache baseline events before fitting the optional quality classifier.
    ["web", "wave"].includes(process.argv[5]) ? undefined : null,
  );
  const final =
    process.argv[5] === "web"
      ? refinePartials(
          result,
          partialFeatures(floats("audio.f32"), result),
          weights,
        )
      : result;
  console.log(JSON.stringify(final));
} else throw Error("Unknown benchmark step");
