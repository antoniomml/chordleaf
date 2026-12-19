import languages from "../audio-languages.json" with { type: "json" };
import { audioChunks } from "./chunks.js";

// Avoid a possible instrumental intro. Probe again only on ambiguity.
// For short songs use a full centered window instead of a short outro.
export async function detectSongLanguage(model, audio, chunks) {
  const block = (fraction) => chunks[Math.floor(chunks.length * fraction)];
  const { start, end } = block(1 / 3);
  const scores = await model.languageScores(audio.subarray(start, end));
  const choice = languageChoice(scores);
  if (!choice.uncertain || chunks.length < 2) return choice;
  const later = block(2 / 3);
  let sample = audio.subarray(later.start, later.end);
  if (chunks.length === 2 && later.start === end) {
    const center = Math.floor((start + later.end) / 2);
    const half = 12.5 * 16000;
    sample = audio.subarray(center - half, center + half);
  }
  if (sample.length < 8 * 16000) return choice;
  // Mean logits give both passages equal weight. Keep the warning, as
  // two overlapping windows are not independent confidence estimates.
  const second = new Map(await model.languageScores(sample));
  const combined = scores.map(([code, value]) => [
    code,
    (value + second.get(code)) / 2,
  ]);
  return { ...languageChoice(combined), uncertain: true };
}

export function languageChoice(scores) {
  const ranked = scores.slice().sort((a, b) => b[1] - a[1]);
  const available = ranked.filter(
    ([code, score]) => Object.hasOwn(languages, code) && Number.isFinite(score),
  );
  if (!available.length) throw Error("No language tokens");
  const [code, best] = available[0];
  return {
    code,
    uncertain:
      ranked[0][0] !== code || best - (available[1]?.[1] ?? -Infinity) < 1,
  };
}

export function voiceChunks(audio) {
  const chunks = audioChunks(audio, 16000, { extendTail: true });
  // Digital silence is common at the ends of recordings. Preserve absolute
  // offsets and never gate quiet singing by the average volume of the song.
  return chunks.filter(
    ({ start, end }) =>
      end - start >= 1600 &&
      audio.subarray(start, end).some((v) => Math.abs(v) > 1e-6),
  );
}

// Filtering can remove consonants. Use the original mix for language and
// timing, then give only truncated or looping passages a second chance.
export async function recoverLyrics(model, output, isolated, language) {
  if (!isolated || !(output.partial || output.repeated)) return output;
  try {
    const retry = await model.transcribe(isolated, language);
    if (
      !retry.partial &&
      !retry.repeated &&
      retry.text?.trim() &&
      retry.chunks?.length
    )
      return retry;
  } catch {
    // Keep the first transcript if the optional retry ran out of resources.
  }
  return output;
}
