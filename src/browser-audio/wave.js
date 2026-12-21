import model from "./wave.json" with { type: "json" };
const names = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const sigmoid = (x) => 1 / (1 + Math.exp(-x));
const stride = 4;
// Analyze one FFT window per 2048 PCM samples. Share a pitch-relative
// network across the twelve notes. No probabilities from other models.
export function pitchNetwork() {
  const buffers = [12, 32, 16, 4].map((n) => new Float64Array(n));
  return (chroma, offset, out) => {
    for (let root = 0; root < 12; root++) {
      for (let j = 0; j < 12; j++)
        buffers[0][j] = chroma[offset + ((j + root) % 12)];
      for (let l = 0; l < 3; l++) {
        const layer = model.layers[l],
          x = buffers[l],
          y = buffers[l + 1];
        for (let i = 0; i < y.length; i++) {
          let sum = layer.b[i];
          const row = layer.w[i];
          for (let j = 0; j < x.length; j++) sum += row[j] * x[j];
          y[i] = l === 2 ? sum : Math.max(0, sum);
        }
      }
      for (let h = 0; h < 4; h++) out[12 * h + root] = sigmoid(buffers[3][h]);
    }
  };
}
const transitions = Array.from({ length: 24 }, (_, i) =>
  Array.from({ length: 24 }, (_, j) =>
    i === j
      ? 0
      : -7 +
        0.65 *
          model.changes[Math.floor(i / 12)][
            12 * Math.floor(j / 12) + ((j - i + 24) % 12)
          ],
  ),
);
function emissions(out, scores) {
  for (let k = 0; k < 24; k++) {
    const root = k % 12;
    const third = (root + (k < 12 ? 4 : 3)) % 12;
    scores[k] =
      Math.log(0.04 + out[24 + k]) +
      0.5 * Math.log(0.05 + out[12 + root]) +
      0.65 * (out[root] + out[third] + out[(root + 7) % 12]);
  }
}
// Viterbi over both qualities in every key. Reset at silent windows.
export function waveTrack(chroma) {
  const n = Math.ceil(chroma.length / (12 * stride));
  const pitches = new Float32Array(n * 12),
    path = new Int8Array(n).fill(-1);
  const back = new Uint8Array(24 * n),
    run = pitchNetwork(),
    out = new Float64Array(48);
  let prev = new Float64Array(24),
    next = new Float64Array(24);
  for (let i = 0; i < n; i++) {
    const offset = i * 12 * stride;
    if (!chroma.subarray(offset, offset + 12).some((v) => v > 0)) continue;
    run(chroma, offset, out);
    pitches.set(out.subarray(0, 12), i * 12);
    emissions(out, next);
    let best = 0;
    for (let j = 0; j < 24; j++) {
      if (i && path[i - 1] >= 0) {
        let from = j,
          score = prev[j];
        for (let k = 0; k < 24; k++) {
          const s = prev[k] + transitions[k][j];
          if (s > score) {
            from = k;
            score = s;
          }
        }
        next[j] += score;
        back[i * 24 + j] = from;
      }
      if (next[j] > next[best]) best = j;
    }
    path[i] = best;
    [prev, next] = [next, prev];
  }
  for (let i = n - 2; i >= 0; i--)
    if (path[i] >= 0 && path[i + 1] >= 0)
      path[i] = back[(i + 1) * 24 + path[i + 1]];
  return { pitches, path };
}
export function waveEvents(track, delta, duration) {
  const events = [];
  const { path } = track;
  let start = 0;
  for (let i = 0; i < path.length; i++) {
    const k = path[i];
    if (k === path[i + 1]) continue;
    const end =
      i === path.length - 1
        ? duration
        : Math.min(duration, (i + 0.5) * stride * delta);
    const label = k < 0 ? "N" : names[k % 12] + (k >= 12 ? "m" : "");
    const rawLabel = k < 0 ? "N" : names[k % 12] + (k >= 12 ? ":min" : ":maj");
    if (end > start) events.push({ start, end, label, rawLabel });
    start = end;
  }
  return events;
}
export function refineWave(events, track, delta) {
  const sounding = events.filter((e) => e.label !== "N");
  const plain = /^[A-G][b#]?m?(?:\/[A-G][b#]?)?$/;
  const triads = sounding.filter((e) => plain.test(e.label));
  const known = new Set(triads.map((e) => e.label.split("/")[0]));
  const simple = triads.length >= 12 && triads.length >= 0.6 * sounding.length;
  return events.map((event) => {
    const match = /^([A-G][b#]?)(m?)(maj7|7|9|6|add9|maj9|5)?(no5)?$/.exec(
      event.label,
    );
    if (!match) return event;
    const root = names.indexOf(match[1]);
    if (root < 0) return event;
    const a = Math.ceil(event.start / (delta * stride)),
      b = Math.min(track.path.length, Math.ceil(event.end / (delta * stride)));
    if (b - a < 5) return event;
    const p = new Float64Array(12),
      votes = new Uint32Array(24);
    for (let i = a; i < b; i++) {
      if (track.path[i] < 0) continue;
      votes[track.path[i]]++;
      for (let j = 0; j < 12; j++)
        p[j] += track.pitches[i * 12 + ((j + root) % 12)] / (b - a);
    }
    const minor = match[2] === "m",
      third = minor ? 3 : 4;
    const support = votes[root + (minor ? 12 : 0)] / (b - a);
    const ext = match[3];
    function triad(isMinor) {
      return {
        ...event,
        label: match[1] + (isMinor ? "m" : ""),
        rawLabel: match[1] + (isMinor ? ":min" : ":maj"),
        review: true,
      };
    }
    if (ext === "5") {
      const isMinor = votes[root + 12] > votes[root];
      if (
        simple &&
        votes[root + (isMinor ? 12 : 0)] / (b - a) > 0.7 &&
        p[isMinor ? 3 : 4] > 0.38
      )
        return triad(isMinor);
      return event;
    }
    if (
      event.review &&
      !ext &&
      !match[4] &&
      votes[root + (minor ? 0 : 12)] / (b - a) > 0.8 &&
      p[third] < 0.25 &&
      p[7 - third] > 0.6
    )
      return triad(!minor);
    // A melody can mask colour tones. Only strip one when the base triad
    // is independently present elsewhere or the first pass marked a doubt.
    if (!ext && !match[4]) return event;
    if (!event.review && !known.has(match[1] + match[2])) return event;
    if (!simple || support < 0.5 || p[third] < 0.32 || p[0] < 0.35)
      return event;
    if ((ext === "9" || ext === "maj9") && p[ext === "9" ? 10 : 11] >= 0.34)
      return event;
    const extra = { 7: 10, maj7: 11, 6: 9, 9: 2, maj9: 2, add9: 2 }[ext];
    if (
      (ext || match[4]) &&
      (!match[4] || p[7] > 0.48) &&
      (!ext || p[extra] < 0.34)
    )
      return triad(minor);
    return event;
  });
}

// A long "no chord" span can also mean the primary detector lost the
// accompaniment. Require repeated changes with evidence for all three notes.
// Keep the original boundaries and leave unsupported portions unlabelled.
export function recoverChordGaps(events, chroma, delta, sharedTrack) {
  // Do not attempt to harmonize speech before or after a performance.
  const gap = (e, i) =>
    i > 0 && i < events.length - 1 && e.label === "N" && e.end - e.start >= 12;
  if (!events.some(gap) || !events.some((e) => e.label !== "N")) return events;
  const track = sharedTrack ?? waveTrack(chroma);
  const frame = stride * delta;
  const candidates = waveEvents(track, delta, events.at(-1).end).filter((e) => {
    if (e.label === "N" || e.end - e.start < 0.65) return false;
    const a = Math.ceil(e.start / frame),
      b = Math.min(track.path.length, Math.ceil(e.end / frame));
    let support = 0;
    for (let i = a; i < b; i++) {
      const k = track.path[i];
      if (k < 0) continue;
      const pitch = (d) => track.pitches[i * 12 + ((k + d) % 12)];
      support += Math.min(pitch(0), pitch(k >= 12 ? 3 : 4), pitch(7));
    }
    return support >= 0.25 * (b - a);
  });
  return events.flatMap((e, index) => {
    if (!gap(e, index)) return [e];
    const local = candidates.filter(
      (c) => c.start >= e.start && c.end <= e.end,
    );
    const result = [];
    let cursor = e.start;
    for (const c of local) {
      const counts = new Map();
      for (const other of local) {
        if (Math.abs(c.start - other.start) > 10) continue;
        counts.set(other.label, (counts.get(other.label) || 0) + 1);
      }
      const repeated = [...counts.values()].filter((n) => n >= 2);
      if (
        counts.get(c.label) < 2 ||
        repeated.length < 2 ||
        repeated.reduce((a, b) => a + b, 0) < 5
      )
        continue;
      if (c.start > cursor) result.push({ ...e, start: cursor, end: c.start });
      result.push({ ...c, review: true, recovered: true });
      cursor = c.end;
    }
    if (cursor < e.end) result.push({ ...e, start: cursor });
    return result;
  });
}
