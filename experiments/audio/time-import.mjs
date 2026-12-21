// Local-only Playwright measurement, including audio decoding and editor creation.
import { chromium, webkit, devices } from "@playwright/test";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const [folder, file, engine = "chromium", runs = "2"] = process.argv.slice(2);
const mobile = engine === "webkit";
const browser = await (mobile ? webkit : chromium).launch({ headless: true });
try {
  const contexts = [];
  for (const port of [5174, 5173]) {
    const context = await browser.newContext({
      ...(mobile
        ? devices["iPhone 14 Pro"]
        : { viewport: { width: 1280, height: 800 } }),
      locale: "es-ES",
    });
    const page = await context.newPage();
    const url = "http://127.0.0.1:" + port;
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (
        r.method() === "POST" ||
        (/^https?:/.test(r.url()) && new URL(r.url()).origin !== url)
      )
        errors.push("Unexpected network request");
    });
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "gpu", { value: undefined }),
    );
    await page.goto(url + "/es/");
    await page.locator("#empty-new").click();
    await page.locator("#audio").click();
    await page.locator("#audio-browser-model-dialog").waitFor();
    if (port === 5173) {
      await page.locator("#browser-only-chords").check();
      console.log(engine, await page.locator("#browser-total").innerText());
      await page.screenshot({ path: resolve(folder, engine + "-start.png") });
    } else await page.locator("#browser-model-chords").check();
    await page.locator("#browser-model-next").click();
    await page
      .locator("#audio-browser-model-dialog")
      .waitFor({ state: "hidden", timeout: 120000 });
    contexts.push({ page, errors, port });
  }
  for (let round = 0; round < Number(runs); round++) {
    for (const { page, errors, port } of round % 2
      ? [...contexts].reverse()
      : contexts) {
      if (round) {
        await page.locator(mobile ? "#mobile-tab-plus" : "#new").click();
        await page.locator("#audio").click();
      }
      await page.waitForFunction(
        () => !document.querySelector("#audio-file").disabled,
      );
      await page.locator("#audio-file").setInputFiles(resolve(file));
      assert.equal(await page.locator("#audio-lyrics").isChecked(), false);
      const start = performance.now();
      await page.locator("#audio-analyze").click();
      await page
        .locator("#new-dialog")
        .waitFor({ state: "hidden", timeout: 240000 });
      await page.locator("#audio-review-open").waitFor({ state: "visible" });
      const seconds = (performance.now() - start) / 1000;
      console.log(engine, port, round, seconds.toFixed(3));
      assert.deepEqual(errors, []);
      if (!round && port === 5173) {
        await page.locator("#audio-review-open").click();
        await page.locator("#review-more summary").click();
        assert.ok(
          await page
            .locator("#audio-review")
            .evaluate((el) => el.scrollWidth <= el.clientWidth),
        );
        await page.screenshot({
          path: resolve(folder, engine + "-review.png"),
        });
        await page.locator("#review-close").click();
      }
    }
  }
} finally {
  await browser.close();
}
