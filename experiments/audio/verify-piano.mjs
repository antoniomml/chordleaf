// Confirm that the equal-size networks need only the previous temporal features.
// No new harmonic measurements, no selection based on instrument or reference.
import { chromium, webkit } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { browserBundle } from "./browser-bundle.mjs";
import { instrument } from "./low-register.mjs";
import { decode, propose, movements } from "./voicing.mjs";
const folder = process.argv[2];
const read = (dir, key) => JSON.parse(readFileSync(join(dir, key + ".json")));
const old = "artifacts/voicing",
  previous = "artifacts/temporal";
const expected = read(join(folder, "eval"), "decisions-test");
const transitions = movements(read(old, "splits").train);
const models = [read(previous, "voicing"), read(folder, "matched")].map(
  (layers) => ({ layers, transitions }),
);
const fast = process.argv.includes("--pooled");
if (fast) models[1].pooled = true;
for (const model of models) assert.equal(model.layers[0].w[0].length, 48);
const rows = read("artifacts/fusion", "features");
const extract = await instrument(true);
function verify(events, inputs, { records }) {
  const labels = models.map((model, i) => {
    const name = i ? "matched" : "temporal";
    const out = propose(events, inputs, model);
    if (model.pooled)
      assert.deepEqual(
        out,
        propose(events, inputs, { ...model, pooled: false }),
      );
    const sounding = out.filter((_, j) => events[j].label !== "N");
    assert.deepEqual(
      sounding.map((x) => (x ? [decode(x.label), x.kind] : null)),
      records.map(({ changes }) =>
        changes[name] ? [changes[name].chord, changes[name].kind] : null,
      ),
    );
    return out.map((v) => v?.label ?? null);
  });
  return { events, inputs, labels };
}
const web = expected.web.map((row) => {
  const extra = read(previous, "low-" + row.id);
  const inputs = read(old, "partials-" + row.id).map(
    (x, i) => x?.map((v, j) => v.concat(extra[i][j])) ?? null,
  );
  return verify(rows[row.id].events, inputs, row);
});
assert.equal(web.length, 724);
const test = join(folder, "test");
const piano = read(test, "engine").map(({ key, events, partials }, i) => {
  assert.equal(expected.piano[i].id, key);
  const b = readFileSync(join(test, key + ".f32"));
  const audio = new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
  const inputs = extract(audio, events).map((x, j) => (partials[j] ? x : null));
  assert.deepEqual(
    inputs.map((x) => x?.map((v) => v.slice(0, 24)) ?? null),
    partials,
  );
  return verify(events, inputs, expected.piano[i]);
});
assert.equal(piano.length, 64);
console.log("Node verified", web.length, piano.length);
if (process.argv.includes("--browser")) {
  const code = await browserBundle();
  const results = {};
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ offline: true });
      await page.addScriptTag({ content: code });
      for (const [bank, items] of Object.entries({ web, piano })) {
        const sums = [Array(8).fill(0), Array(8).fill(0)];
        let count = 0;
        for (let a = 0; a < items.length; a += 32) {
          const chunk = items.slice(a, a + 32);
          const batch = chunk.map(({ events, inputs }) => [events, inputs]);
          const { labels, times } = await page.evaluate(
            ({ models, batch }) => {
              const labels = [],
                times = [[], []];
              for (let k = -2; k < 8; k++) {
                for (const j of k % 2 ? [1, 0] : [0, 1]) {
                  const start = performance.now();
                  const outputs = batch.map(([e, x]) =>
                    window.voicing.propose(e, x, models[j]),
                  );
                  const dt = performance.now() - start;
                  if (k >= 0) times[j].push(dt);
                  if (k === -1)
                    labels[j] = outputs.map((row) =>
                      row.map((v) => v?.label ?? null),
                    );
                }
              }
              return { labels, times };
            },
            { models, batch },
          );
          for (let j = 0; j < 2; j++) {
            assert.deepEqual(
              labels[j],
              chunk.map((x) => x.labels[j]),
            );
            times[j].forEach((dt, i) => (sums[j][i] += dt));
          }
          count += labels[0].flat().length;
        }
        const ms = sums.map((v) => v.map((t) => t / items.length));
        const median = ms.map((v) => {
          const x = v.toSorted((a, b) => a - b);
          return (x[3] + x[4]) / 2;
        });
        results[engine.name() + "/" + bank] = { count, ms, median };
        console.log(engine.name(), bank, count, median);
      }
    } finally {
      await browser.close();
    }
  }
  writeFileSync(
    join(folder, fast ? "eval/pooled.json" : "eval/browser.json"),
    JSON.stringify(results),
    { flag: "wx" },
  );
}
