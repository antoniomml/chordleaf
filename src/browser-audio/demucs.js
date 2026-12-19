import FFT from "fft.js";

// Fixed dimensions of the two-output HTDemucs export. Audio enters and
// leaves the worker at 22050 Hz. The model uses dual mono at 44100 Hz.
const length = 343980,
  hop = 1024,
  size = 4096,
  bins = 2048,
  frames = 336;
const plane = bins * frames;
const window = Float32Array.from(
  { length: size },
  (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size),
);
// Nonzero taps of a 41-tap half-band FIR (Kaiser beta 5, scipy resample_poly).
const taps = [
  0.31670034568, -0.1009301974, 0.05528828391, -0.03434017988, 0.02202312057,
  -0.01398997324, 0.008556559, -0.00489483434, 0.00250896681, -0.00105145877,
];
const center = 0.500258735298;

function upsample(x) {
  const out = new Float32Array(2 * x.length);
  for (let i = 0; i < x.length; i++) {
    out[2 * i] = 2 * center * x[i];
    let odd = 0;
    for (let j = 0; j < taps.length; j++)
      odd += taps[j] * ((x[i - j] ?? 0) + (x[i + j + 1] ?? 0));
    out[2 * i + 1] = 2 * odd;
  }
  return out;
}

function downsample(x, level, mix) {
  const voice = new Float32Array(mix.length);
  for (let i = 0; i < voice.length; i++) {
    const k = i * 2;
    let sample = x[k] * center;
    for (let j = 0; j < taps.length; j++)
      sample += taps[j] * ((x[k - 2 * j - 1] ?? 0) + (x[k + 2 * j + 1] ?? 0));
    if (!Number.isFinite(sample)) throw Error("Invalid HTDemucs sample");
    voice[i] = sample * level;
    mix[i] -= voice[i];
  }
  return { voice, harmony: mix };
}

async function blockVocals(block, predict) {
  const fft = new FFT(size);
  const frame = new Float32Array(size),
    freq = new Float32Array(2 * size);
  const spec = new Float32Array(4 * plane);
  for (let i = 0; i < frames; i++) {
    const off = i * hop - 1536;
    for (let j = 0; j < size; j++) {
      const k = Math.abs(off + j);
      frame[j] = window[j] * block[k < length ? k : 2 * length - 2 - k];
    }
    fft.realTransform(freq, frame);
    for (let j = 0; j < bins; j++) {
      const k = j * frames + i;
      spec[k] = freq[2 * j] / 64;
      spec[k + plane] = freq[2 * j + 1] / 64;
    }
  }
  spec.copyWithin(2 * plane, 0, 2 * plane);
  const { wave, spectrum } = await predict(block, spec);
  if (wave.length !== 2 * length || spectrum.length !== 4 * plane)
    throw Error("Invalid HTDemucs output");
  const out = new Float32Array(length),
    inverse = new Float32Array(size * 2);
  for (let j = 0; j < length; j++) out[j] = (wave[j] + wave[length + j]) * 0.5;
  for (let i = 0; i < frames; i++) {
    for (let j = 0; j < bins; j++) {
      const k = j * frames + i;
      freq[2 * j] = 32 * (spectrum[k] + spectrum[k + 2 * plane]);
      freq[2 * j + 1] = 32 * (spectrum[k + plane] + spectrum[k + 3 * plane]);
    }
    freq[size] = freq[size + 1] = 0;
    fft.completeSpectrum(freq);
    fft.inverseTransform(inverse, freq);
    const off = i * hop - 1536;
    for (let j = Math.max(0, -off); j < Math.min(size, length - off); j++)
      out[off + j] += (inverse[2 * j] * window[j]) / 1.5;
  }
  return out;
}

export async function separateDemucs(mix, predict, progress = () => {}) {
  const signal = upsample(mix);
  let sum = 0,
    power = 0;
  for (const v of signal) {
    sum += v;
    power += v * v;
  }
  const mean = sum / signal.length,
    level = Math.sqrt(Math.max(0, power / signal.length - mean * mean));
  if (level < 1e-8) {
    progress(1);
    return { voice: new Float32Array(mix.length), harmony: mix };
  }
  for (let i = 0; i < signal.length; i++)
    signal[i] = (signal[i] - mean) / level;
  // With a 75% stride, only two blocks can intersect at each sample.
  const estimates = new Float32Array(signal.length);
  const stride = (length * 3) / 4;
  for (let i = 0; i < signal.length; i += stride) {
    const n = Math.min(length, signal.length - i),
      start = Math.floor((length - n) / 2);
    const block = new Float32Array(length * 2);
    block.set(
      signal.subarray(Math.max(0, i - start), i - start + length),
      Math.max(0, start - i),
    );
    block.copyWithin(length, 0, length);
    const result = await blockVocals(block, predict);
    for (let j = 0; j < n; j++) {
      const weight = Math.min(start + j + 1, length - start - j);
      const previous = i && j < length - stride ? length - stride - j : 0;
      estimates[i + j] =
        (previous * estimates[i + j] + weight * result[j + start]) /
        (weight + previous);
    }
    progress((i + n) / signal.length);
    if (i + n === signal.length) break;
  }
  return downsample(estimates, level, mix);
}
