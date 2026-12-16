// Original fixtures only. This suite is auto-discovered by pnpm test:e2e.
import { chromium, expect } from "@playwright/test";
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Tab,
  Table,
  TableRow,
  TableCell,
} from "docx";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { parseSong } from "../src/music.js";

const browser = await chromium.launch();
const base = process.env.CHORDLEAF_URL || "http://localhost:5173";
const compact = (s) => s.replace(/\s/g, "").normalize("NFC");
const sequence = (text) =>
  parseSong(text).flatMap((l) => l.marks?.map((m) => m.chord) ?? []);
const lyrics = (text) =>
  compact(
    parseSong(text)
      .map((l) => l.lyric ?? "")
      .join(""),
  );
const word = await Packer.toBuffer(
  new Document({
    sections: [
      {
        children: [
          new Paragraph("Costa"),
          new Paragraph({
            children: [
              new TextRun("Am     G"),
              new TextRun({ break: 1, text: "Mañana soplará" }),
              new TextRun({ break: 1, text: "F      C" }),
              new TextRun({ break: 1, text: "el viento del sur" }),
            ],
          }),
          new Table({
            rows: ["Primera fila", "Última fila"].map(
              (text) =>
                new TableRow({
                  children: [
                    new TableCell({ children: [new Paragraph(text)] }),
                  ],
                }),
            ),
          }),
        ],
      },
    ],
  }),
);
const demo = `{title: Paseo}
{artist: Ejemplo}
{capo: 3}
[Intro] [G] [D] – [Am] [C]

[G]Aquí está el [D]mar
[Am]Aquí está el [C]sol
[G]Aquí está el [D]mar
[Am]Aquí está el [C]sol`;
async function spacedWord(font, tab = false) {
  const paragraph = (text, bold = false) =>
    new Paragraph({ children: [new TextRun({ text, font, bold })] });
  return Packer.toBuffer(
    new Document({
      sections: [
        {
          children: [
            paragraph("Prueba"),
            tab
              ? new Paragraph({
                  children: [
                    new TextRun({
                      font,
                      bold: true,
                      children: ["C", new Tab(), "G"],
                    }),
                  ],
                })
              : paragraph("C     G", true),
            paragraph("Montaña azul"),
          ],
        },
      ],
    }),
  );
}
const cases = [
  ["tab.docx", await spacedWord("Arial", true), ["C", "G"], "Montaña azul"],
  ["mono.docx", await spacedWord("Roboto Mono"), ["C", "G"], "Montaña azul"],
  ["arial.docx", await spacedWord("Arial"), ["C", "G"], "Montaña azul"],
  [
    "solfeo.cho",
    Buffer.from(
      "{title: Paseo}\nEstrofa (Sol, Mim, Do, Re)\nSOL   LAm7\nCamino lento",
    ),
    ["G", "Em", "C", "D", "G", "Am7"],
    "Camino lento",
  ],
  ["costa.docx", word, ["Am", "G", "F", "C"], "Última fila"],
  [
    "paseo.cho",
    Buffer.from(demo),
    ["G", "D", "Am", "C", "G", "D", "Am", "C", "G", "D", "Am", "C"],
    "Aquí está el sol",
  ],
  [
    "texto.txt",
    Buffer.from(
      "{title: Prueba}\n[C]Día\u2005y\u205fnoche\n{column}\n[G]Viento\tde otoño\n{new_page}\n[Am]Última página",
    ),
    ["C", "G", "Am"],
    "Última página",
  ],
];
try {
  for (const [width, height, locale] of [
    [1366, 850, "es"],
    [390, 844, "en"],
  ]) {
    const p = await browser.newPage({
      viewport: { width, height },
      locale,
      isMobile: width < 600,
      hasTouch: width < 600,
      serviceWorkers: "block",
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    for (const [name, buffer, expected, phrase] of cases) {
      await p.goto(new URL("/" + locale + "/", base).href);
      async function open(name, buffer) {
        await p
          .locator("#new:visible, #mobile-tab-plus:visible, #empty-new:visible")
          .first()
          .click();
        await p.click("#import");
        await p.locator("#file").setInputFiles({
          name,
          buffer,
          mimeType: "application/octet-stream",
        });
        await expect(p.locator("#new-dialog")).toBeHidden({ timeout: 20000 });
        return p.locator("#source").inputValue();
      }
      const original = await open(name, buffer);
      assert.deepEqual(sequence(original), expected);
      assert.ok(lyrics(original).includes(compact(phrase)));
      if (name === "solfeo.cho") {
        await p.click("#pencil");
        const choose = async (locator) =>
          width < 600 ? locator.tap() : locator.click();
        await choose(p.locator(".alignable-chord").first());
        await choose(p.locator('.verse-letters [data-at="2"]'));
        assert.match(await p.locator("#source").inputValue(), /Ca\[G\]mino/);
        await choose(p.locator("#sheet-alignment-done"));
      }
      const count = await p.locator(".page").count();
      if (name.endsWith(".txt")) assert.ok(count >= 2);
      await p.click("#export");
      const [download] = await Promise.all([
        p.waitForEvent("download"),
        p.click('[data-export="pdf"]'),
      ]);
      const bytes = await readFile(await download.path());
      const task = getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
      try {
        const pdf = await task.promise;
        assert.equal(pdf.numPages, count);
        let text = "";
        for (let n = 1; n <= count; n++) {
          const sheet = await pdf.getPage(n);
          const { width: w, height: h } = sheet.getViewport({ scale: 1 });
          assert.ok(Math.abs(w - 595.28) < 1 && Math.abs(h - 841.89) < 1);
          const items = (await sheet.getTextContent()).items;
          text += items.map((i) => i.str).join("");
        }
        assert.ok(compact(text).includes(compact(phrase)));
        if (name.endsWith(".txt"))
          assert.match(compact(text), /Díaynoche.*Vientodeotoño/);
      } finally {
        await task.destroy();
      }
      const restored = await open("reopened.pdf", bytes);
      assert.deepEqual(sequence(restored), expected);
      assert.equal(lyrics(restored), lyrics(original));
      if (name === "tab.docx") {
        const at = (text) => parseSong(text)[0].marks[1].at;
        assert.ok(at(original) >= 4 && at(original) <= 6);
        assert.equal(at(restored), at(original));
      }
      if (name === "mono.docx" || name === "arial.docx") {
        const at = (text) => parseSong(text)[0].marks[1].at;
        assert.equal(at(original), at(restored));
        if (name === "mono.docx") assert.equal(at(original), 6);
        else assert.ok(at(original) >= 3 && at(original) < 6);
      }
      if (name === "solfeo.cho") {
        assert.match(original, /C\[G\]amino \[Am7\]lento/);
        assert.match(restored, /Ca\[G\]mino \[Am7\]lento/);
        assert.equal(
          await p.locator(".sheet-chord").last().textContent(),
          "Lam7",
        );
      }
      if (name === "paseo.cho") {
        assert.equal(await p.locator("#title").inputValue(), "Paseo");
        assert.equal(await p.locator("#artist").inputValue(), "Ejemplo");
        assert.equal(await p.locator("#capo").inputValue(), "3");
      }
      console.log(name, width, "round trip passed");
    }
    assert.deepEqual(errors, []);
    await p.context().close();
  }
} finally {
  await browser.close();
}
