import { NOTES } from "../../src/music.js";
import { waveTrack } from "../../src/browser-audio/wave.js";
import { progressionInput, progressionScores } from "./progressions.js";

const pattern = /^([A-G][b#]?)(m?)(maj7|7|9|6|add9|maj9|5)?$/;
const argmax = (v) => v.indexOf(Math.max(...v));
const simple = /^[A-G][#b]?m?$/;
export function fusionFeatures(events, chroma, delta, triads) {
  const input = progressionInput(chroma);
  const temporal = progressionScores(input).map((row, i) =>
    input.locals[i].some((v) => v > 0) ? argmax(row) : -1,
  );
  const { path, pitches } = waveTrack(chroma);
  const seen = new Map();
  let extended = 0,
    sounding = 0;
  for (const e of events) {
    if (e.label === "N") continue;
    sounding++;
    extended += Number(!simple.test(e.label));
    seen.set(e.label, (seen.get(e.label) || 0) + 1);
  }
  return events.map((e, i) => {
    const match = pattern.exec(e.label);
    if (!match || e.recovered || e.secondListen || e.end - e.start < 0.65)
      return null;
    const root = NOTES.indexOf(match[1]);
    if (root < 0) return null;
    const original = root + (match[2] ? 12 : 0);
    const a = Math.ceil(e.start / delta),
      b = Math.min(triads.length / 73, Math.ceil(e.end / delta));
    const lv = new Float64Array(24),
      wave = new Float64Array(24),
      net = new Float64Array(24),
      notes = new Float64Array(12);
    for (let f = a; f < b; f++)
      for (let k = 0; k < 24; k++) lv[k] += triads[f * 73 + 1 + k] / (b - a);
    function tally(v, labels, stride) {
      const start = Math.ceil(a / stride),
        end = Math.min(labels.length, Math.ceil(b / stride));
      for (let f = start; f < end; f++) {
        if (labels[f] >= 0) v[labels[f]] += 1 / (end - start);
        if (v === wave)
          for (let j = 0; j < 12; j++)
            notes[j] += pitches[f * 12 + j] / (end - start);
      }
    }
    tally(wave, path, 4);
    tally(net, temporal, 10);
    const candidates = new Set([e.label]);
    for (const k of [
      original,
      (original + 12) % 24,
      argmax(lv),
      argmax(wave),
      argmax(net),
    ]) {
      if (k !== original && lv[k] + wave[k] + net[k] < 0.1) continue;
      candidates.add(NOTES[k % 12] + (k >= 12 ? "m" : ""));
    }
    return [...candidates].map((label) => {
      const [, base, minor, extension] = pattern.exec(label);
      const r = NOTES.indexOf(base),
        k = r + (minor ? 12 : 0);
      const at = (n) => notes[(r + n) % 12];
      const third = minor ? 3 : 4;
      const init = Number(label === e.label),
        ext = Number(!!extension);
      const repeated = seen.get(label) || 0;
      const neighbors =
        Number(events[i - 1]?.label === label) +
        Number(events[i + 1]?.label === label);
      const extra = { 7: 10, maj7: 11, 6: 9, add9: 2, 9: 2, maj9: 11 }[
        extension
      ];
      return {
        label,
        values: [
          init,
          init * (e.confidence ?? 0),
          Number(r === root),
          Number(k === original),
          ext,
          Number(extension === "5"),
          Number(!!minor),
          Number(!!match[3]),
          Number(e.review === true),
          Math.min(4, e.end - e.start),
          extended / sounding,
          (ext * extended) / sounding,
          Math.log1p(repeated),
          repeated / sounding,
          neighbors,
          lv[k],
          wave[k],
          lv[k] * wave[k],
          at(0),
          at(7),
          at(third),
          at(7 - third),
          Math.min(at(0), at(third), at(7)),
          extra ? at(extra) : 0,
          net[k],
          net[k] * lv[k],
          net[k] * wave[k],
        ],
      };
    });
  });
}

// These are ranking margins, not calibrated user-facing probabilities.
export function fusionIndex(event, candidates, model) {
  if (!event.review || event.recovered || event.secondListen || !candidates)
    return 0;
  const scores = candidates.map(({ values }) => {
    const logit = model.weights.reduce(
      (sum, w, k) => sum + w * values[k],
      model.bias,
    );
    return 1 / (1 + Math.exp(-logit));
  });
  const k = argmax(scores);
  return scores[k] >= 0.5 && scores[k] - scores[0] > 0.2 ? k : 0;
}
