import model from "./second-listen.json" with { type: "json" };
import { partialFeatures, score } from "./partials.js";
import weights from "./partials.json" with { type: "json" };
import { waveTrack } from "./wave.js";
import { NOTES } from "../music.js";

const parse = /^([A-G][b#]?)(m?)(maj7|7|9|6|add9|5)?$/;
// Recheck the sustain, avoiding note attacks and changes at either edge.
// Use only the signal and predictions, never reference annotations.
export function listenFeatures(audio, events, chroma, delta, track) {
  const { path } = track ?? waveTrack(chroma);
  const seen = new Map();
  let extended = 0,
    sounding = 0;
  for (const e of events) {
    if (e.label === "N") continue;
    sounding++;
    if (!/^[A-G][b#]?m?$/.test(e.label)) extended++;
    seen.set(e.label, (seen.get(e.label) || 0) + 1);
  }
  const clips = events.map((e) => {
    if (!e.review || e.recovered || !parse.test(e.label))
      return { ...e, label: "N" };
    const pad = Math.min(0.35, (e.end - e.start) * 0.15);
    return { ...e, start: e.start + pad, end: e.end - pad };
  });
  const rows = partialFeatures(audio, clips);
  return rows.map((row, i) => {
    if (!row) return null;
    const e = events[i],
      [, name, minor, ext] = parse.exec(e.label);
    const root = NOTES.indexOf(name);
    if (root < 0) return null;
    const p = Array.from({ length: 12 }, (_, k) =>
      score(row[(root + k) % 12], weights),
    );
    const votes = new Float32Array(24);
    let n = 0;
    for (
      let f = Math.ceil(clips[i].start / (4 * delta));
      f < Math.min(path.length, Math.ceil(clips[i].end / (4 * delta)));
      f++
    ) {
      if (path[f] >= 0) {
        votes[path[f]]++;
        n++;
      }
    }
    if (!n) return null;
    const vote = (k) => votes[k] / n;
    const other = votes.indexOf(Math.max(...votes));
    const labels = new Set([
      e.label,
      name,
      name + "m",
      NOTES[other % 12] + (other >= 12 ? "m" : ""),
    ]);
    const features = [];
    for (const label of labels) {
      const [, base, m, extra] = parse.exec(label);
      const r = NOTES.indexOf(base),
        d = (r - root + 12) % 12;
      const at = (k) => p[(k + d) % 12];
      const third = m ? 3 : 4;
      const extension = { 7: 10, maj7: 11, 6: 9, 9: 2, add9: 2 }[extra];
      const extraSupport = extension ? at(extension) : 0;
      const context = Math.log1p(seen.get(label) || 0);
      const initial = Number(label === e.label);
      const freq = extended / sounding;
      features.push({
        label,
        repeats: seen.get(label) || 0,
        extraSupport,
        extendedRatio: freq,
        waveSupport: vote(r + (m ? 12 : 0)),
        triadSupport: Math.min(at(0), at(7), at(third)),
        values: [
          initial,
          initial * (e.confidence ?? 0),
          Number(r === root),
          Number(m === minor),
          Number(!!extra),
          Number(extra === "5"),
          Number(!!ext),
          Number(!!m),
          freq,
          initial * freq,
          Number(!!extra) * freq,
          context,
          context / sounding,
          vote(r),
          vote(r + 12),
          vote(r + (m ? 12 : 0)),
          at(0),
          at(7),
          at(third),
          at(7 - third),
          Math.min(at(0), at(7), at(third)),
          at(10),
          at(11),
          at(2),
          at(9),
          extraSupport,
          Math.min(4, e.end - e.start),
        ],
      });
    }
    return features;
  });
}

function support(values) {
  const logit = values.reduce(
    (sum, value, i) => sum + value * model.weights[i],
    model.bias,
  );
  return 1 / (1 + Math.exp(-logit));
}

// Thresholds are decision margins, not probabilities shown to the user.
// Keep the original in the review choices, even if it is an extended chord.
export function chooseSecond(event, candidates) {
  if (!candidates) return event;
  const [current, ...others] = candidates.map((c) => ({
    ...c,
    score: support(c.values),
  }));
  const best = others.sort((a, b) => b.score - a.score)[0];
  if (!best || best.score <= current.score) return event;
  const { label, repeats, extendedRatio, waveSupport, triadSupport } = best;
  const replace =
    best.score >= 0.55 &&
    best.score - current.score > 0.15 &&
    current.repeats === 1 &&
    (!/^[A-G][b#]?7$/.test(current.label) || current.extraSupport < 0.4) &&
    repeats >= 2 &&
    extendedRatio <= 0.35 &&
    (waveSupport >= 0.5 || triadSupport >= 0.3);
  const selected = replace ? label : event.label;
  const alternatives = [
    ...new Set([replace ? event.label : label, ...(event.alternatives || [])]),
  ]
    .filter((c) => c !== selected)
    .slice(0, 2);
  if (!replace) return { ...event, alternatives };
  return {
    ...event,
    label,
    rawLabel: label.endsWith("m")
      ? label.slice(0, -1) + ":min"
      : label + ":maj",
    review: true,
    alternatives,
    secondListen: true,
  };
}

export function secondListen(audio, events, chroma, delta, track) {
  if (
    !events.some(
      (e) => e.review && parse.test(e.label) && e.end - e.start >= 0.65,
    )
  )
    return events;
  const features = listenFeatures(audio, events, chroma, delta, track);
  return events.map((e, i) => chooseSecond(e, features[i]));
}
