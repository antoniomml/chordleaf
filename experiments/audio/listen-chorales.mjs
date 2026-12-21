// Test harness only. Capture existing arrays before second listen and gap recovery.
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { registerHooks } from "node:module";
import { join } from "node:path";
import assert from "node:assert/strict";
const folder = process.argv[2];
const url = new URL("../../src/browser-audio/chords.js", import.meta.url);
// Keep the comparison reproducible after changing the decoder locally.
const decoder = new URL("./chord-decoder.js", url);
const baseline = execFileSync(
  "git",
  ["show", "870bd17:src/browser-audio/chord-decoder.js"],
  { encoding: "utf8" },
);
const hook = registerHooks({
  load(id, context, next) {
    if (id === decoder.href)
      return { format: "module", shortCircuit: true, source: baseline };
    if (id !== url.href) return next(id, context);
    const source = readFileSync(url, "utf8").replace(
      "partialFeatures(audio, events),",
      "(capture = { events, partials: partialFeatures(audio, events), probabilities }).partials,",
    );
    return {
      format: "module",
      shortCircuit: true,
      source: source + "\nexport let capture;\n",
    };
  },
});
const engine = await import(url);
hook.deregister();
const ort = await import("onnxruntime-web/webgpu");
ort.env.wasm.numThreads = 1;
function local(_, file, type) {
  const bytes = readFileSync(join("public/models/lv-chordia-web-v1", file));
  return type
    ? JSON.parse(bytes)
    : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}
const rows = [];
for (const { key, samples } of JSON.parse(
  readFileSync(join(folder, "references.json")),
)) {
  const b = readFileSync(join(folder, key + ".f32"));
  const audio = new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
  assert.equal(audio.length, samples);
  const start = performance.now();
  const events = await engine.recognizeBrowserChords(
    audio,
    local,
    () => {},
    false,
  );
  const ms = performance.now() - start;
  const raw = engine.capture;
  const byStart = new Map(raw.events.map((e, i) => [e.start, i]));
  const partials = events.map((e) => {
    const i = byStart.get(e.start);
    return i !== undefined && raw.events[i].end === e.end
      ? raw.partials[i]
      : null;
  });
  rows.push({ key, events, partials, duration: samples / 22050, ms });
  const [triads, bass] = raw.probabilities;
  writeFileSync(
    join(folder, key + "-heads.f32"),
    new Float32Array([...triads, ...bass]),
    { flag: "wx" },
  );
  console.log(key, events.length, Math.round(ms));
}
writeFileSync(join(folder, "engine.json"), JSON.stringify(rows), {
  flag: "wx",
});
