// Experiment only. Pool lowest credible peaks over the existing FFT windows.
// Three amplitude thresholds separate weak partials from loud bass attacks.
export function observe(peaks, rows, position) {
  const section = Math.max(0, Math.min(2, Math.floor(3 * position)));
  let faint = false,
    medium = false;
  for (let midi = 28; midi <= 64; midi++) {
    const v = peaks[midi];
    if (v < 0.2) continue;
    const row = rows[midi % 12];
    if (!faint) {
      row[28]++;
      faint = true;
    }
    if (v < 0.35) continue;
    if (!medium) {
      row[29]++;
      row[30 + section]++;
      row[33] += v;
      row[34] += Number(midi < 40);
      medium = true;
    }
    if (v >= 0.55) {
      row[35]++;
      break;
    }
  }
}
