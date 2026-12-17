import { chromium, expect } from "@playwright/test";
import { jsPDF } from "jspdf";
import { waitForPwaActivation } from "./helpers/pwa-ready.mjs";

const base = process.env.CHORDLEAF_URL || "http://localhost:5173";
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ locale: "es-ES" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base + "/es/");
  await page.evaluate(waitForPwaActivation);
  await context.setOffline(true);
  await page.reload();
  const render = (columns) =>
    page.evaluate((columns) => {
      const canvas = document.createElement("canvas");
      canvas.width = 1200;
      canvas.height = 1700;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, 1200, 1700);
      ctx.font = "bold 44px Arial";
      if (columns) {
        ctx.fillStyle = "black";
        ctx.font = "bold 36px Arial";
        for (let i = 0; i < 10; i++) {
          ctx.fillText("Brilla la estrella", 100, 310 + i * 110);
          ctx.fillText("Llega la marea", 680, 310 + i * 110);
        }
        ctx.fillText("(C, D, G, Am)", 100, 1480);
      } else
        for (let i = 0; i < 4; i++) {
          const y = 340 + 200 * i;
          ctx.fillStyle = "#aa2222";
          ctx.fillText("Am", 100, y);
          ctx.fillText("Em", 500, y);
          ctx.fillStyle = "black";
          ctx.fillText("Canta la luna", 100, y + 60);
          ctx.fillText("sobre el mar", 500, y + 60);
        }
      return canvas.toDataURL();
    }, columns);
  const image = await render(false);
  function fixture(mixed = false, scanImage = image) {
    const pdf = new jsPDF();
    if (mixed) {
      pdf.text("Primera estrofa", 25, 90);
      pdf.addPage();
    }
    pdf.addImage(scanImage, "PNG", 0, 0, 210, 297);
    return Buffer.from(pdf.output("arraybuffer"));
  }
  async function start(buffer) {
    await page
      .locator("#new:visible, #mobile-tab-plus:visible")
      .first()
      .click();
    await page.click("#import");
    await page
      .locator("#file")
      .setInputFiles({ name: "scan.pdf", mimeType: "application/pdf", buffer });
    await expect(page.locator("#choose-file")).toContainText("OCR local");
  }
  const scan = fixture();
  await start(scan);
  await page.keyboard.press("Escape");
  await expect(page.locator("#new-dialog")).toBeHidden();
  for (const mixed of [false, true]) {
    if (mixed) await page.setViewportSize({ width: 390, height: 844 });
    await start(mixed ? fixture(true) : scan);
    await expect(page.locator("#new-dialog")).toBeHidden({ timeout: 45000 });
    const text = await page.inputValue("#source");
    expect(
      text
        .split("\n")
        .filter((line) => line === "[Am]Canta la luna [Em]sobre el mar"),
    ).toHaveLength(4);
    if (mixed) expect(text).toContain("Primera estrofa");
  }
  await start(fixture(false, await render(true)));
  await expect(page.locator("#new-dialog")).toBeHidden({ timeout: 45000 });
  const columns = await page.inputValue("#source");
  expect(columns.match(/Brilla la estrella/g)).toHaveLength(10);
  expect(columns.match(/Llega la marea/g)).toHaveLength(10);
  expect(columns.lastIndexOf("Brilla")).toBeLessThan(columns.indexOf("Llega"));
  expect(columns).toContain("([C], [D], [G], [Am])");
  const blank = new jsPDF();
  await start(Buffer.from(blank.output("arraybuffer")));
  await expect(page.locator("#import-error")).toContainText("escaneo", {
    timeout: 30000,
  });
  expect(errors).toEqual([]);
} finally {
  await browser.close();
}
