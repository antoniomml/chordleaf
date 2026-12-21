// Bundle the research module in memory. Pass spectral features, not audio,
// to isolated offline browser contexts and check agreement against Node.
import { chromium, webkit } from "@playwright/test";
import { browserBundle } from "./browser-bundle.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { propose, movements } from "./voicing.mjs";
const folder = process.argv[2];
const read = (file) => JSON.parse(readFileSync(file));
const load = (file) => read(join(folder, file + ".json"));
const model = {
  layers: load("voicing"),
  transitions: movements(load("splits").train),
};
const rows = read("artifacts/fusion/features.json");
const ids = rows
  .slice(0, 856)
  .flatMap(({ group }, i) =>
    group.includes("development") || group.startsWith("train-") ? [] : [i],
  );
assert.equal(ids.length, 724);
const code = await browserBundle();
const results = {};
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch({ headless: true });
  try {
    const page = await browser.newPage({ offline: true });
    await page.addScriptTag({ content: code });
    const ms = [0, 0, 0];
    let count = 0;
    for (let i = 0; i < ids.length; i += 20) {
      const batch = ids
        .slice(i, i + 20)
        .map((id) => [rows[id].events, load("partials-" + id)]);
      const expected = batch.map(([e, p]) =>
        propose(e, p, model).map((v) => v?.label ?? null),
      );
      const { times, labels } = await page.evaluate(
        ({ batch, model }) => {
          const times = [];
          let outputs;
          for (let run = 0; run < 4; run++) {
            const start = performance.now();
            outputs = batch.map(([e, p]) =>
              window.voicing.propose(e, p, model),
            );
            if (run) times.push(performance.now() - start);
          }
          return {
            times,
            labels: outputs.map((items) => items.map((v) => v?.label ?? null)),
          };
        },
        { batch, model },
      );
      assert.deepEqual(labels, expected);
      count += labels.flat().length;
      times.forEach((v, j) => (ms[j] += v));
    }
    results[engine.name()] = { count, means: ms.map((t) => t / ids.length) };
    console.log(engine.name(), results[engine.name()]);
  } finally {
    await browser.close();
  }
}
writeFileSync(join(folder, "browser.json"), JSON.stringify(results), {
  flag: "wx",
});
