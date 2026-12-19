import { NOTES } from "../music.js";

// LV-Chordia's first output is silence, then six families of 12 roots.
// Compare support over this event only. Never change the decoded sequence.
const qualities = ["", "m", "sus4", "sus2", "dim", "aug"];
export function chordChoices(events, initial, triads, delta) {
  const width = 1 + 12 * qualities.length;
  return events.map((event, i) => {
    const a = Math.round(event.start / delta),
      b = Math.min(Math.round(event.end / delta), triads.length / width);
    const scores = new Float64Array(width - 1);
    for (let f = a; f < b; f++)
      for (let k = 0; k < scores.length; k++)
        scores[k] += triads[f * width + k + 1];
    const ranked = Array.from(scores.keys())
      .filter((k) => b > a && scores[k] / (b - a) >= 0.08)
      .sort((a, b) => scores[b] - scores[a]);
    const options = [
      initial[i].label,
      ...ranked.map((k) => NOTES[k % 12] + qualities[Math.floor(k / 12)]),
    ];
    const alternatives = [...new Set(options)]
      .filter((c) => c !== event.label && c !== "N")
      .slice(0, 2);
    return alternatives.length && event.label !== "N"
      ? { ...event, alternatives }
      : event;
  });
}
