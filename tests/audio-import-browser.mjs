import { chromium, webkit, expect } from "@playwright/test";
import assert from "node:assert/strict";
const browser = await (process.env.REVIEW_WEBKIT ? webkit : chromium).launch({
  headless: true,
});
const url = process.env.CHORDLEAF_URL || "http://localhost:5173";
const images = process.env.REVIEW_IMAGES ?? "artifacts";
const fixture = {
  version: 1,
  duration: 6,
  engines: { chords: "lv-chordia/1.1.0-submission" },
  words: [
    { start: 1, end: 2, text: "Hola", line: 0 },
    { start: 2, end: 3, text: "mundo", line: 0 },
  ],
  chords: [
    { start: 0, end: 2, label: "Cmaj7" },
    { start: 2, end: 6, label: "G7/B", review: true },
  ],
};
try {
  const page = await browser.newPage({
    locale: "es-ES",
    hasTouch: true,
    serviceWorkers: "block",
    viewport: { width: 1280, height: 1000 },
  });
  await page.addInitScript(() => {
    const makeFilter = AudioContext.prototype.createBiquadFilter;
    AudioContext.prototype.createBiquadFilter = function () {
      window.reviewFilter = makeFilter.call(this);
      return window.reviewFilter;
    };
    const OriginalAudio = window.Audio;
    window.Audio = function () {
      window.reviewAudio = new OriginalAudio();
      return window.reviewAudio;
    };
    const OriginalWorker = window.Worker;
    window.holdFit = false;
    window.Worker = class extends OriginalWorker {
      constructor(url, options) {
        super(url, options);
        if (/fit-worker/.test(String(url)))
          this.addEventListener("message", (event) => {
            if (!window.holdFit) return;
            event.stopImmediatePropagation();
            window.fitWaiting = true;
            window.releaseFit = () => {
              window.holdFit = false;
              this.dispatchEvent(
                new MessageEvent("message", { data: event.data }),
              );
            };
          });
      }
    };
    window.chordleafDesktop = {
      system: async () => ({ platform: "darwin", arch: "arm64", memoryGB: 16 }),
      models: async () => ({ stage: "idle", active: false }),
      cancelAnalysis: async () => true,
    };
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let available = false,
    mode = "ok",
    qwen = false;
  await page.route(/\/api\/audio-import(?:\?|$)/, async (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: { available, qwen, lyrics: !qwen } });
    assert.equal(
      new URL(route.request().url()).searchParams.get("engine"),
      "neural",
    );
    assert.equal(
      new URL(route.request().url()).searchParams.get("lyricsEngine"),
      qwen ? "qwen" : "whisper",
    );
    if (mode === "slow") {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    if (mode === "error")
      return route.fulfill({ status: 422, json: { error: "analysis" } });
    return route
      .fulfill({
        json:
          mode === "empty"
            ? {
                ...fixture,
                words: [],
                chords: [{ start: 0, end: 6, label: "N" }],
              }
            : mode === "partial"
              ? {
                  ...fixture,
                  words: [],
                  chords: [
                    fixture.chords[0],
                    { ...fixture.chords[1], end: 2.6 },
                    { start: 2.6, end: 4, label: "C" },
                    { start: 4, end: 6, label: "G7/B" },
                  ],
                  warnings: ["lyrics-failed"],
                }
              : qwen
                ? { ...fixture, warnings: ["alignment-approximate"] }
                : fixture,
      })
      .catch(() => {});
  });

  await page.goto(url);
  await page.locator("#empty-new").click();
  await page.locator("#audio").click();
  await page.waitForFunction(() =>
    document
      .querySelector("#audio-status")
      .textContent.includes("no está activado"),
  );
  assert.equal(await page.locator("#audio-analyze").isDisabled(), true);
  await page.locator("#import-back").click();
  available = true;
  await page.locator("#audio").click();
  await page.waitForFunction(
    () => !document.querySelector("#audio-file").disabled,
  );
  // Valid PCM silence: UI lifecycle tests do not call a model.
  const buffer = Buffer.alloc(44 + 16000 * 2 * 6);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(buffer.length - 8, 4);
  buffer.write("WAVEfmt ", 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(16000, 24);
  buffer.writeUInt32LE(32000, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(buffer.length - 44, 40);
  const upload = () =>
    page
      .locator("#audio-file")
      .setInputFiles({ name: "Mi prueba.wav", mimeType: "audio/wav", buffer });
  await upload();
  await expect(page.locator("#audio-guitar")).not.toBeChecked();
  mode = "error";
  await page.locator("#audio-analyze").click();
  await page.locator("#import-error").waitFor({ state: "visible" });
  assert.equal(await page.locator("#audio-result").count(), 0);
  assert.equal(await page.locator(".tab").count(), 0);
  mode = "slow";
  await page.locator("#audio-analyze").click();
  await page.locator("#audio-cancel").click();
  await page.waitForTimeout(650);
  assert.equal(await page.locator("#audio-result").count(), 0);
  assert.equal(await page.locator(".tab").count(), 0);
  assert.match(await page.locator("#audio-status").textContent(), /cancelado/);
  mode = "ok";
  await page.evaluate(() => {
    window.holdFit = true;
  });
  await page.locator("#audio-analyze").click();
  await page.waitForFunction(() => window.fitWaiting);
  assert.match(
    await page.locator("#audio-progress-stage").textContent(),
    /Abriendo/,
  );
  await page.locator("#audio-cancel").click();
  await page.evaluate(() => window.releaseFit());
  await page.waitForTimeout(50);
  assert.equal(await page.locator(".tab").count(), 0);
  assert.match(await page.locator("#audio-status").textContent(), /cancelado/);
  mode = "empty";
  await page.locator("#audio-analyze").click();
  await page.waitForFunction(() =>
    document
      .querySelector("#import-error")
      .textContent.includes("No se han detectado"),
  );
  assert.equal(await page.locator(".tab").count(), 0);
  mode = "partial";
  await page.locator("#audio-analyze").click();
  await page.locator("#new-dialog").waitFor({ state: "hidden" });
  assert.equal(await page.locator(".tab").count(), 1);
  assert.match(await page.locator("#source").inputValue(), /Cmaj7.*G7\/B/);
  assert.match(
    await page.locator("#toast").textContent(),
    /añadirla en el editor/,
  );
  assert.equal(await page.locator("#source").isVisible(), true);
  await expect(page.locator("#pages .audio-uncertain")).toHaveCount(1);
  await expect(page.locator("#issue-count")).toContainText("Revisar acordes");
  // dialog.close hides the dialog immediately but queues its close event,
  // which resets playback. Assert completion of that cleanup, not its timing.
  await expect
    .poll(() => page.locator("#audio-player").getAttribute("src"))
    .toBeNull();

  const review = page.locator("#audio-review");
  const source = page.locator("#source");
  await page.locator("#audio-review-open").click();
  await expect(review).toBeVisible();
  await expect(page.locator("#review-label")).toHaveText("G7/B");
  await expect(page.locator("#review-time")).toHaveText("0:02.00 – 0:02.60");
  await review.screenshot({ path: images + "/review-desktop.png" });
  await page.locator("#review-play").click();
  await page.waitForFunction(
    () => window.reviewAudio.currentTime >= 2 && !window.reviewAudio.paused,
  );
  await page.waitForFunction(() => window.reviewAudio.paused);
  assert.ok(
    await page.evaluate(
      () => Math.abs(window.reviewAudio.currentTime - 2.6) < 0.2,
    ),
  );
  await page.evaluate(() => {
    window.originalReviewAudio = window.reviewAudio;
  });
  assert.equal(await page.evaluate(() => !!window.reviewFilter), false);
  await page.locator("#review-bass").check();
  await page.locator("#review-play").click();
  await page.waitForFunction(
    () =>
      window.reviewFilter?.context.state === "running" &&
      !window.reviewAudio.paused &&
      window.reviewAudio.currentTime >= 2,
  );
  const response = await page.evaluate(() => {
    const gain = new Float32Array(2);
    window.reviewFilter.getFrequencyResponse(
      new Float32Array([82, 880]),
      gain,
      new Float32Array(2),
    );
    return [...gain];
  });
  assert.ok(response[0] > 0.8 && response[1] < 0.1, String(response));
  await page.waitForFunction(() => window.reviewAudio.paused);
  await expect(page.locator("#review-play-error")).toBeEmpty();
  await page.locator("#review-bass").uncheck();
  // Track the original player again when leaving the filtered path.
  await page.evaluate(() => {
    window.reviewAudio = window.originalReviewAudio;
  });
  await page.locator("#review-loop").check();
  await page.locator("#review-play").click();
  await page.waitForTimeout(900);
  assert.ok(
    await page.evaluate(
      () => !window.reviewAudio.paused && window.reviewAudio.currentTime < 2.8,
    ),
  );
  await page.locator("#review-next").click();
  await expect(page.locator("#review-label")).toHaveText("C");
  assert.ok(await page.evaluate(() => window.reviewAudio.paused));
  await page.locator("#review-pending").click();
  for (const [width, height] of [
    [320, 568],
    [844, 390],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.locator("#review-more summary").tap();
    const same = page
      .locator("#review-same")
      .getByRole("button", { name: "G9/B", exact: true });
    await expect(same).toBeVisible();
    assert.ok(
      await review.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    for (const control of [
      same,
      page.locator("#review-bass").locator(".."),
      page.locator("#review-more summary"),
    ]) {
      const box = await control.boundingBox();
      assert.ok(box.width >= 44 && box.height >= 44);
    }
    await page.locator("#review-all").check();
    await same.tap();
    await expect(page.locator("#review-all")).not.toBeChecked();
    await expect(page.locator("#review-input")).toHaveValue("G9/B");
    await expect(source).toHaveValue("[Cmaj7] [G7/B] [C] [G7/B]");
    if (width === 390)
      await review.screenshot({ path: images + "/review-ninth.png" });
    await page.locator("#review-apply").tap();
    await expect(source).toHaveValue("[Cmaj7] [G9/B] [C] [G7/B]");
    await page.locator("#review-undo").tap();
    await expect(source).toHaveValue("[Cmaj7] [G7/B] [C] [G7/B]");
  }
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.locator("#review-more summary").click();
  await page
    .locator("#review-variants")
    .getByRole("button", { name: "G7/F", exact: true })
    .click();
  await expect(page.locator("#review-input")).toHaveValue("G7/F");
  await expect(source).toHaveValue("[Cmaj7] [G7/B] [C] [G7/B]");
  await page.locator("#review-apply").click();
  await expect(source).toHaveValue("[Cmaj7] [G7/F] [C] [G7/B]");
  await page.locator("#review-undo").click();
  await expect(source).toHaveValue("[Cmaj7] [G7/B] [C] [G7/B]");
  await page.locator("#review-input").fill("invalid");
  await page.locator("#review-apply").click();
  await expect(page.locator("#review-error")).toBeVisible();
  await page
    .locator("#review-options")
    .getByRole("button", { name: "G", exact: true })
    .click();
  await expect(page.locator("#review-all")).not.toBeChecked();
  await page.locator("#review-all").check();
  await page.locator("#review-apply").click();
  await expect(source).toHaveValue("[Cmaj7] [G] [C] [G]");
  await expect(page.locator("#pages .audio-uncertain")).toHaveCount(0);
  await page.locator("#review-undo").click();
  await expect(source).toHaveValue("[Cmaj7] [G7/B] [C] [G7/B]");
  await expect(page.locator("#pages .audio-uncertain")).toHaveCount(1);
  await page.locator("#review-input").fill("Am9");
  await page.locator("#review-apply").click();
  await expect(source).toHaveValue("[Cmaj7] [Am9] [C] [G7/B]");
  await page.locator("#review-close").click();
  await page.waitForFunction(() => !window.reviewAudio.hasAttribute("src"));
  await page.waitForFunction(
    () => window.reviewFilter.context.state === "closed",
  );
  await page.locator('#pages [data-recording="3"]').click();
  await expect(page.locator("#review-time")).toHaveText("0:04.00 – 0:06.00");
  await expect(page.locator("#review-bass")).not.toBeChecked();
  await page.evaluate(() => {
    window.originalReviewAudio = window.reviewAudio;
    const make = AudioContext.prototype.createMediaElementSource;
    AudioContext.prototype.createMediaElementSource = function () {
      AudioContext.prototype.createMediaElementSource = make;
      throw new Error("Unavailable");
    };
  });
  await page.locator("#review-bass").check();
  await page.locator("#review-play").click();
  await expect(page.locator("#review-bass")).toBeDisabled();
  await expect(page.locator("#review-play-error")).toContainText(
    "Filtro no disponible",
  );
  await page.locator("#review-play").click();
  await page.waitForFunction(() => !window.originalReviewAudio.paused);
  await page.keyboard.press("Escape");
  mode = "ok";
  qwen = true;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#mobile-tab-plus").click();
  await page.locator("#audio").click();
  await page.waitForFunction(
    () => document.querySelector("#audio-model-name").dataset.model === "qwen",
  );
  assert.equal(await page.locator("#audio-lyrics").isDisabled(), false);
  await upload();
  await page.locator("#audio-analyze").click();
  await page.locator("#new-dialog").waitFor({ state: "hidden" });
  assert.equal(await page.locator(".tab").count(), 2);
  assert.equal(await page.locator("#source").isVisible(), true);
  assert.equal(
    await page.locator("#source").inputValue(),
    "[Intro] [Cmaj7]\nHola [G7/B]mundo",
  );
  assert.match(await page.locator("#toast").textContent(), /aproximados/);
  assert.equal(await page.locator("#audio-create").count(), 0);
  await expect
    .poll(() => page.locator("#audio-player").getAttribute("src"))
    .toBeNull();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await expect(page.locator("#pages .audio-uncertain")).toHaveCount(1);
  await page.locator('.rail [data-mobile-view="preview"]').click();
  await page.locator("#issue-count").click();
  await expect(review).toBeVisible();
  await review.screenshot({ path: images + "/review-mobile.png" });
  assert.ok(await review.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await page.locator("#review-align").click();
  await expect(page.locator("#sheet-alignment-selection")).toHaveText("G7/B");
  await page.locator("#sheet-alignment-done").click();
  await page.locator('.rail [data-mobile-view="edit"]').click();
  await page.locator("#source").fill("[C]Letra corregida [G]a mano");
  await page.waitForFunction(() =>
    JSON.parse(localStorage.getItem("chordleaf-v1")).songs.some((song) =>
      song.text.includes("Letra corregida"),
    ),
  );
  await expect(page.locator("#pages .audio-uncertain")).toHaveCount(0);
  await page.screenshot({ path: images + "/audio-import-mobile.png" });
  await page.locator("#mobile-tab-plus").click();
  await page.locator("#audio").click();
  await page.waitForFunction(
    () => !document.querySelector("#audio-file").disabled,
  );
  await page.locator("#audio-guitar").check();
  await upload();
  await page.locator("#audio-analyze").click();
  await page.locator("#new-dialog").waitFor({ state: "hidden" });
  await expect(page.locator("#source")).toHaveValue(
    "[Intro] [C]\nHola [G]mundo",
  );
  await expect(page.locator("#pages .audio-uncertain")).toHaveCount(1);
  await page.locator("#audio-review-open").click();
  await expect(page.locator("#review-label")).toHaveText("G");
  await page.locator("#review-more summary").click();
  await page
    .locator("#review-variants")
    .getByRole("button", { name: "Gsus2", exact: true })
    .click();
  await page.locator("#review-apply").click();
  await expect(source).toHaveValue("[Intro] [C]\nHola [Gsus2]mundo");
  await page.locator("#review-undo").click();
  await expect(source).toHaveValue("[Intro] [C]\nHola [G]mundo");
  await page
    .locator("#review-options")
    .getByRole("button", { name: "G7/B", exact: true })
    .click();
  await page.locator("#review-apply").click();
  await expect(source).toHaveValue("[Intro] [C]\nHola [G7/B]mundo");
  await page.locator("#review-undo").click();
  await page.locator("#review-apply").click();
  await page.locator("#review-pending").click();
  await expect(review).not.toBeVisible();
  await expect(page.locator("#pages .audio-uncertain")).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.screenshot({ path: images + "/audio-import-desktop.png" });
  assert.equal(errors.length, 0, errors.join("\n"));
  console.log(
    "Audio UI: unavailable, errors, cancellation, empty results, direct editor import, partial lyrics and mobile editing passed.",
  );
} finally {
  await browser.close();
}
