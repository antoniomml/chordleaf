import { chordInversions } from "./harmony.js";
import { chordRE, normalizeChord, pc } from "./music.js";
import { assertTextLength } from "./song-state.js";

// Keep timing and the original File out of the serializable song object.
const sessions = new WeakMap();
export function rememberAudioReview(song, review) {
  if (!review?.timeline.length) return;
  const state = {
    file: review.file,
    size: review.timeline.length,
    versions: new Map(),
    undos: [],
  };
  sessions.set(song, state);
  saveReview(song.text, state, review.timeline);
}

export function saveReview(text, state, entries) {
  state.versions.set(text, entries);
  if (state.versions.size > 51)
    state.versions.delete(state.versions.keys().next().value);
  state.text = text;
  state.entries = entries;
}

// Preserve anchors through lyric edits and chord alignment if the chord
// sequence is unchanged. Never guess a time after a structural chord edit.
export function audioReview(song) {
  const state = sessions.get(song);
  if (!state) return;
  if (state.text !== song.text) {
    state.undos.length = 0;
    const known = state.versions.get(song.text);
    if (known) saveReview(song.text, state, known);
    else {
      const lines = song.text.split("\n");
      const tokens = [];
      for (const [line, raw] of lines.entries()) {
        for (const match of raw.matchAll(/\[([^\[\]]+)\]/g))
          if (chordRE.test(match[1]))
            tokens.push({ line, offset: match.index, label: match[1] });
      }
      const before = state.text.split("\n");
      const unchanged =
        state.size === state.entries.length &&
        tokens.length === state.entries.length &&
        tokens.every((token, i) => token.label === state.entries[i].label);
      const entries = state.entries.flatMap((e, i) => {
        if (unchanged) return [{ ...e, ...tokens[i] }];
        return lines[e.line] === before[e.line] ? [e] : [];
      });
      saveReview(song.text, state, entries);
    }
  }
  return state.entries.length ? state : undefined;
}

export function reviewChoices(entry, entries) {
  const [, root, quality] = /^([A-G][#b]?)(.*)$/.exec(
    normalizeChord(entry.label),
  );
  const count = new Map();
  for (const { label } of entries)
    if (label.startsWith(root) && !/[#b♯♭]/.test(label[root.length] || ""))
      count.set(label, (count.get(label) || 0) + 1);
  const related = [...count.keys()].sort((a, b) => count.get(b) - count.get(a));
  const minor = /^m(?!aj)/.test(quality);
  return [
    ...new Set([
      entry.original,
      ...(entry.alternatives || []),
      entry.label.split("/")[0],
      root + (minor ? "m" : ""),
      root + (minor ? "" : "m"),
      ...related,
      root + (minor ? "m7" : "7"),
      root + "maj7",
      root + "sus4",
      root + "5",
    ]),
  ]
    .filter((c) => c && c !== entry.label && chordRE.test(c))
    .slice(0, 5);
}

// Separate manual shortcuts from the recognizer's ranked alternatives.
export function reviewVariants(label, choices) {
  const normalized = normalizeChord(label);
  const match = /^([A-G][#b]?)([^/]*)(?:\/[A-G][#b]?)?$/.exec(normalized);
  if (!match) return [];
  const [, root, quality] = match;
  const key = (value) => {
    const [chord, bass] = normalizeChord(value).split("/");
    return chord + "/" + pc(bass || chord);
  };
  const existing = new Set([label, ...choices].map(key));
  const options = [...chordInversions(label), root + "sus2", root + "sus4"];
  if (quality === "7") options.push(root + "7sus4");
  return options.filter(
    (value) => chordRE.test(value) && !existing.has(key(value)),
  );
}

export function correctAudioChord(state, index, input, all) {
  const label = input.trim();
  const selected = state.entries[index];
  if (
    !selected ||
    !label ||
    label.length > 80 ||
    /[\[\]\r\n]/.test(label) ||
    !chordRE.test(label)
  )
    return;
  const lines = state.text.split("\n");
  let last = -1,
    shift = 0,
    count = 0;
  const entries = state.entries.map((e, i) => {
    if (e.line !== last) {
      last = e.line;
      shift = 0;
    }
    const offset = e.offset + shift;
    if (i !== index && (!all || e.label !== selected.label))
      return shift ? { ...e, offset } : e;
    const line = lines[e.line];
    if (!line.startsWith("[" + e.label + "]", offset))
      throw Error("Stale chord");
    lines[e.line] =
      line.slice(0, offset) +
      "[" +
      label +
      "]" +
      line.slice(offset + e.label.length + 2);
    shift += label.length - e.label.length;
    count++;
    return { ...e, label, offset, review: false };
  });
  const text = lines.join("\n");
  assertTextLength(text);
  return { text, entries, count };
}
