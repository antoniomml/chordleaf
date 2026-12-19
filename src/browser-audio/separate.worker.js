import * as ort from "onnxruntime-web/webgpu";
import { runtimeURLs } from "./runtime.js";
import { readBrowserModel } from "./models.js";
import { separateDemucs } from "./demucs.js";
import { separateMono } from "./separate.js";

ort.env.wasm.numThreads = 1;
ort.env.wasm.proxy = false;
ort.env.wasm.wasmPaths = runtimeURLs;
const progress = (fraction) => self.postMessage({ fraction });
async function demucs(mono) {
  const session = await ort.InferenceSession.create(
    await readBrowserModel("demucs", "htdemucs.onnx"),
    { executionProviders: ["wasm"] },
  );
  return separateDemucs(
    mono,
    async (samples, frequencies) => {
      const mix = new ort.Tensor("float32", samples, [1, 2, 343980]);
      const spec = new ort.Tensor("float32", frequencies, [1, 4, 2048, 336]);
      let output;
      try {
        output = await session.run({ mix, spec });
        // First stem is vocals. Only retain that half before releasing the tensors.
        const spectrum = (await output.spec_out.getData()).slice(
          0,
          frequencies.length,
        );
        const wave = (await output.wave_out.getData()).slice(0, samples.length);
        return { spectrum, wave };
      } finally {
        mix.dispose();
        spec.dispose();
        for (const tensor of Object.values(output ?? {})) tensor.dispose();
      }
    },
    progress,
  );
}
async function spleeter(mono) {
  const sessions = {};
  for (const name of ["vocals", "accompaniment"]) {
    sessions[name] = await ort.InferenceSession.create(
      await readBrowserModel("separation", name + ".onnx"),
      { executionProviders: ["wasm"] },
    );
  }
  async function predict(name, input) {
    const x = new ort.Tensor("float32", input, [2, 1, 512, 1024]);
    let y;
    try {
      ({ y } = await sessions[name].run({ x }));
      return (await y.getData()).slice();
    } finally {
      x.dispose();
      y?.dispose();
    }
  }
  return separateMono(mono, predict, progress);
}
self.onmessage = async ({ data: { mono, model } }) => {
  try {
    const { voice, harmony } = await (model === "demucs"
      ? demucs(mono)
      : spleeter(mono));
    self.postMessage({ voice, harmony }, [voice.buffer, harmony.buffer]);
  } catch {
    self.postMessage({ failed: true });
  }
};
