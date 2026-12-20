import { readFileSync as read, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  listenFeatures,
  chooseSecond,
} from "../../src/browser-audio/second-listen.js";
const floats = (path) => {
  const b = read(path);
  return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
};
for (const line of JSON.parse(read(process.argv[2]))) {
  const { dir, signal, out } = line;
  const events = JSON.parse(read(join(dir, "fine.json"))).hybrid;
  const audio = floats(join(dir, "audio.f32")),
    chroma = floats(join(signal, "chroma.f32"));
  const start = performance.now();
  const rows = listenFeatures(audio, events, chroma, 512 / 22050);
  const revised = events.map((event, i) => chooseSecond(event, rows[i]));
  const ms = performance.now() - start;
  writeFileSync(out, JSON.stringify({ rows, ms, revised }));
}
