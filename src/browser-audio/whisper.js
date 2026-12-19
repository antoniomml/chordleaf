import {
  env,
  pipeline,
  LogitsProcessor,
  LogitsProcessorList,
} from "@huggingface/transformers";
import { repetitionStart } from "./chunks.js";
import catalog from "./catalog.json" with { type: "json" };
import { MODEL_CACHE } from "./models.js";
import { runtimeURLs } from "./runtime.js";
import { whisperModels } from "./lyric-models.js";

export async function loadBrowserWhisper(model = "whisper") {
  const definition = whisperModels[model];
  if (!definition) throw new Error("Unknown Whisper model");
  const cache = await caches.open(MODEL_CACHE);
  const root = catalog[model][0].url.split("/onnx/")[0];
  const match = async (request) => {
    const path = typeof request === "string" ? request : request.url;
    const file = catalog[model].find((file) => path.endsWith("/" + file.name));
    return file ? cache.match(file.url) : undefined;
  };
  // Only the explicit model download screen can access the network. Missing
  // optional tokenizer files are 404s; missing weights fail locally.
  env.useBrowserCache = false;
  env.useFSCache = false;
  env.useCustomCache = true;
  env.customCache = { match, put: async () => {} };
  env.allowLocalModels = true;
  env.allowRemoteModels = false;
  env.fetch = async (url) =>
    (await match(url)) || new Response(null, { status: 404 });
  env.useWasmCache = false;
  env.backends.onnx.wasm.numThreads = 1;
  env.backends.onnx.wasm.proxy = false;
  env.backends.onnx.wasm.wasmPaths = runtimeURLs;
  const revision = root.split("/").at(-1);
  const transcriber = await pipeline(
    "automatic-speech-recognition",
    definition.repository,
    {
      revision,
      dtype: "q8",
      device: "wasm",
      local_files_only: true,
    },
  );
  // Transformers.js 4.x can reuse the encoder state during generation, but
  // Whisper does not list it among its accepted inputs. Limit this adapter
  // to our own pipeline instance. Keep the public generate path as fallback.
  const network = transcriber.model;
  const reusable =
    typeof network._prepare_encoder_decoder_kwargs_for_generation ===
      "function" && Array.isArray(network.forward_params);
  if (reusable && !network.forward_params.includes("encoder_outputs")) {
    network.forward_params = [...network.forward_params, "encoder_outputs"];
  }
  let sample, state;
  function clear() {
    state?.dispose();
    state = sample = undefined;
  }
  return {
    // Transformers.js currently defaults to English when no language is
    // provided. Probe the start token, before timestamp rules
    // can mask the language logits. No second model or network call.
    async languageScores(audio) {
      clear();
      const { model, processor } = transcriber;
      const config = model.generation_config;
      const { input_features } = await processor(audio);
      let scores;
      class Detect extends LogitsProcessor {
        _call(_, logits) {
          scores = Object.entries(config.lang_to_id).map(([token, id]) => [
            token.slice(2, -2),
            logits.data[id],
          ]);
          return logits;
        }
      }
      const processors = new LogitsProcessorList();
      processors.push(new Detect());
      try {
        if (reusable) {
          try {
            const prepared =
              await model._prepare_encoder_decoder_kwargs_for_generation({
                model_inputs: { input_features },
                generation_config: config,
              });
            state = prepared.encoder_outputs;
            sample = audio;
          } catch (error) {
            console.warn("Encoder reuse unavailable", error);
            clear();
          }
        }
        const ids = await model.generate({
          inputs: input_features,
          ...(state ? { encoder_outputs: state } : {}),
          decoder_input_ids: [config.decoder_start_token_id],
          max_new_tokens: 1,
          return_timestamps: false,
          logits_processor: processors,
        });
        ids.dispose();
        return scores;
      } finally {
        input_features.dispose();
      }
    },
    async transcribe(audio, language) {
      let partial = false;
      let repeated = false;
      // Transformers.js 4.3 Whisper forwards logits processors, but drops
      // custom stopping criteria. Force EOS rather than allowing a sung loop
      // to fill the transcript up to the token limit.
      class LoopLimit extends LogitsProcessor {
        _call(ids, logits) {
          const width = logits.dims.at(-1);
          for (let i = 0; i < ids.length; i++) {
            const loop = repetitionStart(ids[i]);
            if (loop || ids[i].length >= 259) {
              partial = true;
              repeated ||= Boolean(loop);
              logits.data.subarray(i * width, (i + 1) * width).fill(-Infinity);
              const configured =
                transcriber.model.generation_config.eos_token_id;
              const eos = Array.isArray(configured)
                ? configured[0]
                : configured;
              logits.data[i * width + eos] = 0;
            }
          }
          return logits;
        }
      }
      const criteria = new LogitsProcessorList();
      criteria.push(new LoopLimit());
      const reuse =
        state &&
        audio.buffer === sample.buffer &&
        audio.byteOffset === sample.byteOffset &&
        audio.length === sample.length;
      try {
        const output = await transcriber(audio, {
          ...(reuse ? { encoder_outputs: state } : {}),
          return_timestamps: "word",
          task: "transcribe",
          max_new_tokens: 256,
          logits_processor: criteria,
          ...(language !== "auto" ? { language } : {}),
        });
        return { ...output, partial, repeated };
      } finally {
        if (reuse) clear();
      }
    },
    dispose: () => {
      clear();
      return transcriber.dispose();
    },
  };
}
