import { t } from "./i18n.js";
import { chordAnchorOffset } from "./chord-spacing.js";
import {
  chordRow,
  importedChord,
  progression,
  usesLatin,
  separatorRE,
} from "./import-chords.js";
export { chordRow };
const tokens = (t) => [...t.matchAll(/\S+/g)];
function rowsOf(items) {
  const rows = [];
  for (const i of [...items].sort((a, b) => a.y - b.y || a.x - b.x)) {
    let row = rows.find(
      (r) => Math.abs(r.y - i.y) < Math.min(2.5, i.size * 0.23),
    );
    if (!row) {
      row = { y: i.y, items: [] };
      rows.push(row);
    }
    row.items.push(i);
  }
  for (const r of rows) r.items.sort((a, b) => a.x - b.x);
  return rows;
}
function joinItems(items) {
  let text = "",
    positions = [];
  let lastRight;
  for (const it of items) {
    const charWidth = it.width / Math.max(1, it.text.length);
    if (
      text &&
      lastRight !== undefined &&
      it.x - lastRight > charWidth * 0.4 &&
      !text.endsWith(" ") &&
      !it.text.startsWith(" ")
    ) {
      text += " ";
      positions.push(lastRight);
    }
    for (let j = 0; j < it.text.length; j++) {
      positions.push(
        it.x + (it.advances?.[j] ?? j / it.text.length) * it.width,
      );
      text += it.text[j];
    }
    lastRight = it.x + it.width;
  }
  return { text, positions };
}
function standalone(items, latin) {
  // Each run has already passed chordRow. Adjacent runs can touch
  // (especially dashes) without being part of the same chord name.
  return items
    .map((item) => item.text.trim())
    .join(" ")
    .replace(/\S+/g, (token) => {
      const name = importedChord(token, latin);
      return name ? `[${name}]` : token;
    });
}
function readColumn(items, latin) {
  const rows = rowsOf(items);
  const gaps = rows
    .slice(1)
    .map((r, i) => r.y - rows[i].y)
    .filter((n) => n > 3)
    .sort((a, b) => a - b);
  const step = gaps[Math.floor(gaps.length / 2)] || 12;
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i],
      next = rows[i + 1],
      isChords =
        !row.items.some((item) => item.standaloneList) &&
        chordRow(row.items, latin);
    if (
      isChords &&
      next &&
      !chordRow(next.items, latin) &&
      !progression(joinItems(next.items).text, latin) &&
      next.y - row.y < step * 1.65 &&
      !row.items.some((it) =>
        tokens(it.text).some((t) => separatorRE.test(t[0])),
      )
    ) {
      const lyric = joinItems(next.items),
        marks = [];
      for (const it of row.items)
        for (const t of tokens(it.text)) {
          const chord = importedChord(t[0], latin);
          if (!chord) continue;
          // Project the same character used by the renderer, accounting
          // for variable glyph widths rather than using the label's edge.
          const anchor =
            t.index + chordAnchorOffset(t[0].replace(/[\[\]?]/g, ""));
          const x =
            it.x +
            (it.advances?.[anchor] ?? anchor / it.text.length) * it.width;
          let at = 0;
          for (let j = 1; j < lyric.positions.length; j++)
            if (
              Math.abs(lyric.positions[j] - x) <
              Math.abs(lyric.positions[at] - x)
            )
              at = j;
          const last = next.items.at(-1);
          const cell = last.width / Math.max(1, last.text.length);
          const right = last.x + last.width;
          if (x >= right - cell * 0.4)
            at =
              lyric.text.length + Math.max(0, Math.round((x - right) / cell));
          marks.push({ at, chord });
        }
      lyric.text = lyric.text.padEnd(
        Math.max(lyric.text.length, ...marks.map((m) => m.at)),
        " ",
      );
      for (const m of marks.reverse().sort((a, b) => b.at - a.at))
        lyric.text =
          lyric.text.slice(0, m.at) + `[${m.chord}]` + lyric.text.slice(m.at);
      out.push(lyric.text);
      i++;
    } else {
      // Two labelled progressions can share a baseline above the verses.
      const sections =
        row.items.length > 1
          ? row.items.map((item) => progression(item.text, latin))
          : [];
      if (sections.length && sections.every(Boolean)) {
        out.push(...sections);
      } else {
        const text = joinItems(row.items).text;
        out.push(
          isChords
            ? standalone(row.items, latin)
            : (progression(text, latin) ?? text),
        );
      }
    }
    if (rows[i + 1]) {
      const blanks = Math.max(
        0,
        Math.round((rows[i + 1].y - rows[i].y) / step) - 1,
      );
      for (let b = 0; b < Math.min(blanks, 3); b++) out.push("");
    }
  }
  return { lines: out, step, start: rows[0]?.y || 0 };
}
// Column detection uses repeated left edges of lyric rows, not every chord's x.
// A long verse may cross the gutter without turning the page into one column.
function columnSplit(items, width, latin) {
  const lyric = items.filter(
    (i) => !chordRow([i], latin) && i.text.trim().length > 6,
  );
  const clusters = [];
  for (const i of lyric) {
    let c = clusters.find((c) => Math.abs(c.x - i.x) < 5);
    if (!c) {
      c = { x: i.x, count: 0 };
      clusters.push(c);
    }
    c.count++;
  }
  const left = clusters
    .filter((c) => c.x < width * 0.35)
    .sort((a, b) => b.count - a.count)[0];
  const right = clusters
    .filter((c) => c.x > width * 0.38 && c.x < width * 0.7)
    .sort((a, b) => b.count - a.count)[0];
  return left && right && left.count >= 3 && right.count >= 3
    ? right.x - 3
    : null;
}
export function parsePdfPages(pages, fallback) {
  let title = "",
    artist = "",
    capo = 0;
  const latin = usesLatin(pages.flatMap((p) => p.items.map((i) => i.text)));
  const headerTexts = new Set();
  let fontSize = 10,
    margin = 10,
    columns = 1;
  const all = [];
  for (let pageIndex = 0; pageIndex < pages.length; pageIndex++) {
    const p = pages[pageIndex];
    let items = p.items.filter(
      (i) =>
        i.text.trim() &&
        !(
          /^(?:chordleaf\.com|Chordleaf|Chordi|Jordi)$/.test(i.text.trim()) &&
          i.y > p.height - 24 &&
          i.size <= 8
        ),
    );
    const initialRows = rowsOf(items);
    const metadataItems = new Set();
    for (const row of initialRows) {
      const match = joinItems(row.items).text.match(
        /^(?:capo|cejilla)\s*[:=]?\s*(\d+)\s*$/i,
      );
      if (match) {
        if (pageIndex === 0) capo = Number(match[1]);
        row.items.forEach((i) => metadataItems.add(i));
      }
    }
    if (pageIndex === 0 && items.length) {
      const sizes = items.map((i) => i.size).sort((a, b) => a - b);
      const body = sizes[Math.floor(sizes.length / 2)];
      fontSize = Math.max(7, Math.min(16, Math.round(body * 2) / 2));
      margin = Math.max(
        5,
        Math.min(
          25,
          Math.round((Math.min(...items.map((i) => i.x)) * 25.4) / 72),
        ),
      );
      // A Word sheet can start with several verses, an intro or both
      // columns before the first recognizable chord. Never pour that whole
      // region into the bounded title/artist fields.
      const first = initialRows.find((row) =>
        row.items.some((i) => !metadataItems.has(i)),
      );
      if (
        first &&
        first.y < p.height * 0.15 &&
        !chordRow(first.items, latin) &&
        !progression(joinItems(first.items).text, latin) &&
        !first.items.some((it) => progression(it.text, latin))
      ) {
        const candidates = first.items.filter(
          (i) => !metadataItems.has(i) && !/capo|cejilla/i.test(i.text),
        );
        const size = Math.max(...candidates.map((i) => i.size));
        const titleItems = candidates.filter((i) => size - i.size < 0.6);
        const heading = joinItems(titleItems).text.trim();
        if (
          heading &&
          heading.length <= 90 &&
          (size > body + 0.6 ||
            (candidates.length === 1 && heading.length <= 55))
        ) {
          title = heading;
          titleItems.forEach((i) => metadataItems.add(i));
          let artistItems = candidates.filter((i) => !metadataItems.has(i));
          const next = initialRows[initialRows.indexOf(first) + 1];
          if (
            !artistItems.length &&
            next &&
            next.y - first.y < 2 * size &&
            !chordRow(next.items, latin) &&
            !progression(joinItems(next.items).text, latin) &&
            next.items.every(
              (i) =>
                i.size > body + 0.6 &&
                i.size < size - 0.6 &&
                !metadataItems.has(i) &&
                !/capo|cejilla/i.test(i.text),
            )
          )
            artistItems = next.items;
          const byline = joinItems(artistItems).text.trim();
          if (byline.length <= 100) {
            artist = byline;
            artistItems.forEach((i) => metadataItems.add(i));
          }
        }
      }
      for (const item of metadataItems) headerTexts.add(item.text);
    }
    items = items.filter((i) => {
      if (metadataItems.has(i)) return false;
      const m = i.text.match(/(?:capo|cejilla)\s*[:=]?\s*(\d+)/i);
      if (m) {
        if (pageIndex === 0) capo = Number(m[1]);
        return false;
      }
      return (
        !(pageIndex > 0 && headerTexts.has(i.text) && i.y < p.height * 0.2) &&
        !(/^\d+$/.test(i.text.trim()) && i.y > p.height * 0.9)
      );
    });
    const cuts = p.cuts ?? [columnSplit(items, p.width, latin)].filter(Boolean);
    if (cuts.length) columns = 2;
    const groups = [...cuts, Infinity]
      .map((right, i) =>
        items.filter(
          (item) => item.x >= (cuts[i - 1] ?? -Infinity) && item.x < right,
        ),
      )
      .filter((group) => group.length);
    const parsed = groups.map((group) => readColumn(group, latin));
    for (let c = 0; c < parsed.length; c++) {
      if (all.length) all.push("{column}");
      if (c && parsed[c].start > parsed[0].start) {
        const blanks = Math.round(
          (parsed[c].start - parsed[0].start) / parsed[c].step,
        );
        all.push(...Array(Math.min(blanks, 6)).fill(""));
      }
      all.push(...parsed[c].lines);
    }
  }
  if (!all.join("").trim())
    throw Error(
      t(
        "No se ha podido leer texto en el PDF. Prueba con un escaneo más claro.",
      ),
    );
  return {
    title: title || fallback,
    artist,
    capo,
    columns,
    fontSize,
    margin,
    ...(latin ? { notation: "latin" } : {}),
    text: all.join("\n").trimEnd(),
    notice: t(
      "PDF importado. Revisa la distribución. Puedes fijar un salto de columna con {column}.",
    ),
  };
}
