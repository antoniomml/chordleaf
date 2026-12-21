// The reference files must come from listen-chorales using the original decoder.
// Replay without any hooks, including both refinement passes and gap recovery.
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { join } from "node:path";
import { recognizeBrowserChords } from "../../src/browser-audio/chords.js";
import * as ort from "onnxruntime-web/webgpu";
ort.env.wasm.numThreads = 1;
const folder = process.argv[2];
function local(_, file, type) {
  const bytes = readFileSync(join("public/models/lv-chordia-web-v1", file));
  return type
    ? JSON.parse(bytes)
    : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}
const summary = {};
const banks = process.argv.includes("--piano")
  ? ["pairs", "test", "dev"].map((key) => [key, join(folder, key)])
  : [
      ["winds", folder],
      ["guitar", join(folder, "triads")],
    ];
for (const [bank, dir] of banks) {
  const reference = JSON.parse(readFileSync(join(dir, "engine.json")));
  const results = [];
  for (const { key, events, duration } of reference) {
    const data = readFileSync(join(dir, key + ".f32"));
    const audio = new Float32Array(
      data.buffer,
      data.byteOffset,
      data.byteLength / 4,
    );
    assert.equal(audio.length / 22050, duration);
    const start = performance.now();
    const actual = await recognizeBrowserChords(audio, local, () => {}, false);
    const ms = performance.now() - start;
    assert.deepEqual(actual, events, key);
    results.push({ key, ms, events: actual.length });
  }
  summary[bank] = results;
  console.log(
    bank,
    results.length,
    results.reduce((a, b) => a + b.events, 0),
  );
}
writeFileSync(join(folder, "parity-real.json"), JSON.stringify(summary), {
  flag: "wx",
});
