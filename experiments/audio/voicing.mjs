// Experimental only. Consume the 8192-point partials already computed by
// the web decoder. No extra PCM pass or annotated boundaries at inference.
import { NOTES, chordRE, pc } from "../../src/music.js";

export function pitchFeatures(rows, pitch) {
  // For each possible octave of the candidate, compare sustained peaks
  // below it to its own peak. The first bin of the bottom octave is E2.
  const x = rows[pitch].slice();
  if (x.length === 28 || x.length === 36 || x.length === 44) {
    const temporal = x.length > 28 ? x.splice(28) : null;
    // Pool in ascending pitch order, starting at E1, without moving the
    // existing 24 measurements. Prefixes include all lower octaves.
    let peak = 0,
      persistence = 0,
      mass = 0;
    const target = (pitch + 8) % 12;
    for (let j = 0; j < 48; j++) {
      if (j % 12 === target) x.push(peak, persistence, mass);
      const row = rows[(j + 4) % 12],
        k = j < 12 ? 24 : Math.floor(j / 12) * 8 - 8;
      peak = Math.max(peak, row[k]);
      persistence = Math.max(persistence, row[k + 1]);
      mass += row[k];
    }
    return temporal ? x.concat(temporal) : x;
  }
  for (let octave = 0; octave < 3; octave++) {
    let peak = 0,
      persistence = 0,
      mass = 0;
    const stop = octave * 12 + ((pitch + 8) % 12);
    for (let j = 0; j < stop; j++) {
      const row = rows[(j + 4) % 12],
        k = Math.floor(j / 12) * 8;
      peak = Math.max(peak, row[k]);
      persistence = Math.max(persistence, row[k + 1]);
      mass += row[k];
    }
    x.push(peak, persistence, mass);
  }
  return x;
}

const names = {
  "": 145,
  m: 137,
  7: 1169,
  maj7: 2193,
  m7: 1161,
  sus4: 161,
  sus2: 133,
  "7sus4": 1185,
  "9sus4": 1189,
  6: 657,
  m6: 649,
  9: 1173,
  maj9: 2197,
  m9: 1165,
  add9: 149,
  madd9: 141,
  dim: 73,
  m7b5: 1097,
  dim7: 585,
  aug: 273,
  5: 129,
  11: 1205,
  13: 1717,
  m11: 1197,
  "7#9": 1177,
};
const suffixes = new Map(Object.entries(names).map(([k, v]) => [v, k]));
const sus = [161, 133, 1185, 1189];
export function decode(label) {
  if (label === "N") return [-1, -1, -1];
  const [chord, bass] = label.split("/");
  const [, key, suffix] = /^([A-G][#b]?)(.*)$/.exec(chord);
  const root = pc(key),
    low = bass ? pc(bass) : root;
  const mask = names[suffix.replace(/no5$/, "")];
  if (root < 0 || low < 0 || !mask)
    throw Error("Unsupported benchmark chord: " + label);
  return [
    root,
    suffix.endsWith("no5") ? mask & ~128 : mask,
    (low - root + 12) % 12,
  ];
}
export function display([r, m, b]) {
  if (m === 1) return;
  const suffix =
    suffixes.get(m) ??
    (suffixes.has(m | 128) ? suffixes.get(m | 128) + "no5" : undefined);
  if (!NOTES[r] || suffix === undefined || !NOTES[b]) return;
  const label = NOTES[r] + suffix + (b ? "/" + NOTES[(r + b) % 12] : "");
  if (chordRE.test(label)) return label;
}

// Log likelihood ratio of the incoming/outgoing root movement for a quality
// versus its frequency across the training set. Shrink rare observations.
export function movements(tracks) {
  const count = {};
  for (const track of tracks)
    for (const [i, [r, m]] of track.entries()) {
      if (!suffixes.has(m)) continue;
      for (const dir of [-1, 1]) {
        const other = track[i + dir];
        if (!other) continue;
        const j = (dir > 0 ? 12 : 0) + ((other[0] - r + 12) % 12);
        for (const key of [0, m]) (count[key] ??= Array(24).fill(0))[j]++;
      }
    }
  const total = (a, j) =>
    a.slice(j < 12 ? 0 : 12, j < 12 ? 12 : 24).reduce((x, y) => x + y);
  const result = {};
  for (const [m, c] of Object.entries(count)) {
    result[m] = c.map((n, j) => {
      const p = (count[0][j] + 1) / (total(count[0], j) + 12);
      return Math.log((n + 60 * p) / (total(c, j) + 60) / p);
    });
  }
  return result;
}

// Shared scratch space for one sequence, independent across calls. Preserve
// the exact summation order of pitchFeatures and the dense layers.
export function pooledEvidence(weights) {
  const width = weights[0].w[0].length;
  if (![40, 48, 56].includes(width)) throw Error("Expected register features");
  const x = Array.from({ length: 12 }, () => new Float64Array(width));
  const outputs = weights.map(({ w }) => new Float64Array(w.length));
  return (rows, root) => {
    let peak = 0,
      persistence = 0,
      mass = 0;
    for (let j = 0; j < 48; j++) {
      const p = (j + 4) % 12;
      const octave = Math.floor(j / 12),
        k = octave ? octave * 8 - 8 : 24;
      const offset = 28 + 3 * octave;
      const target = x[p],
        row = rows[p];
      if (!octave) {
        if (row.length !== width - 12) throw Error("Mismatched register width");
        for (let i = 0; i < 28; i++) target[i] = row[i];
        for (let i = 28; i < row.length; i++) target[i + 12] = row[i];
      }
      target[offset] = peak;
      target[offset + 1] = persistence;
      target[offset + 2] = mass;
      peak = Math.max(peak, row[k]);
      persistence = Math.max(persistence, row[k + 1]);
      mass += row[k];
    }
    const notes = [],
      low = [];
    for (let d = 0; d < 12; d++) {
      let input = x[(root + d) % 12];
      for (let layer = 0; layer < weights.length; layer++) {
        const { w, b } = weights[layer],
          output = outputs[layer];
        for (let j = 0; j < w.length; j++) {
          const coeff = w[j];
          let z = b[j];
          for (let k = 0; k < input.length; k++) z += input[k] * coeff[k];
          output[j] = w.length === 2 ? z : Math.max(0, z);
        }
        input = output;
      }
      notes.push(input[0]);
      low.push(input[1]);
    }
    return summarize(notes, low);
  };
}

export function evidence(rows, weights, root) {
  const notes = [],
    low = [];
  for (let d = 0; d < 12; d++) {
    let x = pitchFeatures(rows, (root + d) % 12);
    for (const { w, b } of weights) {
      const y = [];
      for (let j = 0; j < w.length; j++) {
        let z = b[j];
        for (let k = 0; k < x.length; k++) z += x[k] * w[j][k];
        y.push(w.length === 2 ? z : Math.max(0, z));
      }
      x = y;
    }
    notes.push(x[0]);
    low.push(x[1]);
  }
  return summarize(notes, low);
}

function summarize(notes, low) {
  const max = Math.max(...low),
    sum = low.reduce((a, v) => a + Math.exp(v - max), 0);
  return { notes, bass: low.indexOf(max), confidence: 1 / sum };
}

// Signed evidence per added/removed pitch, clipping outliers.
function support(a, b, notes) {
  let score = 0,
    n = 0;
  for (let j = 0; j < 12; j++) {
    const change = ((b >> j) & 1) - ((a >> j) & 1);
    if (change) {
      score += change * Math.max(-5, Math.min(5, notes[j]));
      n++;
    }
  }
  return n ? score / n : 0;
}
export function propose(
  events,
  partials,
  model,
  { history, context = true, threshold = 0.9, margin = 2 } = {},
) {
  if (events.length !== partials.length)
    throw Error("Misaligned spectral features");
  const chords = events.map((e) => decode(e.label));
  const pooled = model.pooled ? pooledEvidence(model.layers) : null;
  return events.map((e, i) => {
    const [r, m, b] = chords[i];
    if (r < 0 || !partials[i] || e.recovered || e.secondListen) return null;
    const { notes, bass, confidence } = pooled
      ? pooled(partials[i], r)
      : evidence(partials[i], model.layers, r);
    function prior(mask) {
      let sum = 0;
      if (context)
        for (const dir of [-1, 1]) {
          const next = chords[i + dir]?.[0];
          if (next >= 0)
            sum +=
              model.transitions[mask]?.[
                (dir > 0 ? 12 : 0) + ((next - r + 12) % 12)
              ] ?? 0;
        }
      return sum;
    }
    const original = prior(m);
    const score = (q) => support(m, q, notes) + 0.5 * (prior(q) - original);
    // Historical adapter is an optional comparator. No changes without
    // acoustic corroboration. Respect existing slash chords and suspensions.
    let mask = m;
    const adapter = history?.get(Math.ceil(e.start / (512 / 22050)));
    if (
      adapter &&
      !sus.includes(m) &&
      !b &&
      support(m, adapter[2], notes) > 0 &&
      score(adapter[2]) > 0
    )
      mask = adapter[2];
    let best = margin;
    if (!sus.includes(m) && m & 128) {
      for (const q of sus) {
        const value = score(q);
        if (
          value > best &&
          notes[q === 133 ? 2 : 5] > 0 &&
          Math.max(notes[3], notes[4]) < 0 &&
          q & (1 << b)
        ) {
          mask = q;
          best = value;
        }
      }
    }
    const low = !b && confidence >= threshold && mask & (1 << bass) ? bass : b;
    if (mask === m && low === b) return null;
    const label = display([r, mask, low]);
    return label
      ? {
          label,
          confidence,
          kind: mask === m ? "bass" : sus.includes(mask) ? "sus" : "quality",
        }
      : null;
  });
}

export function vetoContradictions(events, partials, model, strict) {
  if (events.length !== partials.length)
    throw Error("Misaligned spectral features");
  // Separate veto-only experiment. Never let the synthetic model introduce
  // a new bass or quality here. Abstain on strong contrary pitch evidence.
  const indices = new Map(
    events.map((e, i) => [Math.ceil(e.start / (512 / 22050)), i]),
  );
  return strict.map(([a, r, m, b]) => {
    const i = indices.get(a),
      rows = partials[i];
    const [root, base, low] = decode(events[i].label);
    if (root !== r) throw Error("Adapter root mismatch");
    if (rows && (m !== base || low !== b)) {
      const v = evidence(rows, model.layers, r);
      if (
        support(base, m, v.notes) < -2 ||
        (b !== low && v.bass !== b && v.confidence >= 0.9)
      )
        return [a, r, base, low];
    }
    return [a, r, m, b];
  });
}
