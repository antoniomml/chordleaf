import { chordRE, unresolvedChordRE } from "./music.js";

const notes = {
  DO: "C",
  RE: "D",
  MI: "E",
  FA: "F",
  SOL: "G",
  LA: "A",
  SI: "B",
};
const root = /^(?:Do|DO|Re|RE|Mi|MI|Fa|FA|Sol|SOL|La|LA|Si|SI)/;
const convert = (s) => s.replace(root, (note) => notes[note.toUpperCase()]);

// Convert the root and optional bass only. Preserve extensions and spelling.
export function latinChord(value) {
  if (!root.test(value)) return null;
  const name = value.split("/").map(convert).join("/");
  return chordRE.test(name) ? name : null;
}
export function importedChord(value, latin) {
  const name = value.replace(/[\[\]]/g, "");
  if (latin) {
    const converted = latinChord(name);
    if (converted) return converted;
  }
  return chordRE.test(name) || unresolvedChordRE.test(name) ? name : null;
}

export const separatorRE =
  /^(?:[|:–—−\-]+|\(?(?:[x×]\d{1,2}|\d{1,2}[x×])\)?)$/i;
export function chordRow(items, latin = false) {
  let found = false;
  for (const item of items) {
    for (const word of item.text.match(/\S+/g) ?? []) {
      if (separatorRE.test(word)) continue;
      if (!importedChord(word, latin)) return false;
      found = true;
    }
  }
  return found;
}

// Require corroborating chord rows. A lyric containing "La", "Mi" or
// "Si" in isolation is not evidence that the file uses solfège.
export function usesLatin(lines) {
  let count = 0;
  for (const text of lines) {
    if (!chordRow([{ text }], true)) {
      if (
        progression(text, true) &&
        text.split(/[\s,()]+/).some((t) => latinChord(t))
      )
        return true;
      continue;
    }
    for (const word of text.match(/\S+/g) ?? []) {
      if (!/^(?:La|Mi|Si)$/.test(word) && latinChord(word) && ++count >= 2)
        return true;
    }
  }
  return false;
}

export const sectionRE =
  /^\s*(?:intro|outro|coro|estribillo|chorus|verse|verso|estrofa|puente|bridge|solo|interludio|interlude|instrumental|riff|final|pre-?coro|pre-?chorus)(?:\s*\(?[x×]?\d{1,2}[x×]?\)?)?\s*(?::\s*|(?=\())/iu;
export function progression(line, latin) {
  const prefix = line.match(sectionRE)?.[0];
  const repeated = line.match(/\s+varias veces\s*$/i);
  if ((!prefix && !repeated) || line.includes("[")) return null;
  const start = prefix?.length ?? 0;
  const body = line.slice(start, repeated?.index);
  const list =
    body.startsWith("(") && body.endsWith(")") ? body.slice(1, -1) : body;
  if (!chordRow([{ text: list.replaceAll(",", " ") }], latin)) return null;
  const result = list.replace(/[^\s,]+/g, (token) => {
    const chord = importedChord(token, latin);
    return chord ? `[${chord}]` : token;
  });
  return (
    line.slice(0, start) +
    (body === list ? result : "(" + result + ")") +
    (repeated?.[0] ?? "")
  );
}

// A Word space is usually much narrower than a letter. Approximate a
// formatted chord row in the same units as its verse. Measure each glyph
// once per import, not every prefix of a potentially very long line.
export function wordProjector(measure, tabWidth) {
  const widths = [new Map(), new Map()];
  function positions(text, bold) {
    const cache = widths[Number(bold)];
    const stops = [0];
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === "\t" && tabWidth) {
        stops.push((Math.floor(stops[i] / tabWidth) + 1) * tabWidth);
        continue;
      }
      if (!cache.has(c)) cache.set(c, measure(c, bold));
      stops.push(stops[i] + cache.get(c));
    }
    return stops;
  }
  return (row, verse) => {
    const from = positions(row, true),
      to = positions(verse, false);
    return (index) => {
      const x = from[index];
      if (x >= to.at(-1))
        return verse.length + Math.round((x - to.at(-1)) / measure(" ", false));
      let low = 0,
        high = verse.length;
      while (high - low > 1) {
        const mid = Math.floor((high + low) / 2);
        if (to[mid] <= x) low = mid;
        else high = mid;
      }
      return x - to[low] <= to[high] - x ? low : high;
    };
  };
}
