// Compare the original windowing loop, its in-bounds equivalent and (Node
// only) a research collector using those same FFTs. Never upload samples.
import { readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import assert from "node:assert/strict";
import { partialFeatures as current } from "../../src/browser-audio/partials.js";
import { instrument } from "./low-register.mjs";
const [folder, mode, cache = folder, offset = "0"] = process.argv.slice(2);
assert.ok(["0", "12"].includes(offset));
const url = new URL("../../src/browser-audio/partials.js", import.meta.url);
const baseline = execFileSync(
  "git",
  ["show", "870bd17:src/browser-audio/partials.js"],
  { encoding: "utf8" },
);
const rows = JSON.parse(readFileSync("artifacts/fusion/features.json")).slice(
  0,
  856,
);
const sources = JSON.parse(readFileSync("artifacts/second/run/sources.json"));
assert.equal(sources.length, rows.length);
function input(i) {
  const bytes = readFileSync(join(sources[i].dir, "audio.f32"));
  const audio = new Float32Array(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength / 4,
  );
  const events = rows[i].events.map((e) =>
    e.recovered ? { ...e, label: "N" } : e,
  );
  assert.equal(rows[i].signal, sources[i].signal);
  return [audio, events];
}
const report = {};
if (mode === "node") {
  const hook = registerHooks({
    load(id, ctx, next) {
      if (id === url.href + "?baseline")
        return { format: "module", shortCircuit: true, source: baseline };
      return next(id, ctx);
    },
  });
  const { partialFeatures: original } = await import(url.href + "?baseline");
  hook.deregister();
  const methods = [original, current, await instrument(true)];
  const times = [];
  let count = 0;
  for (let i = 0; i < rows.length; i++) {
    const args = input(i);
    const ms = [],
      out = [];
    for (let j = 0; j < 3; j++) {
      const k = (i + j) % 3;
      const t = performance.now();
      out[k] = methods[k](...args);
      ms[k] = performance.now() - t;
    }
    assert.deepEqual(out[0], out[1]);
    assert.deepEqual(
      out[0],
      out[2].map((x) => x?.map((row) => row.slice(0, 24)) ?? null),
    );
    assert.deepEqual(
      out[2].map((x) => x?.map((row) => row.slice(24)) ?? null),
      JSON.parse(readFileSync(join(cache, "low-" + i + ".json"))),
    );
    count += out[0].filter(Boolean).length;
    times.push(ms);
  }
  report.node = { count, tracks: rows.length, times };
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
        name: "compare-partials",
        enforce: "pre",
        resolveId(id) {
          if (id === entry + "?baseline") return id;
        },
        load(id) {
          if (id === compare)
            return `export {partialFeatures as original} from ${JSON.stringify(entry + "?baseline")};
 export {partialFeatures as current} from ${JSON.stringify(entry)};`;
          if (id === entry + "?baseline") return baseline;
        },
      },
    ],
    build: {
      write: false,
      lib: { entry: compare, name: "partials", formats: ["iife"] },
    },
  });
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ offline: true });
      await page.addScriptTag({ content: bundle.output[0].code });
      const times = [];
      let count = 0;
      for (let i = Number(offset); i < rows.length; i += 24) {
        const [audio, events] = input(i);
        const bytes = Buffer.from(
          audio.buffer,
          audio.byteOffset,
          Math.min(audio.length, 22050 * 12) * 4,
        );
        const result = await page.evaluate(
          ({ data, events }) => {
            const samples = new Float32Array(
              Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer,
            );
            const { original, current } = window.partials;
            if (original === current) throw Error("Missing baseline");
            const ms = [0, 0];
            let reference;
            for (let pass = 0; pass < 9; pass++) {
              for (const j of [pass % 2, 1 - (pass % 2)]) {
                const fn = j ? current : original;
                const t = performance.now();
                const out = fn(samples, events);
                if (pass) ms[j] += (performance.now() - t) / 8;
                reference ??= out;
                if (JSON.stringify(out) !== JSON.stringify(reference))
                  throw Error("Partials drift");
              }
            }
            return { ms, count: reference.filter(Boolean).length };
          },
          {
            data: bytes.toString("base64"),
            events: events
              .filter((e) => e.start < 12)
              .map((e) => ({ ...e, end: Math.min(e.end, 12) })),
          },
        );
        count += result.count;
        times.push(result.ms);
      }
      report[engine.name()] = { count, tracks: times.length, times };
    } finally {
      await browser.close();
    }
  }
} else throw Error("Choose node or browser");
for (const [name, { count, tracks, times }] of Object.entries(report))
  console.log(
    name,
    count,
    tracks,
    times[0].map((_, i) => times.reduce((s, t) => s + t[i], 0) / tracks),
  );
writeFileSync(
  join(folder, "partials-" + mode + ".json"),
  JSON.stringify(report),
  { flag: "wx" },
);
