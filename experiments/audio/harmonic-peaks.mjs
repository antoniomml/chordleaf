import { observe as temporal } from "./temporal-peaks.mjs";

// A low piano string may have a very weak fundamental. Retain the joint
// strength of its 2nd/3rd partials and corroboration by higher partials.
// Do not insert a missing pitch into the spectrum or override temporal votes.
export function observe(peaks, rows, position) {
  temporal(peaks, rows, position);
  let first = false,
    strongest = 0,
    best;
  for (let midi = 24; midi < 48; midi++) {
    const row = rows[midi % 12];
    const k = midi < 36 ? 36 : 39;
    const pair = Math.min(peaks[midi + 12], peaks[midi + 19]);
    const high = Math.min(pair, Math.max(peaks[midi + 24], peaks[midi + 28]));
    const coincident = Math.min(
      peaks[midi],
      Math.max(peaks[midi + 12], peaks[midi + 19]),
    );
    row[k] += pair;
    row[k + 1] += high;
    row[k + 2] += coincident;
    const value = 0.4 * pair + 0.6 * high;
    if (value > 0.28 && !first) {
      row[42]++;
      first = true;
    }
    if (value > strongest) {
      strongest = value;
      best = row;
    }
  }
  if (best) best[43] += strongest;
}
