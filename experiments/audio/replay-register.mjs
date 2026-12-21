import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { reviewReplay } from "./review-replay.mjs";
import { movements, propose } from "./voicing.mjs";
import { registerChoice, corroborated } from "./register-choice.mjs";
import { temporalChoice, isolatedChoice } from "./temporal-choice.mjs";
const [folder, split, mode] = process.argv.slice(2);
const temporal = mode === "--temporal";
const output = temporal ? (process.argv[5] ?? folder) : (mode ?? folder);
const real = temporal ? "artifacts/real-chords" : folder;
assert.ok(["dev", "test"].includes(split));
const read = (file) => JSON.parse(readFileSync(file + ".json"));
const prior = (k) => read(join("artifacts/voicing", k));
const load = (k) => read(join(folder, k));
const original = {
  layers: prior("voicing"),
  transitions: movements(prior("splits").train),
};
const model = {
  layers: read(join(real, "voicing")),
  transitions: original.transitions,
};
const trained = (name) => ({
  layers: load(name),
  transitions: original.transitions,
});
const temporalNet = temporal && trained("voicing"),
  aggregate = temporal && trained("aggregate");
function replay(row, id, partials, low) {
  const { events } = row;
  const extended = partials.map(
    (x, i) => x?.map((v, j) => v.concat(low[i][j])) ?? null,
  );
  const full = temporal
    ? extended.map((x) => x?.map((v) => v.slice(0, 28)) ?? null)
    : extended;
  const infer = {
    v1: () => propose(events, partials, original),
    filter: () => registerChoice(events, partials, original),
    v2: () => propose(events, full, model),
    clear: () => registerChoice(events, full, model, { strict: true }),
    open: () => registerChoice(events, full, model),
  };
  if (temporal) {
    delete infer.filter;
    delete infer.open;
    infer.aggregate = () => propose(events, full, aggregate);
    infer.temporal = () => propose(events, extended, temporalNet);
    infer.stable = () => temporalChoice(events, extended, temporalNet);
    infer.isolated = () => isolatedChoice(events, extended, temporalNet);
    infer.strict = () => temporalChoice(events, extended, temporalNet, true);
  }
  if (!temporal && output !== folder) {
    infer.motion1 = () => corroborated(events, infer.v1());
    infer.motion2 = () => corroborated(events, infer.v2());
  }
  return reviewReplay(row, id, infer);
}
const web = [];
for (const [i, row] of read("artifacts/fusion/features")
  .slice(0, 856)
  .entries()) {
  const dev =
    row.group.includes("development") || row.group.startsWith("train-");
  if (dev === (split === "dev"))
    web.push(replay(row, i, prior("partials-" + i), load("low-" + i)));
}
const synth = load(split);
const rendered = prior(split).map((r, i) => replay(r, i, r.partials, synth[i]));
const wind =
  split === "test"
    ? read(join(real, "engine")).map((r) =>
        replay(r, r.key, r.partials, load("low-" + r.key)),
      )
    : [];
const contrast = [];
if (temporal && split === "test") {
  const { instrument } = await import("./low-register.mjs");
  const extract = await instrument(true);
  for (const dir of [folder, join(real, "triads")]) {
    for (const row of read(join(dir, "engine"))) {
      const buffer = readFileSync(join(dir, row.key + ".f32"));
      const audio = new Float32Array(
        buffer.buffer,
        buffer.byteOffset,
        buffer.byteLength / 4,
      );
      const extra = extract(audio, row.events).map((x, i) => {
        if (!row.partials[i]) return null;
        assert.deepEqual(
          x.map((v) => v.slice(0, 24)),
          row.partials[i],
        );
        return x.map((v) => v.slice(24));
      });
      contrast.push(replay(row, row.key, row.partials, extra));
    }
  }
}
writeFileSync(
  join(output, "decisions-" + split + ".json"),
  JSON.stringify({ web, rendered, wind, ...(temporal ? { contrast } : {}) }),
  { flag: "wx" },
);
