import { NOTES } from "../../src/music.js";

const intervals = [
  "1",
  "b2",
  "2",
  "b3",
  "3",
  "4",
  "b5",
  "5",
  "b6",
  "6",
  "b7",
  "7",
];
function predict(layers, features) {
  let x = features;
  for (const { w, b } of layers) {
    if (w[0].length !== x.length) throw Error("Unexpected adapter input");
    const y = new Float64Array(b.length);
    for (let i = 0; i < y.length; i++) {
      let sum = b[i];
      for (let j = 0; j < x.length; j++) sum += w[i][j] * x[j];
      y[i] = w === layers.at(-1).w ? sum : Math.max(0, sum);
    }
    x = y;
  }
  return x;
}
function choose(scores, threshold, fallback) {
  const best = Math.max(...scores);
  let denom = 0;
  for (const x of scores) denom += Math.exp(x - best);
  return 1 / denom > threshold ? scores.indexOf(best) : fallback;
}

// Experimental analysis only. Results are aligned with the input events.
// The editor continues to use its original labels.
export function classify(events, chroma, heads, model, conservative = false) {
  const { masks, lookup, layers } = model;
  const K = masks.length;
  const delta = 512 / 22050;
  const freq = new Map(),
    types = new Map();
  let total = 0;
  const chords = events.map((e) => {
    if (e.label === "N") return null;
    const [base, slash = "1"] = e.rawLabel.split("/");
    const [name, quality] = base.split(":");
    const root = NOTES.indexOf(name),
      bass = intervals.indexOf(slash);
    const mask = /^[A-G][#b]?5$/.test(e.label)
      ? 129
      : (lookup[quality] ?? masks[model.qualities?.indexOf(quality)]);
    if (root < 0 || bass < 0 || !mask)
      throw Error("Unknown chord " + e.rawLabel);
    freq.set(e.label, (freq.get(e.label) || 0) + 1);
    types.set(mask, (types.get(mask) || 0) + 1);
    total++;
    return [root, mask, bass];
  });
  return events.flatMap((e, i) => {
    const a = Math.ceil(e.start / delta),
      b = Math.ceil(e.end / delta);
    if (!chords[i] || b - a < 15 || e.recovered || a >= heads[0].length / 73)
      return [];
    const [root, mask, bass] = chords[i],
      count = freq.get(e.label);
    const x = [
      e.confidence ?? 0,
      Number(!!e.review),
      Math.min(5, e.end - e.start),
      Math.log1p(count),
      count / total,
    ];
    x.push(
      ...masks.map((m) => (types.get(m) || 0) / total),
      ...masks.map((m) => Number(m === mask)),
    );
    for (let j = 0; j < 12; j++) x.push(Number(bass === j));
    for (const [h, head] of heads.entries()) {
      const width = [73, 13, 4, 4, 3, 3][h];
      const end = Math.min(b, head.length / width);
      for (let j = h < 2 ? 1 : 0; j < width; j++) {
        const k =
          h >= 2 ? j : j + root - (((j - 1) % 12) + root >= 12 ? 12 : 0);
        let sum = 0;
        for (let f = a; f < end; f++) sum += head[f * width + k];
        x.push(sum / (end - a));
      }
    }
    const means = [],
      quantiles = [];
    const v = new Float32Array(Math.min(b, chroma.length / 12) - a);
    for (let j = 0; j < 12; j++) {
      let sum = 0;
      const pitch = (j + root) % 12;
      for (let k = 0; k < v.length; k++) {
        v[k] = chroma[12 * (a + k) + pitch];
        sum += v[k];
      }
      means.push(sum / v.length);
      v.sort();
      const pos = 0.2 * (v.length - 1),
        lo = Math.floor(pos);
      quantiles.push(v[lo] + (pos - lo) * (v[Math.ceil(pos)] - v[lo]));
    }
    x.push(...means, ...quantiles);
    const scores = predict(layers, x);
    const q = choose(scores.slice(0, K + 1), conservative ? 0.8 : 0.6, K);
    const d = choose(scores.slice(K + 1), 0.7, bass);
    if (conservative) {
      if (bass || e.secondListen || masks.slice(5, 9).includes(mask))
        return [[a, root, mask, bass]];
      const quality = masks[q] ?? mask;
      return [[a, root, quality, quality & (1 << d) ? d : bass]];
    }
    return [[a, root, masks[q] ?? mask, d]];
  });
}
