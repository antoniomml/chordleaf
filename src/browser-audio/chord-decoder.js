import { waveTrack, refineWave } from "./wave.js";
import types from "./band-types.json" with { type: "json" };
import notes from "./notes.json" with { type: "json" };
import { noteEvidence, predictNotes, verifyType } from "./note-evidence.js";
import quality from "./quality.json" with { type: "json" };
import { correctQuality } from "./chord-quality.js";
import { refineHarmony } from "./musical-context.js";
export function decodeChordProbabilities(
  probabilities,
  manifest,
  duration,
  chroma,
  qualityModel = quality,
  noteModel = qualityModel === quality ? notes : null,
  bands = noteModel === notes ? types : null,
  wave = bands === types,
) {
  const frames = probabilities[0].length / manifest.sizes[0];
  if (!Number.isInteger(frames) || frames < 1)
    throw new Error("Invalid chord frames");
  const states = manifest.dictionary,
    count = states.length;
  // Every switch has the same penalty. A predecessor is either this state
  // or the previous frame's winner. Store one bit per state and one winner.
  const stride = Math.ceil(count / 32);
  const stays = new Uint32Array(frames * stride);
  const previousBest = new Int16Array(frames);
  // Many dictionary entries share the same bass, triad and extensions.
  // Compute one logarithm per category, not six per candidate chord.
  const offsets = [0];
  for (const size of manifest.sizes) offsets.push(offsets.at(-1) + size);
  const logs = new Float64Array(offsets.at(-1) + 1);
  const indices = states.map(({ array }) =>
    array.map((v, i) => {
      const category = v + (i === 1 ? 1 : 0);
      return category < 0 ? logs.length - 1 : offsets[i] + category;
    }),
  );
  let scores = new Float64Array(count),
    next = new Float64Array(count);
  let bestState = 0;
  for (let frame = 0; frame < frames; frame++) {
    for (let i = 0; i < 6; i++) {
      const size = manifest.sizes[i],
        head = probabilities[i];
      for (let j = 0; j < size; j++) {
        const value = head[frame * size + j];
        if (!Number.isFinite(value) || value < 0)
          throw new Error("Invalid chord probabilities");
        logs[offsets[i] + j] = Math.log(Math.max(value, 1e-30));
      }
    }
    // A clip may start mid-chord. Allow every state at the first frame.
    const transition = scores[bestState] - manifest.transitionPenalty;
    previousBest[frame] = bestState;
    const offset = frame * stride;
    let nextBest = 0;
    for (let state = 0; state < count; state++) {
      const stay = scores[state] > transition;
      if (stay) stays[offset + (state >>> 5)] |= 1 << (state & 31);
      const ix = indices[state];
      // The six heads are fixed. Preserve the order of addition for ties.
      const total =
        logs[ix[0]] +
        logs[ix[1]] +
        logs[ix[2]] +
        logs[ix[3]] +
        logs[ix[4]] +
        logs[ix[5]];
      next[state] = (stay ? scores[state] : transition) + total;
      if (next[state] > next[nextBest]) nextBest = state;
    }
    [scores, next] = [next, scores];
    bestState = nextBest;
  }
  const decoded = new Int16Array(frames);
  decoded[frames - 1] = bestState;
  for (let frame = frames - 1; frame > 0; frame--) {
    const state = decoded[frame];
    const bits = stays[frame * stride + (state >>> 5)];
    decoded[frame - 1] =
      bits & (1 << (state & 31)) ? state : previousBest[frame];
  }
  const delta = manifest.hop / manifest.sampleRate,
    result = [];
  let first = 0;
  for (let frame = 0; frame < frames; frame++) {
    if (frame + 1 < frames && decoded[frame + 1] === decoded[frame]) continue;
    result.push({
      start: first,
      end: frame + 1,
      state: states[decoded[frame]],
    });
    first = frame + 1;
  }
  const events = chroma
    ? refineHarmony(result, probabilities, manifest, chroma, delta)
    : result;
  const evidence =
    noteModel && chroma
      ? predictNotes(
          noteEvidence(events, probabilities, chroma, Boolean(bands)),
          noteModel,
        )
      : [];
  const chords = events.flatMap((original, index) => {
    const guarded = correctQuality(
      original,
      probabilities,
      chroma,
      qualityModel,
    );
    const event = verifyType(guarded, evidence[index], bands);
    const start = Math.min(duration, event.start * delta),
      end = Math.min(duration, event.end * delta);
    if (end <= start) return [];
    const { state, confidence, review } = event;
    const fifth = event.strongFifth;
    return [
      {
        start,
        end,
        label: fifth ? state.label.replace(/m?$/, "5") : state.label,
        rawLabel: state.rawLabel,
        ...(confidence !== undefined ? { confidence, review } : {}),
      },
    ];
  });
  return wave && chroma && chords.length
    ? refineWave(chords, wave.path ? wave : waveTrack(chroma), delta)
    : chords;
}
