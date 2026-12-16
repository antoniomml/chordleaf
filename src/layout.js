import { sectionRE } from "./import-chords.js";
import { balance, stanzaCuts } from "./balance.js";
import { parseSong, chordLabel, chordRE, unresolvedChordRE } from "./music.js";
import { stickerGeometry } from "./dictionary.js";
import { spaceChordAnchors } from "./chord-spacing.js";
export const PAGE = { width: 595.28, height: 841.89 };
function wrapText(text, capacity) {
  const lines = [];
  let rest = text;
  while (rest.length > capacity) {
    let split = rest.lastIndexOf(" ", capacity);
    if (split < capacity / 2) split = capacity;
    lines.push(rest.slice(0, split));
    rest = rest.slice(split).trimStart();
  }
  lines.push(rest);
  return lines;
}
export function layout(song, parsed = parseSong(song.text), refine = true) {
  const margin = (song.margin * 72) / 25.4,
    size = song.fontSize,
    cw = size * 0.6,
    gap = 18,
    bodyWidth = PAGE.width - margin * 2,
    width = (bodyWidth - gap * (song.columns - 1)) / song.columns,
    capacity = Math.max(8, Math.floor(width / cw));
  const titleSize = 16,
    artistSize = 12,
    title = (song.title || "").toLocaleUpperCase(),
    artist = (song.artist || "").toLocaleUpperCase();
  const artistInline =
    !!artist &&
    title.length * titleSize * 0.6 + 32 + artist.length * artistSize * 0.6 <=
      bodyWidth;
  const titleLines = wrapText(title, Math.floor(bodyWidth / (titleSize * 0.6)));
  const artistLines = artist
    ? wrapText(artist, Math.floor(bodyWidth / (artistSize * 0.6)))
    : [];
  const titleHeight = titleLines.length * 20;
  const artistY = artistInline ? 16 : titleHeight + 12;
  const capoY =
    titleHeight + 15 + (!artistInline && artist ? artistLines.length * 16 : 0);
  const headerHeight = capoY + 17;
  const header = {
    titleSize,
    artistSize,
    artistInline,
    artistX: artistInline ? title.length * titleSize * 0.6 + 32 : 0,
    artistY,
    artistLines,
    capoY,
  };
  const label = (chord) =>
    chordLabel(
      song.chordShapes?.[chord]?.star && !chord.endsWith("*")
        ? chord + "*"
        : chord,
      song.notation,
    );
  const rows = [];
  for (const line of parsed) {
    if (line.break) {
      rows.push(line);
      continue;
    }
    let lyric = line.lyric,
      marks = line.marks.map((m) => ({
        ...m,
        name: m.chord,
        chord: m.issue ? m.chord : label(m.chord),
      }));
    const section =
      lyric.match(sectionRE)?.[0] ??
      lyric.match(/^\s*\[[^\]]+\]\s*/)?.[0] ??
      "";
    const instrumental =
      marks.length > 0 &&
      /^[\s,|:–—−\-]*(?:\([\s,|:–—−\-]*\)|[x×]\d+|\([x×]?\d+\)|varias veces)?\s*$/i.test(
        lyric.slice(section.length),
      );
    if (instrumental) {
      // Instrumentals have their own horizontal flow. Each chord is a whole
      // token; spaces become dashes, while explicit bar/repeat signs survive.
      const matches = [...line.raw.matchAll(/\[([^\]]+)\]/g)].filter(
        (m) => chordRE.test(m[1]) || unresolvedChordRE.test(m[1]),
      );
      let text = "",
        sequenceMarks = [],
        offset = 0;
      function flush() {
        if (!text) return;
        rows.push({
          ...line,
          lyric: text,
          marks: sequenceMarks,
          height: size * 1.44,
          lyricOffset: 0,
          instrumental: true,
          offset,
          wrapped: offset > 0,
        });
        offset += text.length;
        text = "";
        sequenceMarks = [];
      }
      function append(value) {
        if (text.length + value.length > capacity) flush();
        text += value;
      }
      const prefix = line.raw.slice(0, matches[0].index).trim();
      if (prefix) append(prefix.endsWith("(") ? prefix : prefix + " ");
      for (let i = 0; i < matches.length; i++) {
        const m = matches[i],
          issue = unresolvedChordRE.test(m[1]),
          chord = issue ? m[1].slice(1) : label(m[1]);
        const previous = matches[i - 1];
        const gap = previous
          ? line.raw.slice(previous.index + previous[0].length, m.index).trim()
          : "";
        const separator =
          gap === "," ? ", " : i ? (gap ? ` ${gap} ` : " – ") : "";
        if (text.length + separator.length + chord.length > capacity) {
          // Keep meaningful bar signs, but don't strand a joining dash.
          if (gap) append(" " + gap);
          flush();
        } else text += separator;
        sequenceMarks.push({
          rawIndex: m.index,
          ...(i && !gap && text.endsWith(" – ") ? { autoDash: true } : {}),
          at: text.length,
          x: text.length,
          chord,
          lane: 0,
          ...(issue ? { issue: true, rawIndex: m.index } : {}),
        });
        text += " ".repeat(chord.length);
      }
      const last = matches.at(-1);
      const suffix = line.raw.slice(last.index + last[0].length).trim();
      if (suffix) append(suffix === ")" ? suffix : " " + suffix);
      flush();
      continue;
    }
    const spaced = spaceChordAnchors(lyric, marks);
    lyric = spaced.lyric;
    marks = spaced.marks;
    const length = lyric.length;
    if (!length) {
      rows.push({
        ...line,
        lyric: "",
        marks: [],
        height: size * 1.44,
        lyricOffset: 0,
        instrumental: false,
        wrapped: false,
      });
      continue;
    }
    let offset = 0;
    while (offset < length) {
      let end = Math.min(offset + capacity, length);
      if (end < length) {
        const space = lyric.lastIndexOf(" ", end - 1);
        if (space > offset + capacity * 0.45) end = space + 1;
        const cross = marks.find(
          (m) => m.visualAt < end && m.visualAt + m.chord.length > end,
        );
        if (cross && cross.visualAt > offset) end = cross.visualAt;
      }
      const ms = marks
        .filter((m) => m.visualAt >= offset && m.visualAt < end)
        .map((m) => ({
          ...m,
          at: m.at - (spaced.positions[offset] ?? 0),
          x: m.visualAt - offset,
          lane: 0,
        }));
      const chordHeight = ms.length ? size * 1.44 : 0;
      rows.push({
        ...line,
        lyric: lyric.slice(offset, end).trimEnd(),
        positions: spaced.positions.slice(offset, end),
        marks: ms,
        height: chordHeight + size * 1.44,
        lyricOffset: chordHeight,
        instrumental,
        offset,
        wrapped: offset > 0,
      });
      offset = end;
    }
  }
  const pages = [];
  const obstacles = (song.chordStickers || []).map((sticker) => {
    const { width, height } = stickerGeometry(song, sticker);
    return {
      page: sticker.page,
      x: sticker.x,
      y: sticker.y,
      right: sticker.x + width,
      bottom: sticker.y + height,
    };
  });
  let page, col, y;
  function nextPage() {
    page = { columns: Array.from({ length: song.columns }, () => []) };
    pages.push(page);
    col = 0;
    y = margin + (pages.length === 1 ? headerHeight : 0);
  }
  function nextColumn() {
    col++;
    if (col >= song.columns) nextPage();
    else y = margin + (pages.length === 1 ? headerHeight : 0);
  }
  nextPage();
  for (const row of rows) {
    if (row.break) {
      if (row.breakType === "page") nextPage();
      else if (page.columns[col].length) nextColumn();
      continue;
    }
    // A diagram occupies physical page space. Advance the text below it,
    // or into the next column/page when that leaves too little room.
    let attempts = 0;
    while (attempts++ < 200) {
      if (y + row.height > PAGE.height - Math.max(margin, 24)) {
        nextColumn();
        continue;
      }
      const x = margin + col * (width + gap);
      const hit = obstacles.find(
        (box) =>
          box.page === pages.length - 1 &&
          x < box.right &&
          x + width > box.x &&
          y < box.bottom + 3 &&
          y + row.height > box.y - 3,
      );
      if (!hit) break;
      y = Math.max(y, hit.bottom + 3);
    }
    page.columns[col].push({
      ...row,
      x: margin + col * (width + gap),
      y,
      width,
    });
    y += row.height;
  }
  if (refine && !obstacles.length && !rows.some((row) => row.break))
    balance(pages, PAGE.height - Math.max(margin, 24), size);
  const lastStickerPage = Math.max(-1, ...obstacles.map((box) => box.page));
  while (pages.length <= lastStickerPage) nextPage();
  return {
    pages,
    margin,
    size,
    cw,
    width,
    gap,
    titleLines,
    headerHeight,
    header,
    // Continuation rows produced by wrapping a source line.
    wrapped: rows.filter((row) => row.wrapped).length,
  };
}

// Maximize readable type up to 12 pt. A one-page layout that keeps every source line
// intact wins at the largest size, preferring one column on ties. Otherwise the
// two-column layout with the fewest pages, then the fewest broken lines, then
// the largest size; wrapping is accepted when no size can avoid it. Never
// shrink below 8 pt or force excess pages away.
function fitSettings(song) {
  const text = song.text;
  const parsed = parseSong(text);
  let bestTwoColumns;
  for (let fontSize = 12; fontSize >= 8; fontSize -= 0.5) {
    for (const columns of [1, 2]) {
      for (const margin of [10, 9, 8, 7, 6]) {
        const candidate = { ...song, text, fontSize, columns, margin };
        const result = layout(candidate, parsed, false);
        const pages = result.pages.length;
        if (pages === 1 && !result.wrapped)
          return { text, fontSize, columns, margin };
        if (
          columns === 2 &&
          (!bestTwoColumns ||
            pages < bestTwoColumns.pages ||
            (pages === bestTwoColumns.pages &&
              result.wrapped < bestTwoColumns.wrapped))
        )
          bestTwoColumns = {
            text,
            fontSize,
            columns,
            margin,
            pages,
            wrapped: result.wrapped,
          };
      }
    }
  }
  const { pages, wrapped, ...settings } = bestTwoColumns;
  return settings;
}

// External converters may infer column boundaries from Word tables or PDF
// coordinates. Keep the original when reflow costs pages, wraps or type size.
export function fitToPage(song) {
  const fixed = fitSettings(song);
  if (
    !song.inferredColumns ||
    !song.text.includes("{column}") ||
    song.chordStickers?.length ||
    song.text.includes("{new_page}")
  )
    return fixed;
  const text = song.text
    .replace(/^\{column\}$/gm, "")
    .replace(/\n{3,}/g, "\n\n");
  const flowing = fitSettings({ ...song, text });
  const a = layout({ ...song, ...fixed }),
    b = layout({ ...song, ...flowing });
  if (
    b.pages.length > a.pages.length ||
    b.wrapped > a.wrapped ||
    flowing.fontSize < fixed.fontSize
  )
    return fixed;
  if (b.pages.length < a.pages.length || b.wrapped < a.wrapped) return flowing;
  const cuts = stanzaCuts(a);
  // Try a little less type or margin before introducing a new cut.
  // Never go below the original fit, even on a very dense page.
  if (stanzaCuts(b) > cuts) {
    for (
      let fontSize = flowing.fontSize;
      fontSize >= fixed.fontSize;
      fontSize -= 0.5
    ) {
      const option = { ...flowing, fontSize, margin: 6 };
      const trial = layout({ ...song, ...option });
      if (
        trial.pages.length <= a.pages.length &&
        trial.wrapped <= a.wrapped &&
        stanzaCuts(trial) <= cuts &&
        (fontSize > fixed.fontSize || unevenness(trial) < unevenness(a))
      )
        return option;
    }
    return fixed;
  }
  return flowing.fontSize > fixed.fontSize ||
    stanzaCuts(b) < cuts ||
    unevenness(b) < unevenness(a)
    ? flowing
    : fixed;
}
function unevenness(result) {
  return result.pages.reduce((sum, { columns }) => {
    const ends = columns
      .filter((c) => c.length)
      .map((c) => c.at(-1).y + c.at(-1).height);
    return sum + (ends.length === 2 ? Math.abs(ends[0] - ends[1]) : 0);
  }, 0);
}
