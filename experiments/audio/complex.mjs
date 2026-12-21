import { progressionInput, progressionScores } from "./progressions.js";

function probabilities(x) {
  const max = Math.max(...x);
  const v = x.map((a) => Math.exp(a - max));
  const sum = v.reduce((a, b) => a + b, 0);
  return v.map((a) => a / sum);
}
function profile(x) {
  const length = Math.max(1e-8, Math.hypot(...x));
  return x.map((v) => v / length);
}

// Adapt the web pipeline to the two channels from the training archive.
// The low-frequency channel is approximated by LV-Chordia's bass head.
export function browserProfiles(chroma, bass) {
  const n = chroma.length / 12;
  const prior = progressionScores(progressionInput(chroma));
  const sums = new Float64Array((n + 1) * 24);
  for (let f = 0; f < n; f++) {
    const treble = profile(chroma.subarray(f * 12, f * 12 + 12));
    const low = profile(bass.subarray(f * 13 + 1, f * 13 + 13));
    for (let j = 0; j < 24; j++)
      sums[24 * f + 24 + j] =
        sums[24 * f + j] + (j < 12 ? low[j] || 0 : treble[j - 12]);
  }
  function window(a, b, k) {
    const first = Math.max(0, a) * 24 + k,
      last = Math.min(n, b) * 24 + k;
    return profile(
      sums.slice(last, last + 12).map((v, j) => v - sums[first + j]),
    );
  }
  const song = [...window(0, n, 0), ...window(0, n, 12)];
  return prior.map((row, i) => {
    const t = 10 * i;
    const x = new Float64Array(96);
    for (const [j, l, r] of [
      [0, 14, 16],
      [24, 52, 54],
    ]) {
      x.set(window(t - l, t + r, 0), j);
      x.set(window(t - l, t + r, 12), j + 12);
    }
    x.set(song, 48);
    x.set(probabilities(row), 72);
    return x;
  });
}

export function network(model) {
  const k = model.qualities.length;
  const buffers = [96, ...model.layers.map((l) => l.b.length)].map(
    (n) => new Float64Array(n),
  );
  const scores = new Float64Array(12 * k),
    bass = new Float64Array(144);
  return (x) => {
    for (let root = 0; root < 12; root++) {
      for (let offset = 0; offset < 96; offset += 12)
        for (let j = 0; j < 12; j++)
          buffers[0][offset + j] = x[offset + ((j + root) % 12)];
      for (let i = 0; i < model.layers.length; i++) {
        const layer = model.layers[i],
          v = buffers[i],
          z = buffers[i + 1];
        for (let j = 0; j < z.length; j++) {
          const w = layer.w[j];
          let value = layer.b[j];
          for (let d = 0; d < v.length; d++) value += w[d] * v[d];
          z[j] = i === model.layers.length - 1 ? value : Math.max(0, value);
        }
      }
      const last = buffers.at(-1);
      scores.set(last.subarray(0, k), root * k);
      bass.set(last.subarray(k), root * 12);
    }
    const best = scores.indexOf(Math.max(...scores)),
      root = Math.floor(best / k);
    const low = bass.subarray(12 * root, 12 * root + 12);
    return [
      root,
      model.masks[best % k],
      low.indexOf(Math.max(...low)),
      probabilities(scores)[best],
    ];
  };
}
