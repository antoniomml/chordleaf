import { chromium } from "@playwright/test";
import axe from "axe-core";
import assert from "node:assert/strict";

const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({
    bypassCSP: true,
    locale: "es-ES",
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await page.goto(process.env.CHORDLEAF_URL || "http://localhost:5173/es/");
  await page.locator("#empty-new").waitFor();
  await page.addScriptTag({ content: axe.source });
  async function check(state) {
    // A half-faded toast has no meaningful contrast; measure settled states.
    await page.waitForFunction(() =>
      document
        .getAnimations()
        .every((animation) => animation.playState !== "running"),
    );
    const violations = await page.evaluate(() => axe.run());
    assert.deepEqual(
      violations.violations.map(({ id, nodes }) => ({
        id,
        targets: nodes.map(({ target }) => target),
      })),
      [],
      `${state} has accessibility violations`,
    );
  }

  await check("empty workspace");
  assert.equal(
    await page
      .getByRole("heading", {
        level: 1,
        name: "Editor de acordes. Tu versión, lista para imprimir.",
      })
      .count(),
    1,
  );
  await page.locator("#example-song").click();
  await page.locator(".page").waitFor();
  await check("example song");
  await page.locator("#export").click();
  await check("desktop export menu");
  await page.keyboard.press("Escape");
  await page.locator(".tab-close").first().click();
  await page.locator("#recent-list li").first().waitFor();
  await check("empty workspace with recent songs");
  await page.locator("#recent-list .recent-remove").first().click();
  await check("saved-song deletion confirmation");
  await page.locator("#delete-recent-cancel").click();
  await page.locator("#empty-new").click();
  await check("new-song dialog");
  await page.locator("#blank").click();
  await page
    .locator(
      '.rail [data-desktop-view="document"]:visible, .rail [data-mobile-view="document"]:visible',
    )
    .click();
  assert.equal(
    await page.locator(".sheet-header h1").getAttribute("aria-label"),
    "Canción sin título",
  );
  assert.equal(
    await page.locator('[data-columns="1"]').getAttribute("aria-pressed"),
    "true",
  );
  await check("untitled editor");
  await page.locator('[data-columns="2"]').click();
  assert.equal(
    await page.locator('[data-columns="2"]').getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(
    await page.locator('[data-columns="1"]').getAttribute("aria-pressed"),
    "false",
  );
  await page.locator('.rail [data-desktop-view="edit"]').click();
  await page.locator("#source").fill("[G]Una línea [C]con acordes");
  await page.locator('[data-section="chords"]').click();
  await check("chord workspace");
  await page.setViewportSize({ width: 390, height: 844 });
  for (const view of ["document", "edit", "music", "preview"]) {
    await page.locator(`.rail [data-mobile-view="${view}"]`).click();
    await check(`mobile ${view}`);
  }
  await page.locator('.rail [data-mobile-view="music"]').click();
  await page.locator('[data-music-section="key"]').click();
  await check("mobile key");
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [844, 390],
    [720, 450],
  ]) {
    await page.setViewportSize({ width, height });
    await page.locator("#export").click();
    await check(`export menu ${width}×${height}`);
    await page.keyboard.press("Escape");
  }
  console.log("Automated accessibility checks passed");
} finally {
  await browser.close();
}
