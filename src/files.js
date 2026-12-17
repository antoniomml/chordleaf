import { marked, PDF_CREATOR, printable, readSheet } from "./pdf-structure.js";
import { readPdfContent } from "./import-limits.js";
import { decodeDocx } from "./docx-import.js";
import { t } from "./i18n.js";
import {
  songMetadata,
  MAX_FILE_BYTES,
  MAX_TEXT_LENGTH,
  MAX_PDF_PAGES,
} from "./song-state.js";
import { stickerPng, stickerGeometry } from "./dictionary.js";
import { layout, PAGE } from "./layout.js";
import {
  wordProjector,
  importedChord,
  progression,
  usesLatin,
  separatorRE,
} from "./import-chords.js";
import { parsePdfPages, chordRow } from "./pdf-import.js";
import { registerPdfFonts } from "./fonts.js";
import { chordAnchorOffset } from "./chord-spacing.js";
/** Run async work in order with a bounded number of concurrent tasks. */
export async function mapWithConcurrency(items, limit, mapper) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from(
    { length: Math.min(Math.max(1, limit), items.length) },
    async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await mapper(items[index], index);
      }
    },
  );
  await Promise.all(workers);
  return results;
}
export function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export function txt(song) {
  return `{title: ${song.title}}\n{artist: ${song.artist}}\n{capo: ${song.capo}}\n{columns: ${song.columns}}\n{fontSize: ${song.fontSize}}\n{margin: ${song.margin}}\n{chordleaf: ${JSON.stringify({ chordShapes: song.chordShapes || {}, chordStickers: song.chordStickers || [], linked: song.linked === true, showBrand: song.showBrand !== false, ...(song.notation === "latin" ? { notation: "latin" } : {}) })}}\n\n${song.text}`;
}
/** Portable ChordPro: metadata directives plus inline [chords], without editor extras. */
export function chordPro(song) {
  const head = [
    song.title?.trim() && `{title: ${song.title.trim()}}`,
    song.artist?.trim() && `{artist: ${song.artist.trim()}}`,
    song.capo > 0 && `{capo: ${song.capo}}`,
  ].filter(Boolean);
  const body = song.text.replace(
    /^(\s*)\{column\}(\s*)$/gm,
    "$1{column_break}$2",
  );
  return head.length ? `${head.join("\n")}\n\n${body}` : body;
}
const SECTION_LABELS = {
  chorus: () => t("Estribillo"),
  bridge: () => t("Puente"),
  verse: () => "",
};
const SECTION_ALIASES = { c: "chorus", v: "verse", b: "bridge" };
/** Turn ChordPro directives into sheet lines; unknown directives are dropped
 * instead of printing as lyrics. */
function readChordProDirectives(lines, song) {
  const directive = /^\s*\{\s*([a-z_]+)(?:\s*[:\s]\s*(.*?))?\s*\}\s*$/i;
  if (!lines.some((line) => directive.test(line))) return lines;
  const out = [];
  for (const line of lines) {
    if (/^#/.test(line)) continue;
    const m = line.match(directive);
    if (!m) {
      out.push(line);
      continue;
    }
    const name = m[1].toLowerCase();
    let value = (m[2] ?? "").trim();
    const label = value.match(/^label\s*=\s*"([^"]*)"$/i);
    if (label) value = label[1];
    const section = name.match(/^(?:start_of_|so)([a-z]+)$/)?.[1];
    if (["t", "title"].includes(name)) song.title = value;
    else if (["st", "subtitle", "artist", "composer"].includes(name)) {
      if (!song.artist) song.artist = value;
    } else if (name === "capo" && /^\d+$/.test(value))
      song.capo = Number(value);
    else if (
      [
        "c",
        "comment",
        "ci",
        "comment_italic",
        "cb",
        "comment_box",
        "highlight",
      ].includes(name)
    )
      out.push(value ? `(${value})` : "");
    else if (name === "chorus") out.push(`(${value || t("Estribillo")})`);
    else if (["column_break", "colb", "column"].includes(name))
      out.push("{column}");
    else if (["new_page", "np", "new_physical_page", "npp"].includes(name))
      out.push("{new_page}");
    else if (section) {
      const kind = SECTION_ALIASES[section] ?? section;
      const text = value || SECTION_LABELS[kind]?.() || "";
      if (text) out.push(`${text}:`);
    }
  }
  return out;
}
/** Strip path separators and control characters from user-provided names. */
export function downloadName(title, fallback) {
  return (
    String(title ?? "")
      .replace(/[\\/:*?"<>|]/g, "-")
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .trim() || fallback
  );
}
export async function exportSong(song, type) {
  const name = downloadName(song.title, t("Canción"));
  if (type === "txt") {
    download(
      new Blob([txt(song)], { type: "text/plain;charset=utf-8" }),
      name + ".txt",
    );
    return;
  }
  if (type === "cho") {
    download(
      new Blob([chordPro(song)], { type: "text/plain;charset=utf-8" }),
      name + ".cho",
    );
    return;
  }
  const l = layout(song);
  const stickers = await mapWithConcurrency(
    song.chordStickers || [],
    2,
    async (sticker) => ({
      ...sticker,
      ...stickerGeometry(song, sticker),
      page: Math.min(sticker.page, l.pages.length - 1),
      png: await stickerPng(song, sticker),
    }),
  );
  for (const sticker of stickers) {
    const headerBottom = l.margin + l.headerHeight;
    if (
      sticker.page === 0 &&
      sticker.y < headerBottom &&
      sticker.x < PAGE.width - l.margin &&
      sticker.x + sticker.width > l.margin
    )
      throw new Error(
        t(
          "Un bloque de diagramas tapa la cabecera. Muévelo más abajo antes de exportar.",
        ),
      );
    if (sticker.y + sticker.height > PAGE.height - 24)
      throw new Error(
        t(
          "Un bloque de diagramas tapa el pie o sale de la página. Muévelo más arriba antes de exportar.",
        ),
      );
  }
  if (type === "pdf") {
    const { jsPDF } = await import("jspdf");
    const pdf = new jsPDF({ unit: "pt", format: "a4" });
    await registerPdfFonts(pdf);
    pdf.setProperties({
      creator: PDF_CREATOR,
      title: song.title,
      author: song.artist,
    });
    l.pages.forEach((page, i) => {
      if (i) pdf.addPage();
      if (!i) {
        pdf.setTextColor("#111111");
        pdf.setFont("GoogleSansCode", "bold");
        pdf.setFontSize(l.header.titleSize);
        l.titleLines.forEach((line, index) =>
          marked(pdf, "Title", () =>
            pdf.text(printable(line), l.margin, l.margin + 16 + index * 20),
          ),
        );
        pdf.setFont("GoogleSansCode", "normal");
        pdf.setFontSize(l.header.artistSize);
        l.header.artistLines.forEach((line, index) =>
          marked(pdf, "Artist", () =>
            pdf.text(
              printable(line),
              l.margin + l.header.artistX,
              l.margin + l.header.artistY + index * 16,
            ),
          ),
        );
        pdf.setFontSize(11);
        if (song.capo > 0)
          marked(pdf, "Capo", () =>
            pdf.text(`CAPO ${song.capo}`, l.margin, l.margin + l.header.capoY),
          );
      }
      for (const column of page.columns) {
        if (!column.length) continue;
        marked(pdf, "Column", () => {});
        for (const row of column) {
          pdf.setFont("GoogleSansCode", "bold");
          pdf.setFontSize(l.size);
          pdf.setTextColor("#111111");
          for (const m of row.marks)
            marked(pdf, m.autoDash ? "AutoChord" : "Chord", () =>
              pdf.text(
                m.chord,
                row.x + m.x * l.cw,
                row.y + l.size + (m.lane || 0) * l.size * 1.44,
              ),
            );
          pdf.setFont("GoogleSansCode", "normal");
          pdf.setTextColor("#111111");
          marked(pdf, row.instrumental ? "Instrumental" : "Lyric", () =>
            pdf.text(
              printable(row.lyric),
              row.x,
              row.y + l.size + row.lyricOffset,
            ),
          );
        }
      }
      if (song.showBrand !== false) {
        pdf.setFont("GoogleSansCode", "normal");
        pdf.setFontSize(7);
        pdf.setTextColor("#727272");
        pdf.text("chordleaf.com", PAGE.width / 2, PAGE.height - 12, {
          align: "center",
        });
      }
      for (const sticker of stickers.filter((s) => s.page === i))
        pdf.addImage(
          sticker.png,
          "PNG",
          sticker.x,
          sticker.y,
          sticker.width,
          sticker.height,
        );
    });
    pdf.save(name + ".pdf");
    return;
  }
  const {
    Document,
    Footer,
    AlignmentType,
    Packer,
    Paragraph,
    TextRun,
    Table,
    TableRow,
    TableCell,
    WidthType,
    BorderStyle,
    TabStopType,
    PageBreak,
    ImageRun,
  } = await import("docx");
  const noBorder = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
    borders = {
      top: noBorder,
      bottom: noBorder,
      left: noBorder,
      right: noBorder,
    };
  const para = (
    text,
    size,
    bold = false,
    color = "111111",
    height = size * 1.65,
  ) =>
    new Paragraph({
      spacing: {
        before: 0,
        after: 0,
        line: Math.round(height * 20),
        lineRule: "exact",
      },
      children: [
        new TextRun({ text, font: "Courier New", size: size * 2, bold, color }),
      ],
    });
  const children = [];
  l.pages.forEach((page, i) => {
    if (i)
      children.push(
        new Paragraph({
          children: [new PageBreak()],
          spacing: { before: 0, after: 0, line: 1, lineRule: "exact" },
        }),
      );
    for (const sticker of stickers.filter((s) => s.page === i)) {
      children.push(
        new Paragraph({
          spacing: { before: 0, after: 0, line: 1, lineRule: "exact" },
          children: [
            new ImageRun({
              type: "png",
              data: Uint8Array.from(atob(sticker.png.split(",")[1]), (c) =>
                c.charCodeAt(0),
              ),
              transformation: {
                width: (sticker.width * 96) / 72,
                height: (sticker.height * 96) / 72,
              },
              floating: {
                horizontalPosition: {
                  relative: "page",
                  offset: Math.round(sticker.x * 12700),
                },
                verticalPosition: {
                  relative: "page",
                  offset: Math.round(sticker.y * 12700),
                },
                allowOverlap: true,
                behindDocument: false,
                layoutInCell: false,
              },
            }),
          ],
        }),
      );
    }
    if (!i) {
      l.titleLines.forEach((line, index) =>
        children.push(
          new Paragraph({
            spacing: { before: 0, after: 0, line: 400, lineRule: "exact" },
            tabStops: [
              {
                type: TabStopType.LEFT,
                position: Math.round(l.header.artistX * 20),
              },
            ],
            children: [
              new TextRun({
                text: line,
                font: "Courier New",
                bold: true,
                size: 32,
                color: "111111",
              }),
              ...(index === 0 && l.header.artistInline
                ? [
                    new TextRun({
                      text: "\t" + song.artist.toLocaleUpperCase(),
                      font: "Courier New",
                      size: 24,
                      color: "111111",
                    }),
                  ]
                : []),
            ],
          }),
        ),
      );
      if (!l.header.artistInline)
        for (const line of l.header.artistLines)
          children.push(
            new Paragraph({
              spacing: { before: 0, after: 0, line: 320, lineRule: "exact" },
              children: [
                new TextRun({
                  text: line,
                  font: "Courier New",
                  size: 24,
                  color: "111111",
                }),
              ],
            }),
          );
      children.push(
        new Paragraph({
          spacing: { before: 0, after: 0, line: 320, lineRule: "exact" },
          children: [
            new TextRun({
              text: song.capo > 0 ? `CAPO ${song.capo}` : " ",
              font: "Courier New",
              size: 22,
              color: "111111",
            }),
          ],
        }),
      );
      children.push(para(" ", 1, false, "FFFFFF", 16));
    }
    const cells = [];
    page.columns.forEach((rows, c) => {
      if (c)
        cells.push(
          new TableCell({
            width: { size: l.gap * 20, type: WidthType.DXA },
            borders,
            margins: { top: 0, bottom: 0, left: 0, right: 0 },
            children: [para("", 1, false, "FFFFFF", 1)],
          }),
        );
      const paras = [];
      let previousBottom = l.margin + (i === 0 ? l.headerHeight : 0);
      for (const row of rows) {
        if (row.y > previousBottom + 1)
          paras.push(para(" ", 1, false, "FFFFFF", row.y - previousBottom));
        if (row.instrumental) {
          let line = row.lyric;
          for (const m of [...row.marks].reverse())
            line =
              line.slice(0, m.at) + m.chord + line.slice(m.at + m.chord.length);
          paras.push(para(line, l.size, true, "111111", row.height));
        } else if (row.marks.length) {
          for (
            let lane = 0;
            lane < Math.round(row.lyricOffset / (l.size * 1.44));
            lane++
          ) {
            const marks = row.marks.filter((m) => (m.lane || 0) === lane);
            let line = "";
            for (const m of marks) line = line.padEnd(m.x, " ") + m.chord;
            paras.push(para(line, l.size, true, "111111", l.size * 1.44));
          }
          paras.push(
            para(
              row.lyric || " ",
              l.size,
              false,
              "111111",
              row.height - row.lyricOffset,
            ),
          );
        } else
          paras.push(
            para(row.lyric || " ", l.size, false, "111111", row.height),
          );
        previousBottom = row.y + row.height;
      }
      cells.push(
        new TableCell({
          width: { size: Math.round(l.width * 20), type: WidthType.DXA },
          borders,
          margins: { top: 0, bottom: 0, left: 0, right: 0 },
          children: paras.length ? paras : [para("", 1)],
        }),
      );
    });
    children.push(
      new Table({
        width: {
          size: Math.round((PAGE.width - l.margin * 2) * 20),
          type: WidthType.DXA,
        },
        columnWidths:
          song.columns === 2
            ? [Math.round(l.width * 20), l.gap * 20, Math.round(l.width * 20)]
            : [Math.round(l.width * 20)],
        rows: [new TableRow({ cantSplit: true, children: cells })],
        borders: {
          ...borders,
          insideHorizontal: noBorder,
          insideVertical: noBorder,
        },
      }),
    );
  });
  const doc = new Document({
    sections: [
      {
        ...(song.showBrand !== false
          ? {
              footers: {
                default: new Footer({
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      spacing: { before: 0, after: 0 },
                      children: [
                        new TextRun({
                          text: "chordleaf.com",
                          font: "Courier New",
                          size: 14,
                          color: "727272",
                        }),
                      ],
                    }),
                  ],
                }),
              },
            }
          : {}),
        properties: {
          page: {
            size: {
              width: Math.round(PAGE.width * 20),
              height: Math.round(PAGE.height * 20),
            },
            margin: {
              footer: 160,
              top: Math.round(l.margin * 20),
              bottom: Math.round(l.margin * 20),
              left: Math.round(l.margin * 20),
              right: Math.round(l.margin * 20),
            },
          },
        },
        children,
      },
    ],
  });
  download(await Packer.toBlob(doc), name + ".docx");
}
function alignText(lines, latin, project) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const section = progression(line, latin);
    if (section) {
      out.push(section);
      continue;
    }
    const matches = [...line.matchAll(/\S+/g)];
    if (chordRow([{ text: line }], latin)) {
      // Brackets already express explicit chords. Preserve instrumental rows
      // rather than attaching them to an unrelated following verse.
      if (/\[[^\]]+\]/.test(line) && !/\[\?/.test(line)) {
        out.push(line);
        continue;
      }
      const next = lines[i + 1] || "";
      if (
        next.trim() &&
        !/^\s*(?:\{.*\}|\[[^\]]+\])(?:\s|$)/.test(next) &&
        !matches.some((m) => separatorRE.test(m[0])) &&
        !progression(next, latin) &&
        !chordRow([{ text: next }], latin)
      ) {
        let lyric = next;
        const toVerse = project?.(line, next);
        for (const m of matches.reverse()) {
          const printed = m[0].replace(/[\[\]]/g, "");
          const chord = importedChord(printed, latin);
          if (!chord) continue;
          // Plain chord rows specify the label's left edge; inline tokens
          // specify its middle character. Preserve the printed column.
          const index = m.index + chordAnchorOffset(printed.replace(/^\?/, ""));
          const at = toVerse ? toVerse(index) : index;
          lyric =
            lyric.padEnd(at, " ").slice(0, at) + `[${chord}]` + lyric.slice(at);
        }
        out.push(lyric);
        i++;
      } else
        out.push(
          line.replace(/\S+/g, (c) => {
            const name = importedChord(c, latin);
            return name ? `[${name}]` : c;
          }),
        );
    } else out.push(line);
  }
  return out.join("\n");
}
export function titleCase(value = "") {
  return value
    .toLocaleLowerCase()
    .replace(
      /(^|[\s\-–—/])([\p{L}])/gu,
      (_, gap, letter) => gap + letter.toLocaleUpperCase(),
    )
    .replace(
      /\b([OD])'(\p{Ll})/gu,
      (_, prefix, letter) => prefix + "'" + letter.toLocaleUpperCase(),
    );
}
export function importText(text, fallback, project) {
  if (text.length > MAX_TEXT_LENGTH)
    throw new Error(
      t(
        "El texto es demasiado largo. Importa hasta 50.000 caracteres por canción.",
      ),
    );
  let song = { title: fallback, artist: "", capo: 0 },
    lines = text.replace(/\r/g, "").split("\n");
  lines = lines.filter((line) => {
    const metadata = line.match(/^\{(?:chordleaf|chordi): (.*)\}$/);
    if (metadata) {
      try {
        const data = JSON.parse(metadata[1]);
        Object.assign(song, songMetadata(data));
        if (typeof data.linked === "boolean") song.linked = data.linked;
        if (typeof data.showBrand === "boolean")
          song.showBrand = data.showBrand;
        if (data.notation === "latin") song.notation = "latin";
      } catch {
        /* Ignore malformed optional editor metadata. */
      }
      return false;
    }
    const m = line.match(
      /^\{(title|artist|capo|columns|fontSize|margin|chordAlign):\s*(.*?)\}$/i,
    );
    if (!m) return true;
    const key = m[1];
    song[key] = ["title", "artist", "chordAlign"].includes(key)
      ? m[2]
      : Number(m[2]);
    return false;
  });
  lines = readChordProDirectives(lines, song);
  const capo = lines.findIndex((l) =>
    /^(?:cejilla|capo)\s*[:=]?\s*\d+/i.test(l),
  );
  if (capo >= 0) {
    song.capo = Number(lines[capo].match(/\d+/)[0]);
    lines.splice(capo, 1);
  }
  const latin = usesLatin(lines);
  if (latin) song.notation = "latin";
  song.text = alignText(lines, latin, project).replace(/^\n+|\n+$/g, "");
  song.title = titleCase(song.title);
  song.artist = titleCase(song.artist);
  return song;
}
const legacyPunctuation = "€ ‚ƒ„…†‡ˆ‰Š‹Œ Ž  ‘’“”•–—˜™š›œ žŸ";
export async function importFile(file, { signal, onOcrProgress } = {}) {
  signal?.throwIfAborted();
  if (file.size > MAX_FILE_BYTES)
    throw new Error(t("El archivo es demasiado grande. El límite es 10 MiB."));
  const ext = file.name.split(".").pop().toLowerCase(),
    fallback = file.name.replace(/\.[^.]+$/, "");
  if (ext === "txt" || ext === "cho" || ext === "chordpro")
    return importText(await file.text(), fallback);
  if (ext === "docx") {
    const buffer = await file.arrayBuffer();
    signal?.throwIfAborted();
    const { html: value, family } = await decodeDocx(buffer, { signal });
    const html = new DOMParser().parseFromString(value, "text/html");
    const lines = [];
    let columns = 1,
      explicitBreaks = false;
    // Word uses both paragraphs and manual breaks within a paragraph.
    // textContent alone would merge the chord row into the following verse.
    for (const br of html.querySelectorAll("br")) br.replaceWith("\n");
    function readBlock(block) {
      for (const line of block.textContent.split("\n")) {
        if (/^\s*\{(?:column|column_break|colb|new_page)\}/i.test(line))
          explicitBreaks = true;
        lines.push(line.trim() ? line : "");
      }
    }
    function readParagraphs(root) {
      for (const p of root.querySelectorAll("p,h1,h2,h3")) readBlock(p);
    }
    for (const block of html.body.children) {
      if (block.tagName === "TABLE") {
        const cells = [...block.querySelectorAll("tr > td, tr > th")].filter(
          (c) => c.closest("table") === block && c.textContent.trim(),
        );
        const sideBySide =
          cells.length === 2 &&
          cells[0].parentElement === cells[1].parentElement;
        if (sideBySide) columns = 2;
        cells.forEach((cell, index) => {
          if (index && sideBySide) lines.push("{column}");
          readParagraphs(cell);
        });
      } else readBlock(block);
    }
    let title = fallback,
      artist = "";
    const latin = usesLatin(lines);
    const firstMusic = lines.findIndex(
      (line) =>
        line.includes("[") ||
        progression(line, latin) ||
        chordRow([{ text: line }], latin),
    );
    if (firstMusic > 0) {
      // A late first chord must not swallow a verse into the artist field.
      const header = lines.splice(0, Math.min(firstMusic, 3));
      const capoLine = header.find((line) =>
        /(?:cejilla|capo)\s*\d+/i.test(line),
      );
      const names = header
        .map((line) => line.replace(/(?:cejilla|capo)\s*\d+/gi, "").trim())
        .filter(Boolean);
      title = names[0] || fallback;
      artist = names.slice(1).join(" ");
      const firstParagraph = html.body.querySelector("p,h1,h2");
      const boldTitle = firstParagraph?.querySelector("strong")?.textContent;
      if (boldTitle && firstParagraph.textContent.includes("\t")) {
        title = boldTitle;
        artist = firstParagraph.textContent.slice(boldTitle.length).trim();
      }
      if (capoLine) lines.unshift(capoLine.match(/(?:cejilla|capo)\s*\d+/i)[0]);
    }
    // Keep literal columns for plain text and unstyled, preformatted Word.
    const styled = [...html.querySelectorAll("strong")].some((el) =>
      el.textContent.split("\n").some((text) => chordRow([{ text }], latin)),
    );
    const font = family === "serif" ? "Times New Roman" : "Arial";
    const ctx =
      family !== "mono" &&
      styled &&
      document.createElement("canvas").getContext("2d");
    // Approximate standard 1.25 cm Word tabs at 12 pt in 100 px units.
    const project = ctx
      ? wordProjector((char, bold) => {
          ctx.font = `${bold ? "bold " : ""}100px "${font}"`;
          return ctx.measureText(char).width;
        }, 295)
      : undefined;
    const imported = importText(lines.join("\n"), fallback, project);
    return {
      ...imported,
      inferredColumns: columns === 2 && !explicitBreaks,
      text: imported.text.replace(/\n{4,}/g, "\n\n\n"),
      title: titleCase(title),
      artist: titleCase(artist),
      columns,
      notice: t(
        "Word importado. Revisa el título y la alineación de los acordes.",
      ),
    };
  }
  if (ext !== "pdf")
    throw Error(
      t(
        "Selecciona un archivo TXT, PDF o DOCX. Para un .doc antiguo, guárdalo primero como DOCX.",
      ),
    );
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).href;
  const buffer = await file.arrayBuffer();
  signal?.throwIfAborted();
  const loadingTask = pdfjs.getDocument({ data: buffer });
  let timedOut = false;
  const cancel = () => {
    loadingTask.destroy().catch(() => {});
  };
  signal?.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    cancel();
  }, 15000);
  const budget = { characters: 0, items: 0 };
  const pages = [];
  try {
    const pdf = await loadingTask.promise;
    if (pdf.numPages > MAX_PDF_PAGES)
      throw new Error(
        t("El PDF es demasiado largo. Importa hasta 50 páginas."),
      );
    const info = (await pdf.getMetadata().catch(() => null))?.info;
    const ownSheet = info?.Creator === PDF_CREATOR;
    const tagged = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n),
        viewport = page.getViewport({ scale: 1 });
      let content;
      try {
        content = await readPdfContent(
          page.streamTextContent({ includeMarkedContent: ownSheet }),
          budget,
          { signal },
        );
      } finally {
        try {
          await page.cleanup();
        } catch {
          /* Page cleanup is best effort. */
        }
      }
      signal?.throwIfAborted();
      if (ownSheet) tagged.push(content.items);
      const measure = document.createElement("canvas").getContext("2d");
      pages.push({
        width: viewport.width,
        height: viewport.height,
        items: content.items
          .filter((i) => i.str?.trim())
          .map((i) => {
            const size = Math.hypot(i.transform[2], i.transform[3]) || 12;
            const family =
              content.styles[i.fontName]?.fontFamily || "monospace";
            measure.font = `${size}px ${family}`;
            const full = measure.measureText(i.str).width || 1;
            const monospace =
              /mono/i.test(family) ||
              Math.abs(i.width / Math.max(1, i.str.length) / size - 0.6) <
                0.012;
            const advances = Array.from({ length: i.str.length }, (_, j) =>
              monospace
                ? j / i.str.length
                : measure.measureText(i.str.slice(0, j)).width / full,
            );
            return {
              // Older Word PDFs can expose Windows-1252 punctuation as
              // C1 controls. Keep the same character offsets for chords.
              text: i.str.replace(
                /[\x80-\x9f]/g,
                (c) => legacyPunctuation[c.charCodeAt(0) - 128],
              ),
              x: i.transform[4],
              y: viewport.height - i.transform[5],
              width: i.width,
              size,
              advances,
            };
          }),
      });
    }
    const ocr = !ownSheet && pages.some((p) => !p.items.length);
    if (ocr) {
      clearTimeout(timer);
      const { recognizePages } = await import("./ocr.js");
      await recognizePages(pdf, pages, budget, signal, onOcrProgress);
    }
    const sheet = ownSheet && readSheet(tagged, info);
    const result = sheet || parsePdfPages(pages, fallback);
    return {
      ...result,
      ...(ocr
        ? {
            notice: pages.some((p) => !p.items.length)
              ? t(
                  "OCR local. Algunas páginas no se han podido leer. Revisa el resultado.",
                )
              : t(
                  "OCR local. Revisa la letra y la posición de los acordes antes de exportar.",
                ),
          }
        : {}),
      inferredColumns: !sheet && result.columns === 2,
      title: titleCase(result.title),
      artist: titleCase(result.artist),
    };
  } catch (error) {
    signal?.throwIfAborted();
    if (timedOut)
      throw new Error(
        t(
          "La importación ha tardado demasiado. Prueba con TXT o un documento más sencillo.",
        ),
      );
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
    await loadingTask.destroy();
  }
}
