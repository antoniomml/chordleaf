import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { movements, propose } from "./voicing.mjs";
import { temporalChoice } from "./temporal-choice.mjs";
import { select, profile, route } from "./piano-choice.mjs";
import { reviewReplay } from "./review-replay.mjs";
import { instrument } from "./low-register.mjs";

const [folder, split, output = folder] = process.argv.slice(2);
assert.ok(["dev", "test", "pairs"].includes(split));
const read = (dir, key) => JSON.parse(readFileSync(join(dir, key + ".json")));
const old = "artifacts/voicing",
  real = "artifacts/real-chords",
  previous = "artifacts/temporal";
const transitions = movements(read(old, "splits").train);
const net = (dir, key) => ({ layers: read(dir, key), transitions });
const models = {
  temporal: net(previous, "voicing"),
  harmonic: net(folder, "harmonic"),
  matched: net(folder, "matched"),
  specialist: net(folder, "specialist"),
};
const extract = await instrument("piano");
function replay(row, id, partials, extra) {
  const { events } = row;
  const full = partials.map(
    (x, i) => x?.map((v, j) => v.concat(extra[i][j])) ?? null,
  );
  const time = full.map((x) => x?.map((v) => v.slice(0, 36)) ?? null);
  const infer = {
    temporal: () => propose(events, time, models.temporal),
    stable: () => temporalChoice(events, time, models.temporal),
    matched: () => propose(events, time, models.matched),
    harmonic: () => propose(events, full, models.harmonic),
    specialist: () => propose(events, full, models.specialist),
    select: () => select(events, full, models),
    route: () => route(events, full, models),
    guard: () => select(events, full, models, true),
  };
  return { ...reviewReplay(row, id, infer), profile: profile(events, full) };
}
function listen(dir) {
  return read(dir, "engine").map((row) => {
    const b = readFileSync(join(dir, row.key + ".f32"));
    const signal = new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
    const extra = extract(signal, row.events).map((x, i) => {
      if (!row.partials[i]) return null;
      assert.deepEqual(
        x.map((v) => v.slice(0, 24)),
        row.partials[i],
      );
      return x.map((v) => v.slice(24));
    });
    return replay(row, row.key, row.partials, extra);
  });
}
if (split === "pairs") {
  const dir = join(folder, "pairs");
  writeFileSync(join(dir, "decisions.json"), JSON.stringify(listen(dir)), {
    flag: "wx",
  });
  process.exit(0);
}
const web = [];
for (const [i, row] of read("artifacts/fusion", "features")
  .slice(0, 856)
  .entries()) {
  const dev =
    row.group.includes("development") || row.group.startsWith("train-");
  if (dev === (split === "dev"))
    web.push(
      replay(row, i, read(old, "partials-" + i), read(folder, "low-" + i)),
    );
}
const synth = read(folder, split);
const rendered = read(old, split).map((r, i) =>
  replay(r, i, r.partials, synth[i]),
);
const wind =
  split === "test"
    ? read(real, "engine").map((r) =>
        replay(r, r.key, r.partials, read(folder, "low-" + r.key)),
      )
    : [];
const piano = listen(join(folder, split));
const contrast =
  split === "test"
    ? [...listen(previous), ...listen(join(real, "triads"))]
    : [];
writeFileSync(
  join(output, "decisions-" + split + ".json"),
  JSON.stringify({ web, rendered, wind, piano, contrast }),
  { flag: "wx" },
);
