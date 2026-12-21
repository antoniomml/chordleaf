// Compare the full JS decoder with the pre-optimization source in Git.
// The production module and the reference share the same downstream logic.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { decodeChordProbabilities as current } from "../../src/browser-audio/chord-decoder.js";
import manifest from "../../public/models/lv-chordia-web-v1/manifest.json" with { type: "json" };
const [folder, mode] = process.argv.slice(2);
const path = "src/browser-audio/chord-decoder.js";
const reference = execFileSync("git", ["show", "870bd17:" + path], {
  encoding: "utf8",
});
const url = new URL("../../" + path + "?reference", import.meta.url);
const hook = registerHooks({
  load(id, context, next) {
    if (id === url.href)
      return { format: "module", shortCircuit: true, source: reference };
    return next(id, context);
  },
});
const { decodeChordProbabilities: original } = await import(url);
hook.deregister();
const rows = JSON.parse(readFileSync("artifacts/fusion/features.json")).slice(
  0,
  856,
);
assert.equal(rows.length, 856);
function floats(path) {
  const bytes = readFileSync(path + ".f32");
  return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
}
function input({ signal, duration }) {
  const values = floats(join(signal, "heads"));
  const n = values.length / 100;
  let a = 0;
  const heads = manifest.sizes.map((size) =>
    values.subarray(a, (a += size * n)),
  );
  assert.equal(a, values.length);
  return [heads, manifest, duration, floats(join(signal, "chroma"))];
}
const report = {};
if (mode === "node") {
  const times = [0, 0];
  let count = 0,
    frames = 0;
  for (const [i, row] of rows.entries()) {
    const args = input(row);
    const out = [];
    for (const j of [i % 2, 1 - (i % 2)]) {
      const fn = j ? current : original;
      const start = performance.now();
      out[j] = fn(...args);
      times[j] += performance.now() - start;
    }
    assert.deepEqual(out[1], out[0]);
    count += out[0].length;
    frames += args[0][0].length / 73;
  }
  report.node = { count, frames, times, tracks: rows.length };
} else if (mode === "browser") {
  const { build } = await import("vite");
  const { chromium, webkit } = await import("@playwright/test");
  const entry = fileURLToPath(url),
    compare = fileURLToPath(import.meta.url);
  const [bundle] = await build({
    configFile: false,
    publicDir: false,
    logLevel: "error",
    plugins: [
      {
        name: "decoder-comparison",
        enforce: "pre",
        resolveId(id) {
          if (id === entry + "?reference") return id;
        },
        load(id) {
          if (id === compare)
            return `export {decodeChordProbabilities as original} from ${JSON.stringify(entry + "?reference")};
 export {decodeChordProbabilities as current} from ${JSON.stringify(entry)};`;
          if (id === entry + "?reference") return reference;
        },
      },
    ],
    build: {
      write: false,
      lib: { entry: compare, name: "decoder", formats: ["iife"] },
    },
  });
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ offline: true });
      await page.addScriptTag({ content: bundle.output[0].code });
      const times = Array.from({ length: 4 }, () => [0, 0]);
      let count = 0,
        tracks = 0;
      for (let i = 0; i < rows.length; i += 24) {
        const [heads, , duration, chroma] = input(rows[i]);
        const result = await page.evaluate(
          ({ data, manifest, duration }) => {
            const [chroma, ...heads] = data.map((s) => {
              const binary = atob(s);
              return new Float32Array(
                Uint8Array.from(binary, (c) => c.charCodeAt(0)).buffer,
              );
            });
            const { current, original } = window.decoder;
            if (current === original) throw Error("Missing baseline");
            const times = [];
            let reference;
            for (let pass = 0; pass < 5; pass++) {
              const pair = [];
              for (const j of [pass % 2, 1 - (pass % 2)]) {
                const fn = j ? current : original;
                const t = performance.now();
                const out = fn(heads, manifest, duration, chroma);
                pair[j] = performance.now() - t;
                reference ??= out;
                if (JSON.stringify(reference) !== JSON.stringify(out))
                  throw Error("Decoder drift");
              }
              if (pass) times.push(pair);
            }
            return { times, count: reference.length };
          },
          {
            data: [chroma, ...heads].map((x) =>
              Buffer.from(x.buffer, x.byteOffset, x.byteLength).toString(
                "base64",
              ),
            ),
            manifest,
            duration,
          },
        );
        count += result.count;
        tracks++;
        result.times.forEach((v, j) => v.forEach((t, k) => (times[j][k] += t)));
      }
      report[engine.name()] = { count, tracks, times };
    } finally {
      await browser.close();
    }
  }
} else throw Error("Choose node or browser");
console.log(report, JSON.stringify(report));
writeFileSync(
  join(folder, "decoder-" + mode + ".json"),
  JSON.stringify(report),
  { flag: "wx" },
);
