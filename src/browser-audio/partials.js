import FFT from "fft.js";

// Full-rate 22.05 kHz PCM. Four times the frequency resolution of the
// short tuning FFT. Pool window centers within each detected event.
const size = 8192,
  hop = 2048,
  rate = 22050;
const hann = Float64Array.from(
  { length: size },
  (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size),
);
export function partialFeatures(audio, events) {
  const fft = new FFT(size),
    frame = new Float64Array(size),
    spec = fft.createComplexArray();
  const mag = new Float64Array(1200),
    peaks = new Float64Array(128);
  return events.map(({ start, end, label }) => {
    if (end - start < 0.46 || label === "N") return null;
    const rows = Array.from({ length: 12 }, () => new Float64Array(24));
    const pad = Math.min(size / 2, Math.floor(((end - start) * rate) / 4));
    let frames = 0;
    for (
      let t = Math.round(start * rate) + pad;
      t < Math.min(end * rate, audio.length) - pad;
      t += hop
    ) {
      // Keep short boundary windows out of the in-bounds loop.
      const base = t - size / 2;
      if (base >= 0 && base + size <= audio.length) {
        for (let i = 0; i < size; i++)
          frame[i] = (audio[base + i] || 0) * hann[i];
      } else {
        frame.fill(0);
        const first = Math.max(0, -base);
        const last = Math.min(size, audio.length - base);
        for (let i = first; i < last; i++)
          frame[i] = (audio[base + i] || 0) * hann[i];
      }
      fft.realTransform(spec, frame);
      let max = 0;
      for (let i = 0; i < mag.length; i++) {
        mag[i] = Math.sqrt(spec[i * 2] ** 2 + spec[i * 2 + 1] ** 2);
        if (i > 24) max = Math.max(max, mag[i]);
      }
      if (max < 1e-6) continue;
      peaks.fill(0);
      for (let i = 15; i < mag.length - 1; i++) {
        const m = mag[i],
          a = mag[i - 1],
          b = mag[i + 1];
        if (m < max * 0.012 || m <= a || m < b) continue;
        const bin = i + (0.5 * (a - b)) / (a + b - 2 * m);
        const midi = 69 + 12 * Math.log2((bin * rate) / (440 * size));
        const key = Math.round(midi);
        if (Math.abs(midi - key) < 0.45)
          peaks[key] = Math.max(peaks[key], Math.sqrt(m / max));
      }
      for (let pitch = 0; pitch < 12; pitch++) {
        const row = rows[pitch];
        for (let o = 0; o < 3; o++) {
          const note = 40 + ((pitch + 8) % 12) + 12 * o;
          const v = peaks[note],
            k = 8 * o;
          row[k] += v;
          row[k + 1] += Number(v > 0.3);
          row[k + 2] = Math.max(row[k + 2], v);
          row[k + 3] += Math.min(v, peaks[note + 12]);
          row[k + 4] += Math.min(v, peaks[note + 19]);
          row[k + 5] += Math.min(v, peaks[note + 24]);
          row[k + 6] += Math.min(v, peaks[note - 19]);
          row[k + 7] += Math.min(v, Math.max(peaks[note - 1], peaks[note + 1]));
        }
      }
      frames++;
    }
    if (frames < 2) return null;
    return rows.map((row) =>
      Array.from(row, (v, i) => (i % 8 === 2 ? v : v / frames)),
    );
  });
}

const roots = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
export function score(row, [hidden, out]) {
  let logit = out.b[0];
  for (let i = 0; i < hidden.w.length; i++) {
    const w = hidden.w[i];
    let z = hidden.b[i];
    for (let j = 0; j < w.length; j++) z += w[j] * row[j];
    logit += Math.max(0, z) * out.w[0][i];
  }
  return 1 / (1 + Math.exp(-logit));
}

// A repeated chord elsewhere can support a change but must never override
// the notes at this particular occurrence. Do not edit inversions.
export function refinePartials(events, features, model) {
  const counts = new Map();
  let sounding = 0,
    extended = 0,
    fifths = 0;
  for (const { label } of events) {
    if (label === "N") continue;
    sounding++;
    if (/^[A-G][b#]?5$/.test(label)) fifths++;
    const base = label.split("/")[0];
    if (/^[A-G][b#]?m?(?:maj7|7|9|6|add9)/.test(base)) extended++;
    counts.set(base, (counts.get(base) || 0) + 1);
  }
  const count = (name) => counts.get(name) || 0;
  const simple = extended < 0.4 * sounding;
  return events.map((e, i) => {
    const match = /^([A-G][b#]?)(m?)(maj7|7|5|add9|6)?$/.exec(e.label);
    if (!features[i] || !match) return e;
    const [, name, quality, ext] = match;
    const root = roots.indexOf(name);
    if (root < 0) return e;
    const p = Array.from({ length: 12 }, (_, k) =>
      score(features[i][(k + root) % 12], model),
    );
    const minor = quality === "m",
      third = minor ? 3 : 4;
    function triad(isMinor) {
      return {
        ...e,
        label: name + (isMinor ? "m" : ""),
        rawLabel: name + (isMinor ? ":min" : ":maj"),
        review: true,
      };
    }
    const same = count(name + quality);
    const other = count(name + (minor ? "" : "m"));
    if (ext === "5") {
      const lower = p[3] > p[4];
      if (
        simple &&
        Math.max(same, other) >= 2 &&
        Math.min(same, other) === 0 &&
        p[same ? 4 : 3] > 0.3
      )
        return triad(!same);
      if (
        p[0] > 0.55 &&
        p[7] > 0.6 &&
        Math.max(p[3], p[4]) > 0.8 &&
        Math.min(p[3], p[4]) < 0.2
      )
        return triad(lower);
      return e;
    }
    if (!ext) {
      if (other >= 3 && other >= 3 * same && p[7 - third] > p[third] + 0.25)
        return triad(!minor);
      if (p[0] > 0.6 && p[7] > 0.7 && p[third] < 0.12 && p[7 - third] > 0.9)
        return triad(!minor);
      if (
        (count(name + "5") >= same || fifths >= 0.3 * sounding) &&
        p[0] > 0.85 &&
        p[7] > 0.85 &&
        Math.max(p[3], p[4], p[2], p[5], p[9], p[10], p[11]) < 0.12
      )
        return {
          ...e,
          label: name + "5",
          rawLabel: name + ":(1,5)",
          review: true,
        };
      return e;
    }
    const extra = { 7: 10, maj7: 11, 6: 9, add9: 2 }[ext];
    if (
      simple &&
      same >= 2 &&
      same >= count(e.label) * 1.5 &&
      p[third] > 0.28 &&
      p[extra] < 0.75
    )
      return triad(minor);
    return e;
  });
}
