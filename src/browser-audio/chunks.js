export function repetitionStart(tokens) {
  // Sung hallucinations can repeat a complete sentence rather than a few
  // tokens. Require at least eight identical cycles so ordinary chorus
  // repetitions remain untouched.
  for (let size = 1; size <= 32; size++) {
    const repeats = Math.max(8, Math.ceil(24 / size));
    const start = tokens.length - size * repeats;
    if (start < 0) continue;
    let repeating = true;
    for (let i = start; i < tokens.length; i++)
      if (tokens[i] !== tokens[start + ((i - start) % size)]) {
        repeating = false;
        break;
      }
    if (repeating) return { start, keep: size * 2 };
  }
  return null;
}

// Non-overlapping chunks cover the complete file and end near a quiet point,
// without exceeding the model's 30-second context or duplicating lyrics.
export function audioChunks(audio, rate = 16000, { extendTail = false } = {}) {
  const chunks = [];
  let start = 0;
  while (start < audio.length) {
    let end =
      audio.length - start <= (extendTail ? 29 : 25) * rate
        ? audio.length
        : start + 25 * rate;
    if (end < audio.length) {
      let best = Infinity;
      const target = end;
      for (
        let candidate = target - 2 * rate;
        candidate <= target;
        candidate += Math.round(0.05 * rate)
      ) {
        let energy = 0;
        for (let i = candidate - Math.round(0.05 * rate); i < candidate; i++)
          energy += audio[i] ** 2;
        // Prefer the later point for equally quiet windows.
        if (energy <= best) {
          best = energy;
          end = candidate;
        }
      }
    }
    chunks.push({ start, end });
    start = end;
  }
  return chunks;
}
// Automatic language detection can return EOS immediately on instrumentals,
// or only a language prefix. Both represent a valid empty transcript.
export function asrTextTokens(tokens, textMarker) {
  const marker = tokens.indexOf(textMarker);
  return marker < 0 ? tokens : tokens.slice(marker + 1);
}
