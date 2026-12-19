import FFT from "fft.js";

// Peak interpolation and tuning histogram used by librosa estimate_tuning.
export function estimateTuning(audio, sampleRate = 22050) {
  return analyzeSpectrum(audio, sampleRate).tuning;
}

// Keep pitch-class evidence for the same 512-sample frames as the neural
// network. Reuse this FFT rather than scanning the recording a second time.
export function analyzeSpectrum(audio, sampleRate = 22050) {
  const chroma = new Float32Array((Math.floor(audio.length / 512) + 1) * 12);
  const size = 2048,
    fft = new FFT(size);
  const frame = new Float64Array(size),
    spectrum = fft.createComplexArray();
  const magnitudes = new Float64Array(size / 2 + 1),
    peaks = [];
  const window = Float64Array.from(
    { length: size },
    (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size),
  );
  const firstPeak = Math.ceil((150 * size) / sampleRate);
  for (let center = 0; center <= audio.length; center += 512) {
    for (let i = 0; i < size; i++) {
      const at = center + i - size / 2;
      frame[i] = (audio[at] || 0) * window[i];
    }
    fft.realTransform(spectrum, frame);
    let maximum = 0;
    for (let i = 0; i < magnitudes.length; i++) {
      magnitudes[i] = Math.sqrt(
        spectrum[2 * i] ** 2 + spectrum[2 * i + 1] ** 2,
      );
      maximum = Math.max(maximum, magnitudes[i]);
    }
    const offset = (center / 512) * 12;
    let strongest = 0;
    for (let i = 1; i < Math.floor((4000 * size) / sampleRate); i++) {
      const left = magnitudes[i - 1],
        middle = magnitudes[i],
        right = magnitudes[i + 1];
      if (middle <= maximum * 0.05 || middle <= left || middle < right)
        continue;
      const curvature = left - 2 * middle + right;
      let shift = curvature ? (0.5 * (left - right)) / curvature : 0;
      if (Math.abs(shift) > 1) shift = 0;
      const frequency = ((i + shift) * sampleRate) / size;
      const note = Math.round(69 + 12 * Math.log2(frequency / 440));
      if (note >= 40 && note <= 78) {
        const bin = offset + (note % 12);
        chroma[bin] += middle ** 0.6;
        strongest = Math.max(strongest, chroma[bin]);
      }
      if (i < firstPeak || middle <= maximum * 0.1) continue;
      peaks.push({
        frequency,
        magnitude: middle + 0.25 * (right - left) * shift,
      });
    }
    if (strongest)
      for (let j = offset; j < offset + 12; j++) chroma[j] /= strongest;
  }
  if (!peaks.length) return { tuning: 0, chroma };
  const sorted = Float64Array.from(peaks, (p) => p.magnitude).sort();
  const median =
    (sorted[Math.floor((sorted.length - 1) / 2)] +
      sorted[Math.floor(sorted.length / 2)]) /
    2;
  const histogram = new Uint32Array(100);
  for (const peak of peaks) {
    if (peak.magnitude < median) continue;
    const pitch = 36 * Math.log2(peak.frequency / 440);
    const residual = pitch - Math.floor(pitch + 0.5);
    histogram[Math.max(0, Math.min(99, Math.floor((residual + 0.5) * 100)))]++;
  }
  let best = 0;
  for (let i = 1; i < 100; i++) if (histogram[i] > histogram[best]) best = i;
  return { tuning: -0.5 + best * 0.01, chroma };
}
