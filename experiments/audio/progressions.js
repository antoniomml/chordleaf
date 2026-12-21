import model from "./progressions.json" with { type: "json" };
import { chordOdds } from "../../src/browser-audio/billboard.js";
import { NOTES } from "../../src/music.js";

const hop = 10,
  width = 16,
  stride = width * 12;
const weights = model.weights;
const unit = (x) => {
  const scale = Math.max(1e-8, Math.hypot(...x));
  return x.map((v) => v / scale);
};
function dot(w, v, b) {
  let total = b;
  for (let i = 0; i < w.length; i++) total += w[i] * v[i];
  return total;
}
// One chroma per 232 ms, with a centered 700 ms window.
export function progressionInput(chroma) {
  const frames = chroma.length / 12;
  const sums = new Float64Array(chroma.length + 12);
  for (let f = 0; f < frames; f++) {
    const row = unit(chroma.subarray(12 * f, 12 * f + 12));
    for (let k = 0; k < 12; k++)
      sums[12 * f + 12 + k] = sums[12 * f + k] + row[k];
  }
  const song = unit(sums.slice(-12)),
    locals = [];
  for (let f = 0; f < frames; f += hop) {
    const a = 12 * Math.max(0, f - 14),
      b = 12 * Math.min(frames, f + 16);
    locals.push(unit(sums.slice(b, b + 12).map((v, k) => v - sums[a + k])));
  }
  return { song, locals };
}

// Mirror the PyTorch network. Rotate each root into the same coordinates.
// The song mean and each convolution are independent for each root.
export function progressionScores({ song, locals }) {
  const n = locals.length;
  let h = new Float32Array(n * stride),
    next = new Float32Array(h.length);
  const x = new Float64Array(48);
  const scores = locals.map((local, f) => {
    const odds = chordOdds(local, song);
    const max = Math.max(...odds),
      prob = odds.map((v) => Math.exp(v - max));
    const sum = prob.reduce((a, b) => a + b, 0);
    for (let r = 0; r < 12; r++) {
      for (let k = 0; k < 12; k++) {
        const note = (r + k) % 12;
        x[k] = local[note];
        x[12 + k] = song[note];
        x[24 + 2 * k] = prob[note] / sum;
        x[25 + 2 * k] = prob[note + 12] / sum;
      }
      for (let j = 0; j < width; j++)
        h[f * stride + r * width + j] = Math.max(
          0,
          dot(weights["input.weight"][j], x, weights["input.bias"][j]),
        );
    }
    return odds;
  });
  for (const [i, d] of model.dilations.entries()) {
    const w = weights[`blocks.${i}.weight`],
      b = weights[`blocks.${i}.bias`],
      jump = stride * d;
    for (let off = 0; off < h.length; off += width) {
      if (off >= jump) x.set(h.subarray(off - jump, off - jump + width));
      else x.fill(0, 0, width);
      x.set(h.subarray(off, off + width), width);
      if (off + jump < h.length)
        x.set(h.subarray(off + jump, off + jump + width), 2 * width);
      else x.fill(0, 2 * width);
      for (let j = 0; j < width; j++)
        next[off + j] = h[off + j] + Math.max(0, dot(w[j], x, b[j]));
    }
    [h, next] = [next, h];
  }
  const mean = new Float64Array(stride);
  for (let i = 0; i < h.length; i++) mean[i % stride] += h[i] / n;
  for (let f = 0; f < n; f++) {
    for (let r = 0; r < 12; r++) {
      const off = f * stride + r * width;
      x.set(h.subarray(off, off + width));
      x.set(mean.subarray(r * width, r * width + width), width);
      for (let k = 0; k < 2; k++)
        scores[f][r + 12 * k] += dot(
          weights["output.weight"][k],
          x,
          weights["output.bias"][k],
        );
    }
  }
  return scores;
}

// Reorder existing alternatives only. Never demote an original second-listen label.
export function progressionChoices(
  events,
  input,
  scores,
  delta,
  triads,
  collect,
) {
  const eligible = (e) =>
    e.review &&
    e.label !== "N" &&
    !e.recovered &&
    !e.secondListen &&
    e.alternatives?.length === 2;
  if (!events.some(eligible)) return events;

  return events.map((e) => {
    if (!eligible(e)) return e;
    const a = Math.ceil(e.start / (delta * hop)),
      b = Math.min(scores.length, Math.ceil(e.end / (delta * hop)));
    if (b - a < 3) return e;
    const counts = new Uint32Array(24);
    for (let f = a; f < b; f++) {
      const row = scores[f],
        max = Math.max(...row);
      if (input.locals[f].some((v) => v > 0)) counts[row.indexOf(max)]++;
    }
    const votes = Math.max(...counts),
      k = counts.indexOf(votes);
    const label = NOTES[k % 12] + (k >= 12 ? "m" : "");
    const qualities = ["", "m", "sus4", "sus2", "dim", "aug"];
    const features = e.alternatives.map((c, i) => {
      const [, base, quality] = /^([A-G][#b]?)(.*)$/.exec(c);
      const root = NOTES.indexOf(base);
      const mode = qualities.indexOf(quality);
      const idx = root + 12 * (/^m(?!aj)/.test(quality) ? 1 : 0);
      const start = Math.round(e.start / delta),
        end = Math.min(Math.round(e.end / delta), triads.length / 73);
      let support = 0;
      if (mode >= 0 && root >= 0 && end > start)
        for (let f = start; f < end; f++)
          support += triads[f * 73 + 1 + mode * 12 + root] / (end - start);
      const repeats = events.filter((o) => o.label === c).length;
      return [
        Number(!i),
        support,
        Math.log1p(repeats),
        Number(mode === 0 || mode === 1),
        Number(mode < 0),
        Number(mode === 1),
        counts[idx] / (b - a),
      ];
    });
    collect(e, features);
    if (
      votes < 0.7 * (b - a) ||
      label === e.label ||
      e.alternatives[1] !== label
    )
      return e;
    return { ...e, alternatives: [label, e.alternatives[0]] };
  });
}
