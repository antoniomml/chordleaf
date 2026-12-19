import { guitarChord } from "../guitar-chords.js";
import { bandEvidence } from "./billboard.js";
// One vector per sustained chord, in semitones relative to its inferred root.
// Use both the typical energy and how often a note is prominent. A transient
// melody note is weaker evidence than a pitch sustained through the chord.
export function noteEvidence(events, heads, chroma, bands = false) {
  const model = bands ? bandEvidence(chroma) : null;
  const rows = events.map(({ start, end, state }) => {
    const root = (state.array[0] - 1) % 12;
    if (root < 0 || end - start < 8) return null;
    const n = end - start;
    const mean = new Float64Array(12),
      strong = new Float64Array(12),
      peak = new Float64Array(12);
    for (let f = start; f < end; f++) {
      for (let j = 0; j < 12; j++) {
        const v = chroma[f * 12 + ((j + root) % 12)];
        mean[j] += v / n;
        strong[j] += Number(v >= 0.32) / n;
        peak[j] = Math.max(peak[j], v);
      }
    }
    const max = Math.max(...mean);
    if (!(max > 0.01)) return null;
    const features = [...mean, ...mean.map((x) => x / max), ...strong, ...peak];
    const add = (h, width, index) => {
      let total = 0;
      for (let f = start; f < end; f++) total += heads[h][f * width + index];
      features.push(total / n);
    };
    for (let i = 0; i < 6; i++) add(0, 73, 1 + 12 * i + root);
    for (let i = 0; i < 12; i++) add(1, 13, 1 + ((i + root) % 12));
    for (let i = 2; i < 6; i++) {
      const width = i < 4 ? 4 : 3;
      for (let j = 0; j < width; j++) add(i, width, j);
    }

    return features;
  });
  // Pool evidence for the instrumentation of this clip, independent of key.
  const style = new Float64Array(12);
  let count = 0;
  for (const row of rows) {
    if (!row) continue;
    count++;
    for (let j = 0; j < 12; j++) style[j] += row[12 + j];
  }
  for (const row of rows)
    if (row) for (const total of style) row.push(total / count);
  if (model)
    for (const [i, row] of rows.entries()) {
      if (!row) continue;
      const { start, end, state } = events[i];
      row.push(...model(start, end, (state.array[0] - 1) % 12));
    }
  return rows;
}

// Build a readable chord from independent interval estimates. Retain the
// neural root and inversions, and avoid guessing on very short changes.
export function predictNotes(rows, weights) {
  const estimates = rows.map((row) => {
    if (!row) return null;
    return weights.map((w) => {
      let logit = w[0];
      for (let i = 0; i < w.length - 1; i++) logit += row[i] * w[i + 1];
      return 1 / (1 + Math.exp(-logit));
    });
  });
  const sounding = estimates.filter(Boolean);
  const fifths = sounding.filter(
    (p) =>
      p[0] > 0.6 &&
      p[7] > 0.65 &&
      Math.max(p[3], p[4]) < 0.32 &&
      p[2] < 0.4 &&
      p[5] < 0.4,
  );
  const powerStyle =
    fifths.length >= 2 && fifths.length >= 0.25 * sounding.length;
  return rows.map((row, i) =>
    row ? { row, p: estimates[i], powerStyle } : null,
  );
}
export function hybridChord(event, evidence) {
  if (!evidence) return event;
  const { row, p, powerStyle } = evidence;
  const [base, bass] = event.state.label.split("/");
  const degree = event.state.rawLabel.split("/")[1];
  // Third and fifth inversions survive extensions. A bass seventh must
  // never disappear when a chord is simplified by the detector.
  if (bass && !["3", "b3", "5"].includes(degree)) return event;
  const match = /^([A-G][#b]?)(m|maj)?(6|7|9)?$/.exec(base);
  if (!match) return event;
  const [, root, quality, extension] = match;
  const minor = quality === "m";
  let suffix = minor ? "m" : "",
    raw = minor ? "min" : "maj";
  const third = minor ? 3 : 4,
    other = minor ? 4 : 3;
  // Never turn a clear third into an empty fifth on a weak root.
  if (
    !bass &&
    p[0] > 0.64 &&
    p[7] > 0.68 &&
    Math.max(p[3], p[4]) < (powerStyle ? 0.25 : 0.13) &&
    row[19] > 0.28
  ) {
    if (p[2] > 0.63 && row[14] > 0.3) raw = suffix = "sus2";
    else if (p[5] > 0.63 && row[17] > 0.3) raw = suffix = "sus4";
    else if (
      !extension &&
      Math.max(row[15], row[16]) < (powerStyle ? 0.3 : 0.16) &&
      p[2] < 0.3 &&
      p[5] < 0.3 &&
      p[10] < 0.3 &&
      p[11] < 0.3
    ) {
      return event.strongFifth
        ? event
        : { ...event, strongFifth: true, review: true };
    } else return event;
  } else {
    if (event.strongFifth || p[third] < 0.5 || p[other] > 0.45) return event;
    const seventh =
      !minor && p[11] > 0.56 && row[23] > 0.15
        ? "maj7"
        : p[10] > 0.55 && row[22] > 0.15
          ? "7"
          : "";
    const ninth = p[2] > 0.62 && row[14] > 0.28;
    if (seventh) {
      const value = ninth ? seventh.replace("7", "9") : seventh;
      suffix += value;
      raw = minor ? "min" + value : value;
    } else if (p[9] > 0.58 && row[21] > 0.25) {
      suffix += "6";
      raw += "6";
    } else if (ninth) {
      suffix += "add9";
      raw += "(2)";
    } else if (
      extension &&
      (p[10] > 0.2 || p[11] > 0.2 || p[9] > 0.2 || p[2] > 0.2)
    )
      return event;
    if (degree !== "5" && p[7] < 0.22 && row[19] < 0.18 && p[0] > 0.6) {
      suffix += "no5";
      raw = raw.endsWith("(2)") ? raw.replace("(2)", "(2,*5)") : raw + "(*5)";
    }
  }
  if (bass && !suffix.includes("no5") && !suffix.includes("add9")) return event;
  const label = root + suffix + (bass ? "/" + bass : "");
  if (label === event.state.label) return event;
  return {
    ...event,
    strongFifth: false,
    review: true,
    state: {
      ...event.state,
      label,
      rawLabel: root + ":" + raw + (bass ? "/" + degree : ""),
    },
  };
}

// Keep the harmonic family selected by the original detector. Only refine
// colour notes and omissions. Never change the simplified guitar chord.
export function verifyType(corrected, evidence, model) {
  const event = hybridChord(corrected, evidence);
  if (
    !model ||
    !evidence ||
    event.strongFifth ||
    corrected.strongFifth ||
    !/^[A-G][#b]?m?(?:maj7|7|9|maj9|6|add9)?(?:no5)?$/.test(event.state.label)
  )
    return event;
  const { p, row } = evidence;
  const next = p.slice();
  for (const [i, index] of [2, 7, 9, 10, 11].entries()) {
    const w = model[i];
    let score = w[0];
    for (let j = 0; j < row.length; j++) score += w[j + 1] * row[j];
    next[index] = 1 / (1 + Math.exp(-score));
  }
  const candidate = hybridChord(corrected, { ...evidence, p: next });
  if (
    candidate.strongFifth ||
    guitarChord(candidate.state.label) !== guitarChord(event.state.label)
  )
    return event;
  return candidate.state.label === event.state.label
    ? event
    : { ...candidate, review: true };
}
