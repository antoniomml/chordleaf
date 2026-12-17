// Run only against our loopback build. No credentials, uploads or saved songs.
import { chromium } from "@playwright/test";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import {
  readFile,
  readdir,
  mkdir,
  writeFile,
  rename,
  stat,
} from "node:fs/promises";
import { join, basename, extname } from "node:path";
import { createHash } from "node:crypto";
import { parseSong } from "../src/music.js";
import { MAX_FILE_BYTES } from "../src/song-state.js";
import { PAGE } from "../src/layout.js";

const hash = (data) => createHash("sha256").update(data).digest("hex");
const compact = (s) => s.normalize("NFC").replace(/\s/g, "");
const folder = "artifacts/document-check";
const args = process.argv.slice(2);
const record = args.includes("--record");
const dirs = args.filter((a) => a !== "--record");
const local = async (name) =>
  readFile(join(folder, name + ".json"), "utf8")
    .then(JSON.parse)
    .catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
const config = dirs.length ? null : await local("folders");
if (config) dirs.push(...config.directories);
const baseline = record ? null : await local("baseline");
if (!dirs.length)
  throw Error(
    "Provide one or more local folders of PDF, DOCX, TXT or ChordPro files.",
  );
const files = [];
for (const dir of dirs) {
  for (const entry of await readdir(dir, { withFileTypes: true }))
    if (
      entry.isFile() &&
      !entry.name.startsWith(".") &&
      /\.(pdf|docx|txt|cho|chordpro)$/i.test(entry.name)
    )
      files.push(join(dir, entry.name));
}
files.sort();
if (!files.length)
  throw Error("No supported documents in the supplied folders.");
await mkdir(folder, { recursive: true, mode: 0o700 });
Object.assign(process.env, {
  PORT: "0",
  HOST: "127.0.0.1",
  CHORDLEAF_LOCAL_AUDIO: "0",
  CHORDLEAF_WEB_IMPORT_ENABLED: "false",
});
delete process.env.CHORDLEAF_DIST;
const { ready, server } = await import("../server/start.js");
const origin = "http://127.0.0.1:" + (await ready).port;
const browser = await chromium
  .launch({
    channel: process.env.CHORDLEAF_BROWSER_CHANNEL ?? config?.channel,
  })
  .catch((error) => {
    server.close();
    throw error;
  });
const results = [];
const anchors = new Map();
// Compare editions only when both the full compact text and the ordered
// chord names match. Positions stay in memory, only totals go to disk.
function compareEditions() {
  const key = (r) => r.lyricHash + ":" + r.chordHash;
  const pdfs = new Map();
  for (const r of results) {
    if (r.format !== ".pdf" || !anchors.has(r)) continue;
    pdfs.set(key(r), pdfs.has(key(r)) ? null : anchors.get(r));
  }
  for (const r of results) {
    if (r.format !== ".docx" || !anchors.has(r)) continue;
    const reference = pdfs.get(key(r));
    if (!reference) continue;
    const delta = anchors.get(r).map((at, i) => Math.abs(at - reference[i]));
    r.edition = {
      exact: delta.filter((n) => n === 0).length,
      near: delta.filter((n) => n <= 1).length,
      total: delta.length,
    };
  }
}

// A rough first-import signal, independent of the editor's chord parser.
// Compare counts, not reading order. Two-column PDFs interleave text runs.
async function coverage(data, format, preview) {
  let raw = "";
  if (format === ".pdf") {
    const task = getDocument({
      data: new Uint8Array(data),
      verbosity: 0,
      isEvalSupported: false,
    });
    try {
      const pdf = await task.promise;
      for (let n = 1; n <= pdf.numPages; n++) {
        const p = await pdf.getPage(n);
        raw += (await p.getTextContent()).items.map((t) => t.str).join("");
        p.cleanup();
      }
    } finally {
      await task.destroy();
    }
  } else if (format === ".docx") {
    const { default: mammoth } = await import("mammoth");
    raw = (await mammoth.extractRawText({ buffer: data })).value;
  } else return null;
  const letters = (value) =>
    value
      .normalize("NFC")
      .toLowerCase()
      .match(/[\p{L}\p{N}]/gu) ?? [];
  const available = new Map();
  for (const c of letters(preview.join("").replaceAll("chordleaf.com", "")))
    available.set(c, (available.get(c) ?? 0) + 1);
  const input = letters(raw);
  if (!input.length) return null;
  let found = 0;
  for (const c of input) {
    if (available.get(c) > 0) {
      found++;
      available.set(c, available.get(c) - 1);
    }
  }
  return Math.round((1000 * found) / input.length) / 10;
}

async function inspect(data, preview, r) {
  const task = getDocument({
    data: new Uint8Array(data),
    verbosity: 0,
    isEvalSupported: false,
  });
  try {
    const pdf = await task.promise;
    r.pages = pdf.numPages;
    const geometry = [];
    if (r.pages !== preview.length) r.errors.push("page-count");
    for (let i = 1; i <= r.pages; i++) {
      const p = await pdf.getPage(i);
      const { width, height } = p.getViewport({ scale: 1 });
      if (
        Math.abs(width - PAGE.width) > 1 ||
        Math.abs(height - PAGE.height) > 1
      )
        r.errors.push("not-A4");
      const items = (await p.getTextContent()).items.filter((t) =>
        t.str?.trim(),
      );
      if (!items.some((t) => t.str !== "chordleaf.com"))
        r.errors.push("empty-page");
      if (
        items.some(
          (t) =>
            t.transform[4] < -1 ||
            t.transform[4] + t.width > width + 1 ||
            t.transform[5] < 0 ||
            t.transform[5] + t.height > height + 1,
        )
      )
        r.errors.push("outside-page");
      geometry.push(
        items.map((t) =>
          [...t.transform, t.width].map((v) => Math.round(v * 10)),
        ),
      );
      const actual = compact(items.map((t) => t.str).join(""));
      const expected = compact(preview[i - 1] ?? "");
      if (actual !== expected) r.errors.push("preview-text");
      p.cleanup();
    }
    r.geometryHash = hash(JSON.stringify(geometry));
  } finally {
    await task.destroy();
  }
}
function music(text) {
  const lines = parseSong(text).filter((l) => !l.break);
  // Chord offsets in the continuous visible text survive padding and wraps.
  let offset = 0;
  const anchors = [];
  for (const line of lines) {
    for (const m of line.marks)
      anchors.push(offset + compact(line.lyric.slice(0, m.at)).length);
    offset += compact(line.lyric).length;
  }
  return {
    anchors,
    chords: lines.flatMap((l) => l.marks.map((m) => m.chord)),
    lyrics: compact(lines.map((l) => l.lyric).join("")),
  };
}
// Exercise the real controls on the reopened copy, after all PDF comparisons.
async function correctChord(page) {
  const before = await page.locator("#source").inputValue();
  if (!(await page.locator("#pages.aligning-chords").count()))
    await page.click("#pencil");
  const label = page.locator(".alignable-chord").first();
  if (!(await label.count())) return false;
  await label.click({ timeout: 5000 });
  const selected = page.locator('.verse-letters [aria-pressed="true"]');
  const at = Number(await selected.getAttribute("data-at", { timeout: 3000 }));
  const next = await selected.evaluate(
    (el) => (el.nextElementSibling || el.previousElementSibling)?.dataset.at,
  );
  if (!next || Number(next) === at) throw Error("destination");
  await page
    .locator(`.verse-letters [data-at="${next}"]`)
    .click({ timeout: 3000 });
  const changed = await page.locator("#source").inputValue();
  if (changed === before || music(changed).lyrics !== music(before).lyrics)
    throw Error("move");
  await page.click("#sheet-alignment-undo", { timeout: 3000 });
  if ((await page.locator("#source").inputValue()) !== before)
    throw Error("undo");
  return true;
}
async function check(file, index) {
  const r = {
    index,
    format: extname(file).toLowerCase(),
    errors: [],
    review: [],
  };
  let stage = "read",
    context;
  try {
    if ((await stat(file)).size > MAX_FILE_BYTES) {
      stage = "oversized";
      throw Error("size");
    }
    const data = await readFile(file);
    r.sha256 = hash(data);
    r.nameHash = hash(basename(file));
    stage = "start";
    context = await browser.newContext({
      locale: "es-ES",
      viewport: { width: 1366, height: 850 },
      serviceWorkers: "block",
    });
    await context.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    const page = await context.newPage();
    page.on("pageerror", () => r.errors.push("app-error"));
    page.setDefaultTimeout(25000);
    await page.goto(origin + "/es/");
    async function open(buffer, name) {
      await page.locator("#new").click();
      await page.locator("#import").click();
      await page
        .locator("#file")
        .setInputFiles({ buffer, name, mimeType: "application/octet-stream" });
      await page.waitForFunction(
        () =>
          !document.querySelector("#new-dialog").open ||
          !document.querySelector("#import-error").hidden,
        undefined,
        { timeout: 180000 },
      );
      if (await page.locator("#new-dialog").isVisible()) {
        throw Error("rejected");
      }
      return music(await page.locator("#source").inputValue());
    }
    stage = "import";
    const original = await open(data, basename(file));
    const header = () => page.locator(".sheet-header").first().textContent();
    const beforeHeader = await header();
    r.chords = original.chords.length;
    r.characters = original.lyrics.length;
    r.lyricHash = hash(original.lyrics);
    r.chordHash = hash(JSON.stringify(original.chords));
    if (!r.chords) r.review.push("no-chords");
    const preview = await page
      .locator(".page")
      .evaluateAll((pages) =>
        pages.map((p) =>
          Array.from(
            p.querySelectorAll(".sheet-header,.song-line,.sheet-brand"),
            (el) => el.textContent,
          ).join(""),
        ),
      );
    r.advisories = [];
    r.coverage = await coverage(data, r.format, preview).catch(() => {
      r.advisories.push("source-read");
      return null;
    });
    // An image-only PDF has no text layer to compare against the preview.
    if (
      r.format === ".pdf" &&
      r.coverage === null &&
      !r.advisories.includes("source-read")
    )
      r.review.push("ocr-review");
    if (r.coverage !== null && r.coverage < 95)
      r.advisories.push("source-text");
    // Aggregate visual measurements only. Never persist the imported text.
    r.layout = await page.locator(".page").evaluateAll((pages) => {
      let splits = 0,
        wraps = 0,
        previous,
        fontSize;
      const heights = [];
      for (const p of pages) {
        const ends = new Map();
        for (const row of p.querySelectorAll(".song-line")) {
          const index = Number(row.dataset.line);
          const x = row.offsetLeft;
          if (!row.textContent.trim()) {
            previous = null;
            continue;
          }
          fontSize ??= parseFloat(row.style.fontSize);
          if (previous) {
            if (previous.index === index) wraps++;
            if (
              (previous.p !== p || previous.x !== x) &&
              index <= previous.index + 1
            )
              splits++;
          }
          previous = { index, p, x };
          ends.set(x, row.offsetTop + row.offsetHeight);
        }
        heights.push([...ends.values()]);
      }
      return { fontSize, splits, wraps, heights };
    });
    const spacing = await page.locator(".page").evaluateAll((pages) =>
      pages.map((p) => {
        const starts = Array.from(p.querySelectorAll(".song-line"))
          .filter((el) => el.textContent.trim())
          .map((el) => el.offsetTop);
        const columns = new Map();
        for (const row of p.querySelectorAll(".song-line")) {
          if (!row.textContent.trim()) continue;
          if (!columns.has(row.offsetLeft)) columns.set(row.offsetLeft, []);
          columns.get(row.offsetLeft).push(row.offsetTop);
        }
        return {
          bottom: Math.max(0, ...starts) / p.offsetHeight,
          gap: [...columns.values()].some((list) =>
            list.some(
              (y, i) => i > 0 && y - list[i - 1] > p.offsetHeight * 0.2,
            ),
          ),
        };
      }),
    );
    if (spacing.length > 1 && spacing.at(-1).bottom < 0.35)
      r.advisories.push("short-last-page");
    if (spacing.some((s) => s.gap)) r.advisories.push("large-gap");
    stage = "export";
    await page.click("#export");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.click('[data-export="pdf"]'),
    ]);
    const pdf = await readFile(await download.path());
    await download.delete();
    stage = "pdf";
    await inspect(pdf, preview, r);
    stage = "reimport";
    const after = await open(pdf, "roundtrip.pdf");
    r.previewHash = hash(JSON.stringify(preview));
    if (compact(await header()) !== compact(beforeHeader))
      r.review.push("header");
    if (original.anchors.length) anchors.set(r, original.anchors);
    r.anchorHash = hash(JSON.stringify(original.anchors));
    r.movedAnchors = original.anchors.filter(
      (at, i) => after.anchors[i] !== at,
    ).length;
    if (r.movedAnchors) r.review.push("alignment");
    r.returnedChords = after.chords.length;
    r.returnedCharacters = after.lyrics.length;
    if (original.lyrics !== after.lyrics) r.review.push("lyrics");
    if (original.chords.join(" ") !== after.chords.join(" "))
      r.review.push("chords");
    stage = "visual-edit";
    r.visualEdit = Boolean(r.chords) && (await correctChord(page));
  } catch {
    r.errors.push(stage);
  } finally {
    await context?.close();
  }
  r.errors = [...new Set(r.errors)];
  results.push(r);
  if (results.length % 10 === 0 || results.length === files.length)
    console.log(
      results.length,
      "/",
      files.length,
      "errors",
      results.filter((x) => x.errors.length).length,
    );
}
try {
  let i = 0;
  await Promise.all(
    Array.from({ length: 5 }, async () => {
      while (i < files.length) {
        const index = i++;
        await check(files[index], index);
      }
    }),
  );
  results.sort((a, b) => a.index - b.index);
  compareEditions();
  console.log(
    "Visual corrections and undo",
    results.filter((r) => r.visualEdit).length,
  );
  await writeFile(
    join(folder, "latest.tmp"),
    JSON.stringify(results, null, 2),
    { mode: 0o600 },
  );
  await rename(join(folder, "latest.tmp"), join(folder, "latest.json"));
  for (const label of ["errors", "review", "advisories"]) {
    const flags = results.flatMap((r) => r[label] ?? []);
    for (const flag of new Set(flags))
      console.log(label, flag, flags.filter((x) => x === flag).length);
  }
  const exported = results.filter((r) => r.pages);
  console.log(
    "PDFs checked",
    exported.length,
    "of",
    files.length,
    "| single page",
    exported.filter((r) => r.pages === 1).length,
  );
  // Never treat a changed set of inputs as proof that the app regressed.
  if (baseline) {
    const key = (r) => r.sha256 + ":" + r.nameHash;
    const existing = new Map();
    for (const row of baseline) {
      if (!existing.has(key(row))) existing.set(key(row), []);
      existing.get(key(row)).push(row);
    }
    const drift = [];
    for (const result of results) {
      const previous = existing.get(key(result))?.pop();
      if (!previous) {
        drift.push({ index: result.index, change: "new-or-modified" });
        continue;
      }

      for (const field of [
        "pages",
        "lyricHash",
        "chordHash",
        "anchorHash",
        "previewHash",
        "geometryHash",
        "errors",
        "review",
      ]) {
        if (JSON.stringify(previous[field]) !== JSON.stringify(result[field]))
          drift.push({ index: result.index, change: field });
      }
    }
    for (const previous of [...existing.values()].flat())
      drift.push({ index: previous.index, change: "missing-or-modified" });
    console.log("Changes from baseline", drift.length);
    await writeFile(
      join(folder, "changes.json"),
      JSON.stringify(drift, null, 2),
      { mode: 0o600 },
    );
    if (drift.length) process.exitCode = 1;
  }
  if (results.some((r) => r.errors.length) || !exported.length)
    process.exitCode = 1;
  else if (record) {
    await writeFile(
      join(folder, "baseline.tmp"),
      JSON.stringify(results, null, 2),
      { mode: 0o600 },
    );
    await rename(join(folder, "baseline.tmp"), join(folder, "baseline.json"));
    console.log("Recorded local baseline.");
  }
} finally {
  await browser.close();
  server.close();
}
