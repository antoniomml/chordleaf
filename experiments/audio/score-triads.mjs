// Clip-level chord identity only. Files have no annotated bass or boundaries.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { decode, movements, propose } from "./voicing.mjs";
import { registerChoice } from "./register-choice.mjs";
import { partialFeatures } from "./low-register.mjs";
const folder = process.argv[2],
  clips = join(folder, "triads");
const read = (dir, key) => JSON.parse(readFileSync(join(dir, key + ".json")));
const refs = read(clips, "references");
const runs = read(clips, "engine");
const previous = "artifacts/voicing";
const transitions = movements(read(previous, "splits").train);
const first = { layers: read(previous, "voicing"), transitions };
const model = { layers: read(folder, "voicing"), transitions };
const details = [];
const summary = {};
assert.equal(refs.length, 144);
assert.deepEqual(
  refs.map((r) => r.key),
  runs.map((r) => r.key),
);
for (const [i, { events, key, partials }] of runs.entries()) {
  const { reference, samples } = refs[i];
  const bytes = readFileSync(join(clips, key + ".f32"));
  assert.equal(bytes.byteLength, samples * 4);
  const audio = new Float32Array(bytes.buffer, bytes.byteOffset, samples);
  const full = partialFeatures(audio, events).map((x, j) =>
    partials[j] ? x : null,
  );
  assert.deepEqual(
    full.map((x) => x?.map((row) => row.slice(0, 24)) ?? null),
    partials,
  );
  const versions = {
    base: [],
    v1: propose(events, partials, first),
    filter: registerChoice(events, partials, first),
    v2: propose(events, full, model),
    clear: registerChoice(events, full, model, { strict: true }),
    open: registerChoice(events, full, model),
  };
  const result = {};
  for (const [name, changes] of Object.entries(versions)) {
    const duration = new Map();
    for (const [j, e] of events.entries()) {
      if (e.label === "N") continue;
      const chord = decode(changes[j]?.label ?? e.label)
        .slice(0, 2)
        .join();
      duration.set(chord, (duration.get(chord) ?? 0) + e.end - e.start);
    }
    const winner = [...duration].sort((a, b) => b[1] - a[1])[0]?.[0];
    const hit = winner === reference.join();
    result[name] = hit;
    const stats = (summary[name] ??= {
      correct: 0,
      major: 0,
      minor: 0,
      loss: 0,
      gain: 0,
      sus: 0,
      bass: 0,
    });
    stats.correct += Number(hit);
    stats[reference[1] === 145 ? "major" : "minor"] += Number(hit);
    stats.loss += Number(result.base && !hit);
    stats.gain += Number(!result.base && hit);
    for (const kind of ["sus", "bass"])
      stats[kind] += Number(changes.some((x) => x?.kind === kind));
  }
  details.push({ key, result });
}
console.log(summary);
writeFileSync(
  join(clips, "report.json"),
  JSON.stringify({ summary, details }, null, 2),
  { flag: "wx" },
);
