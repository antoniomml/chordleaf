import FFT from "fft.js";

// At 22050 Hz a half-size FFT has Spleeter's original frequency and time
// spacing. Scale the magnitudes to match a 4096-point transform at 44100 Hz.
const size = 2048,
  hop = 512,
  bins = size / 2,
  block = 512,
  plane = block * bins;
export async function separateMono(mix, predict, progress = () => {}) {
  const fft = new FFT(size);
  const window = Float32Array.from(
    { length: size },
    (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size),
  );
  const frame = new Float32Array(size),
    freq = new Float32Array(2 * size),
    inverse = new Float32Array(2 * size);
  const input = new Float32Array(2 * plane),
    spectra = new Float32Array(plane * 2);
  const voice = new Float32Array(mix.length);
  const count = Math.floor((mix.length + bins) / hop) + 1;
  for (let start = 0; start < count; start += block) {
    const frames = Math.min(block, count - start);
    input.fill(0);
    for (let i = 0; i < frames; i++) {
      const off = (start + i) * hop - bins;
      for (let j = 0; j < size; j++) frame[j] = (mix[off + j] ?? 0) * window[j];
      fft.realTransform(freq, frame);
      spectra.set(freq.subarray(0, size), i * size);
      for (let j = 0; j < bins; j++)
        input[i * bins + j] =
          2 * Math.sqrt(freq[2 * j] ** 2 + freq[2 * j + 1] ** 2);
    }
    input.copyWithin(plane, 0, plane);
    const v = await predict("vocals", input),
      a = await predict("accompaniment", input);
    if (v.length !== input.length || a.length !== input.length)
      throw Error("Invalid separation output");
    for (let i = 0; i < frames; i++) {
      const off = (start + i) * hop - bins;
      for (let j = 0; j < bins; j++) {
        const k = i * bins + j;
        let gain = 0;
        for (let c = k; c <= k + plane; c += plane) {
          const power = v[c] ** 2;
          gain += (0.5 * (power + 5e-11)) / (power + a[c] ** 2 + 1e-10);
        }
        if (!Number.isFinite(gain)) throw Error("Invalid separation mask");
        freq[2 * j] = gain * spectra[2 * k];
        freq[2 * j + 1] = gain * spectra[2 * k + 1];
      }
      freq[size] = freq[size + 1] = 0;
      fft.completeSpectrum(freq);
      fft.inverseTransform(inverse, freq);
      // Four overlapping periodic Hann windows sum to 1.5 after squaring.
      for (let j = Math.max(0, -off); j < Math.min(size, mix.length - off); j++)
        voice[off + j] += (inverse[2 * j] * window[j]) / 1.5;
    }
    progress((start + frames) / count);
  }
  // Complementary masks retain the original timing and sum to the input.
  for (let i = 0; i < mix.length; i++) mix[i] -= voice[i];
  return { voice, harmony: mix };
}
