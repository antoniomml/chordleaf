import { createWorker, PSM } from "tesseract.js";
import workerPath from "tesseract.js/dist/worker.min.js?url";
import corePath from "tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url";
import { countPdfItems } from "./import-limits.js";
import { chordRow, importedChord } from "./import-chords.js";
import { t } from "./i18n.js";

// Printed chords in red or blue can nearly disappear in a grayscale scan.
function darkenInk(context, width, height) {
  const image = context.getImageData(0, 0, width, height);
  const pixels = image.data;
  const inkByBand = new Uint32Array(100);
  const rows = new Uint32Array(height);
  const top = Math.floor(height * 0.16),
    bottom = Math.floor(height * 0.92);
  for (let i = 0; i < pixels.length; i += 4) {
    const low = Math.min(pixels[i], pixels[i + 1], pixels[i + 2]);
    const high = Math.max(pixels[i], pixels[i + 1], pixels[i + 2]);
    const ink =
      high - low > 65
        ? low
        : pixels[i] * 0.3 + pixels[i + 1] * 0.59 + pixels[i + 2] * 0.11;
    if (ink < 160) {
      const x = (i / 4) % width,
        y = Math.floor(i / 4 / width);
      rows[y]++;
      if (y >= top && y < bottom) inkByBand[Math.floor((x * 100) / width)]++;
    }
    pixels[i] = pixels[i + 1] = pixels[i + 2] = ink;
  }
  context.putImageData(image, 0, 0);
  // Look for a sustained return of ink after a vertical strip of whitespace.
  // Ignore the header, footer and isolated marks in otherwise empty margins.
  const band = (width * height) / 100;
  const cuts = [];
  let previous = -1;
  for (let i = 0; i < 95; i++) {
    if (inkByBand[i] < band * 0.012) continue;
    if (
      previous >= 0 &&
      i >= 30 &&
      i <= 81 &&
      i - previous >= 4 &&
      i - (cuts.at(-1) ?? 0) > 23 &&
      inkByBand.slice(i, i + 6).every((n) => n > band * 0.012)
    ) {
      cuts.push(i - 1);
    }
    previous = i;
  }
  // A single gutter well left of center is often a repeated lyric gap.
  if (cuts.length === 1 && cuts[0] < 44) cuts.pop();
  // Keep a spanning title (or tablature) intact above the first clear gap.
  let header = 0;
  if (cuts.length) {
    for (let y = 0; y < top; y++) {
      if (
        rows[y] &&
        cuts.some(
          (c) => pixels[(y * width + Math.floor((c * width) / 100)) * 4] < 160,
        )
      )
        header = y + 1;
    }
    while (header && rows[header]) header++;
    if (header > top * 1.5) header = 0;
  }
  return { cuts: cuts.map((c) => Math.round((width * c) / 100)), header };
}

// Parenthesized chord lists are standalone instructions. Only mark a list
// when every name is valid. OCR often sees the printed dash as an equals sign.
function chordList(text) {
  if (!/^\([^()]+,[^()]+\)$/.test(text)) return null;
  const names = text.slice(1, -1).split(/\s*[,=–-]\s*/);
  if (names.length < 3 || !names.every((n) => importedChord(n, false)))
    return null;
  return "(" + names.map((n) => "[" + n + "]").join(", ") + ")";
}

// Preserve measured word starts even when the OCR collapses whitespace.
function geometry(blocks, scale, budget, left, top) {
  const lines = blocks.flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
  countPdfItems(
    lines.flatMap((l) => l.words.map((w) => ({ str: w.text }))),
    budget,
  );
  const items = [];
  for (const line of lines) {
    const words = line.words.map(({ text }) => ({ text }));
    const list = chordList(words.map((w) => w.text).join(" "));
    if (list) {
      const { x0, x1, y1, y0 } = line.bbox;
      items.push({
        text: list,
        standaloneList: true,
        x: (left + x0) / scale,
        y: (top + y1) / scale,
        size: (y1 - y0) / scale,
        width: (x1 - x0) / scale,
      });
      continue;
    }
    // Only correct case in chord rows with an unambiguous original symbol.
    const normalized = words.map(({ text }) => ({
      text: text.replace(/^([a-g])(?=m?\d*$)/, (s) => s.toUpperCase()),
    }));
    const notes =
      words.length > 1 &&
      words.some((w) => chordRow([w])) &&
      chordRow(normalized);
    let run;
    const y = (top + line.bbox.y1) / scale;
    const size = ((line.bbox.y1 - line.bbox.y0) * 1.25) / scale;
    for (const [i, word] of line.words.entries()) {
      const { bbox } = word;
      const text = notes ? normalized[i].text : word.text;
      const x = (left + bbox.x0) / scale,
        width = (bbox.x1 - bbox.x0) / scale;
      if (!text.trim() || !width) continue;
      if (!run || x - run.x - run.width > size * 1.6) {
        run = { x, y, size, width: 0, text: "", advances: [] };
        items.push(run);
      } else {
        run.text += " ";
        run.advances.push(run.width);
      }
      for (let i = 0; i < text.length; i++)
        run.advances.push(x - run.x + (i * width) / text.length);
      run.text += text;
      run.width = x + width - run.x;
    }
  }
  for (const item of items)
    if (item.advances) item.advances = item.advances.map((a) => a / item.width);
  return items;
}

async function scan(page, worker, signal, budget, setRegion) {
  const view = page.getViewport({ scale: 1 });
  const scale = 2600 / Math.max(view.width, view.height);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const crop = document.createElement("canvas");
  const task = page.render({
    canvasContext: canvas.getContext("2d"),
    viewport,
  });
  const cancel = () => task.cancel();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    await task.promise;
    signal.throwIfAborted();
    const { cuts, header } = darkenInk(
      canvas.getContext("2d"),
      canvas.width,
      canvas.height,
    );
    const regions = [];
    if (header) regions.push([0, 0, canvas.width, header]);
    let left = 0;
    for (const right of [...cuts, canvas.width]) {
      regions.push([left, header, right - left, canvas.height - header]);
      left = right;
    }
    const items = [];
    for (const [i, [x, y, w, h]] of regions.entries()) {
      setRegion(i, regions.length);
      signal.throwIfAborted();
      crop.width = w;
      crop.height = h;
      crop.getContext("2d").drawImage(canvas, x, y, w, h, 0, 0, w, h);
      const { data } = await worker.recognize(crop, {}, { blocks: true });
      items.push(...geometry(data.blocks || [], scale, budget, x, y));
    }
    return { items, cuts: cuts.map((x) => x / scale) };
  } finally {
    signal.removeEventListener("abort", cancel);
    crop.width = canvas.width = 0;
    page.cleanup();
  }
}

export async function recognizePages(pdf, pages, budget, parent, progress) {
  parent?.throwIfAborted();
  const timeout = AbortSignal.timeout(150000);
  const signal = parent ? AbortSignal.any([parent, timeout]) : timeout;
  let worker,
    index = 0,
    region = 0,
    regions = 1;
  const missing = pages.flatMap((p, i) => (p.items.length ? [] : [i]));
  const report = (p) =>
    progress?.(
      index + 1,
      missing.length,
      Math.round(((region + p) * 100) / regions),
    );
  function setRegion(i, count) {
    region = i;
    regions = count;
    report(0);
  }
  setRegion(0, 1);
  const failure = new Error(t("No se pudo cargar el OCR local."));
  const stopped = Promise.withResolvers();
  const abort = () => stopped.reject(signal.reason);
  signal.addEventListener("abort", abort, { once: true });
  const wait = (task) => Promise.race([task, stopped.promise]);
  try {
    const ready = createWorker("spa+eng", 1, {
      workerPath,
      workerBlobURL: false,
      corePath: new URL(corePath, location.href).pathname,
      langPath: location.origin + "/assets/ocr-1",
      cacheMethod: "none",
      logger: ({ status, progress }) => {
        if (status === "recognizing text") report(progress);
      },
      errorHandler: () => stopped.reject(failure),
    });
    ready.then(
      (w) => {
        if (signal.aborted) w.terminate();
      },
      () => {},
    );
    worker = await wait(ready).catch(() => {
      throw failure;
    });
    await wait(
      worker.setParameters({
        tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
        user_defined_dpi: "250",
      }),
    );
    for (const i of missing) {
      setRegion(0, 1);
      const page = await wait(pdf.getPage(i + 1));
      signal.throwIfAborted();
      Object.assign(
        pages[i],
        await wait(scan(page, worker, signal, budget, setRegion)),
      );
      index++;
    }
  } catch (e) {
    parent?.throwIfAborted();
    if (timeout.aborted)
      throw Error(
        t(
          "El OCR ha tardado demasiado. Divide el PDF en archivos más pequeños.",
        ),
      );
    throw e;
  } finally {
    signal.removeEventListener("abort", abort);
    await worker?.terminate();
  }
}
