// Procedural accompaniment, without audio, melodies or lyrics from Billboard.
import {
  readFileSync,
  writeFileSync,
  openSync,
  closeSync,
  writeSync,
} from "node:fs";
import { join } from "node:path";
import { registerHooks } from "node:module";
import { classify } from "./complex-adapter.mjs";
import { partialFeatures as original } from "../../src/browser-audio/partials.js";
import { pitchFeatures } from "./voicing.mjs";
const [folder, split] = process.argv.slice(2);
const piano = process.argv[4] === "--piano";
const temporal = piano || process.argv[4] === "--temporal";
const register = temporal || process.argv[4] === "--register";
const partialFeatures = register
  ? await (
      await import("./low-register.mjs")
    ).instrument(piano ? "piano" : temporal)
  : original;
const read = (file) => JSON.parse(readFileSync(file));
const tracks = read(
  join(register ? "artifacts/voicing" : folder, "splits.json"),
)[split];
const rate = 22050;
let seed = { train: 151, dev: 323, test: 949 }[split];
const rand = () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const sine = Float32Array.from({ length: 65536 }, (_, i) =>
  Math.sin((i * Math.PI) / 32768),
);
const pitches = Array.from({ length: 12 }, (_, i) => i);
function sound(pcm, start, end, key, gain, style, voice = false) {
  const hz = 440 * 2 ** ((key - 69 + style.shift + 0.08 * (rand() - 0.5)) / 12);
  for (let k = 1; k <= style.harmonics && k * hz < 6500; k++) {
    let phase = rand() * 65536;
    const step = ((65536 * hz * k) / rate) * (1 + style.stretch * k * k);
    let amp = (gain * (0.6 + rand())) / k ** style.slope;
    const decay = Math.exp((-style.decay * (1 + 0.1 * k)) / rate);
    for (let i = start; i < end; i++) {
      const ramp = Math.min(1, (i - start) / 240, (end - i) / 750);
      pcm[i] += amp * ramp * sine[phase & 65535];
      phase += voice ? step * (1 + 0.012 * sine[(i * 16) & 65535]) : step;
      amp *= decay;
    }
  }
}
function render(chords, training) {
  const length = training
    ? temporal
      ? pick([23100, 31500, 37800])
      : 13230
    : pick([26460, 33075, 39690]);
  const audio = new Float32Array(length * chords.length);
  const style = {
    shift: (rand() - 0.5) * 0.46,
    stretch: rand() * 0.00006,
    harmonics: training
      ? register
        ? pick([2, 4, 6, 9, 12])
        : pick([4, 6, 9])
      : pick([5, 8, 11]),
    slope: 0.85 + rand() * 0.9,
    decay: 0.28 + rand() * 2.2,
  };
  for (const [j, [root, mask, bass]] of chords.entries()) {
    const start = j * length,
      end = start + length;
    const floor =
      register && training
        ? pick([28, 28, 33, 36, 40, 40, 43, 48])
        : pick([40, 40, 40, 43, 48]);
    const low = floor + ((root + bass + 24 - (floor % 12)) % 12);
    if (training && temporal) {
      // A low passing tone can be a chord member. The annotated bass is
      // the underlying part, not the lowest pitch at a single onset.
      const beats = pick([1, 3, 4, 5]);
      const substitute =
        beats === 1 || rand() < 0.2 ? -1 : Math.floor(rand() * beats);
      const volume = 0.28 + 1.25 * rand();
      for (let k = 0; k < beats; k++) {
        const a = start + Math.floor((k * length) / beats);
        const b = start + Math.floor(((k + 1) * length) / beats);
        const other = pick([0, 3, 4, 5, 7, 7, 10, Math.floor(rand() * 12)]);
        const transient = floor + ((root + other + 24 - (floor % 12)) % 12);
        sound(
          audio,
          a,
          b,
          k === substitute ? transient : low,
          volume * (0.75 + 0.5 * rand()),
          style,
        );
      }
      if (rand() < 0.6) {
        const dur = Math.floor(length * (0.12 + rand() * 0.21));
        const a = start + Math.floor(rand() * (length - dur));
        sound(
          audio,
          a,
          a + dur,
          55 + ((root + pick([2, 4, 5, 3]) + 5) % 12),
          0.3 + rand(),
          style,
        );
      }
    } else sound(audio, start, end, low, 0.35 + rand(), style);
    for (const i of pitches) {
      if (!(mask & (1 << i)) || (i === bass && rand() < 0.65)) continue;
      const note = low + ((i - bass + 11) % 12) + 1;
      const key = note + (note <= 62 && rand() < 0.42 ? 12 : 0);
      const delay = Math.floor(rand() * (training ? 1150 : 4400));
      sound(audio, start + delay, end, key, 0.22 + rand(), style);
      if (!training && rand() < 0.5)
        sound(audio, (start + length / 2) | 0, end, key, 0.45, style);
    }
    if (rand() < 0.48)
      sound(
        audio,
        start,
        end,
        58 + Math.floor(rand() * 18),
        rand() * 0.85,
        style,
        true,
      );
  }
  const lag = Math.floor(500 + rand() * 2700),
    echo = rand() * (training ? 0.34 : 0.52);
  let max = 0;
  for (let j = 0; j < audio.length; j++) {
    audio[j] += 0.025 * (rand() - 0.5) + (j >= lag ? echo * audio[j - lag] : 0);
    max = Math.max(max, Math.abs(audio[j]));
  }
  for (let j = 0; j < audio.length; j++) audio[j] *= 0.9 / max;
  return { audio, length };
}
if (split === "train") {
  const pool = tracks.flat(),
    inversions = pool.filter((x) => x[2]),
    suspended = pool.filter((x) => (x[1] & 24) === 0 && x[1] & 36);
  const file = openSync(join(folder, "train.f32"), "wx");
  for (let b = 0; b < (register && !temporal ? 512 : 256); b++) {
    const chords = Array.from({ length: 64 }, () =>
      pick(pick([pool, pool, inversions, suspended])),
    );
    const { audio, length } = render(chords, true);
    const features = partialFeatures(
      audio,
      chords.map((_, j) => ({
        label: "sound",
        start: (j * length) / rate,
        end: ((j + 1) * length) / rate,
      })),
    );
    const block = chords.flatMap(([root, mask, bass], j) =>
      pitches.flatMap((p) => [
        ...pitchFeatures(features[j], p),
        (mask >> ((p - root + 12) % 12)) & 1,
        Number((root + bass) % 12 === p),
      ]),
    );
    writeSync(file, new Float32Array(block));
  }
  closeSync(file);
} else {
  // Capture the same intermediate arrays in this Node process only. Keep
  // research exports and lifetime changes out of the application bundle.
  const url = new URL("../../src/browser-audio/chords.js", import.meta.url);
  const hook = registerHooks({
    load(id, context, next) {
      if (id !== url.href) return next(id, context);
      const source = readFileSync(url, "utf8").replace(
        "const events = decodeChordProbabilities(",
        "capture = { probabilities, chroma }; const events = decodeChordProbabilities(",
      );
      return {
        format: "module",
        shortCircuit: true,
        source: source + "\nexport let capture;\n",
      };
    },
  });
  const engine = await import(url);
  hook.deregister();
  const adapter = read("experiments/audio/models/complex/adapter.json");
  const ort = await import("onnxruntime-web/webgpu");
  ort.env.wasm.numThreads = 1;
  function local(_, file, type) {
    const bytes = readFileSync(join("public/models/lv-chordia-web-v1", file));
    return type
      ? JSON.parse(bytes)
      : bytes.buffer.slice(
          bytes.byteOffset,
          bytes.byteOffset + bytes.byteLength,
        );
  }
  const results = [];
  const previous = register
    ? read(join("artifacts/voicing", split + ".json"))
    : null;
  for (const track of tracks) {
    // Select a contiguous sequence independently of any detector output.
    const n = Math.min(16, track.length);
    const start = Math.floor(rand() * (track.length - n + 1));
    const chords = track.slice(start, start + n);
    const { audio, length } = render(chords, false);
    if (previous) {
      const row = previous[results.length];
      const features = partialFeatures(audio, row.events);
      if (
        JSON.stringify(row.chords) !== JSON.stringify(chords) ||
        row.length !== length ||
        JSON.stringify(row.partials) !==
          JSON.stringify(
            features.map((x) => x?.map((r) => r.slice(0, 24)) ?? null),
          )
      )
        throw Error("Procedural replay drift");
      results.push(features.map((x) => x?.map((r) => r.slice(24)) ?? null));
      continue;
    }
    const t = performance.now();
    const events = await engine.recognizeBrowserChords(
      audio,
      local,
      () => {},
      false,
    );
    const ms = performance.now() - t;
    const { chroma, probabilities } = engine.capture;
    results.push({
      events,
      ms,
      adapter: classify(events, chroma, probabilities, adapter),
      conservative: classify(events, chroma, probabilities, adapter, true),
      partials: partialFeatures(audio, events),
      duration: audio.length / rate,
      length,
      chords,
    });
  }
  writeFileSync(join(folder, split + ".json"), JSON.stringify(results), {
    flag: "wx",
  });
}
