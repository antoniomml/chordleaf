import { readFileSync as read } from "node:fs";
import { progressionScores } from "./progressions.js";
const data = read(process.argv[2]);
const frames = new Float32Array(
  data.buffer,
  data.byteOffset,
  data.byteLength / 4,
);
let error = 0,
  different = 0;
for (let start = 0; start < frames.length;) {
  const n = frames[start++],
    song = frames.slice(start, (start += 12));
  const locals = Array.from({ length: n }, () =>
    frames.slice(start, (start += 12)),
  );
  for (const row of progressionScores({ song, locals })) {
    const expected = frames.slice(start, (start += 24));
    for (let j = 0; j < 24; j++)
      error = Math.max(error, Math.abs(row[j] - expected[j]));
    different += Number(
      row.indexOf(Math.max(...row)) !== expected.indexOf(Math.max(...expected)),
    );
  }
}
console.log("max logit error", error, "different predictions", different);
if (!(error < 0.001) || different) process.exitCode = 1;
