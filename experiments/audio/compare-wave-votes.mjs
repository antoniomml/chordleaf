// Use the same cached chroma and song order as score-windows.py.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { waveEvents, waveTrack } from "../../src/browser-audio/wave.js";
const [, , out, ...sources] = process.argv;
mkdirSync(join(out, "wave"), { recursive: true });
for (const [i, source] of sources.entries()) {
  const bytes = readFileSync(join(source, "chroma.f32"));
  const chroma = new Float32Array(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength / 4,
  );
  const { duration } = JSON.parse(readFileSync(join(source, "result.json")));
  const chords = waveEvents(waveTrack(chroma), 512 / 22050, duration);
  writeFileSync(
    join(out, "wave", String(i + 1) + ".json"),
    JSON.stringify({ chords, seconds: 0 }),
  );
}
