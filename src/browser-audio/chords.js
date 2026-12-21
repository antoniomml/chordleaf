import { secondListen } from "./second-listen.js";
import { recoverChordGaps, waveTrack } from "./wave.js";
import { chordChoices } from "./chord-choices.js";
import weights from "./partials.json" with { type: "json" };
import * as ort from "onnxruntime-web/webgpu";
import { partialFeatures, refinePartials } from "./partials.js";
import { analyzeSpectrum } from "./tuning.js";

import { decodeChordProbabilities } from "./chord-decoder.js";
export { decodeChordProbabilities };

export async function recognizeBrowserChords(
  audio,
  read,
  progress,
  gpu = true,
) {
  const manifest = await read("chords", "manifest.json", "json");
  const duration = audio.length / manifest.sampleRate;
  // The lowest CQT octaves need two seconds for reflection padding. Keep
  // the synthetic tail out of the recurrent networks and exported timeline.
  const minimumSamples = 2 * manifest.sampleRate;
  const frontendAudio =
    audio.length < minimumSamples ? new Float32Array(minimumSamples) : audio;
  if (frontendAudio !== audio) frontendAudio.set(audio);
  const providers = gpu ? ["webgpu", "wasm"] : ["wasm"];
  progress("Preparando los acordes…");
  const bank = new Float32Array(await read("chords", "tuning-kernels.f32"));
  const { tuning, chroma } = analyzeSpectrum(audio);
  const index = Math.max(
    0,
    Math.min(20, Math.floor((tuning + 0.5) / 0.05 + 0.5)),
  );
  const size = manifest.kernelShape.reduce((a, b) => a * b, 1),
    stride = 2 * size + 288;
  const kernel = bank.subarray(index * stride, (index + 1) * stride);
  const frontend = await ort.InferenceSession.create(
    await read("chords", "cqt.onnx"),
    { executionProviders: providers },
  );
  const outputs = await frontend.run({
    audio: new ort.Tensor("float32", frontendAudio, [1, frontendAudio.length]),
    real: new ort.Tensor(
      "float32",
      kernel.subarray(0, size),
      manifest.kernelShape,
    ),
    imag: new ort.Tensor(
      "float32",
      kernel.subarray(size, 2 * size),
      manifest.kernelShape,
    ),
    lengths: new ort.Tensor("float32", kernel.subarray(2 * size), [288]),
  });
  let features = outputs.cqt;
  if (frontendAudio !== audio) {
    const frames = Math.floor(audio.length / manifest.hop) + 1;
    const bins = features.dims[2];
    const values = await features.getData();
    const cropped = new ort.Tensor("float32", values.slice(0, frames * bins), [
      1,
      frames,
      bins,
    ]);
    features.dispose();
    features = cropped;
  }
  await frontend.release();
  const probabilities = [];
  for (let model = 0; model < 5; model++) {
    progress(`Analizando acordes · ${model + 1}/5`, 0.1 + (0.9 * model) / 5);
    const session = await ort.InferenceSession.create(
      await read("chords", `net-${model}.onnx`),
      { executionProviders: providers },
    );
    const prediction = await session.run({ cqt: features });
    for (let head = 0; head < 6; head++) {
      const tensor = prediction[manifest.heads[head]],
        values = await tensor.getData();
      probabilities[head] ||= new Float32Array(values.length);
      for (let i = 0; i < values.length; i++)
        probabilities[head][i] += values[i] / 5;
      tensor.dispose();
    }
    await session.release();
    progress("Analizando acordes…", 0.1 + (0.9 * (model + 1)) / 5);
  }
  features.dispose();
  // One analysis per recording, shared only within this import.
  const track = waveTrack(chroma);
  const events = decodeChordProbabilities(
    probabilities,
    manifest,
    duration,
    chroma,
    undefined,
    undefined,
    undefined,
    track,
  );
  const refined = refinePartials(
    events,
    partialFeatures(audio, events),
    weights,
  );
  const annotated = chordChoices(
    refined,
    events,
    probabilities[0],
    manifest.hop / manifest.sampleRate,
  );
  return recoverChordGaps(
    secondListen(
      audio,
      annotated,
      chroma,
      manifest.hop / manifest.sampleRate,
      track,
    ),
    chroma,
    manifest.hop / manifest.sampleRate,
    track,
  );
}
