// Trained on clean GuitarSet accompaniments by experiments/audio/fit-quality.py.
// See public/licenses/browser-audio.txt for dataset attribution.
function average(head, width, column, start, end) {
  let sum = 0;
  for (let f = start; f < end; f++) sum += head[f * width + column];
  return sum / (end - start);
}

// Work relative to the predicted root so transposing a chord does not change
// the decision. Keep timing, root, bass and the distinction between major and
// minor. Also allow removing a weak seventh. Flag every edit for review.
export function correctQuality(event, heads, chroma, model) {
  const { start, end, state } = event;
  if (
    !model ||
    !chroma ||
    end - start < 12 ||
    event.strongFifth ||
    !/^[A-G][#b]?m?(?:maj7|7)?$/.test(state.label)
  )
    return event;
  const root = (state.array[0] - 1) % 12;
  const notes = Array.from({ length: 12 }, (_, i) => (i + root) % 12);
  const energy = notes.map((i) => average(chroma, 12, i, start, end));
  const peak = Math.max(...energy);
  if (!(peak > 0.01)) return event;
  const features = [1, ...energy, ...energy.map((v) => v / peak)];
  for (let i = 0; i < 6; i++)
    features.push(average(heads[0], 73, 1 + 12 * i + root, start, end));
  for (const note of notes)
    features.push(average(heads[1], 13, 1 + note, start, end));
  for (let h = 2; h < 6; h++) {
    const width = h < 4 ? 4 : 3;
    for (let j = 0; j < width; j++)
      features.push(average(heads[h], width, j, start, end));
  }
  let best = 0,
    total = 0,
    type;
  for (const [name, row] of Object.entries(model)) {
    const score = Math.exp(row.reduce((s, v, i) => s + v * features[i], 0));
    total += score;
    if (score > best) {
      best = score;
      type = name;
    }
  }
  const support = best / total;
  const seventh = state.label.match(/^(.*?)(maj7|7)$/);
  if (seventh) {
    const plain = seventh[1];
    const note = seventh[2] === "maj7" ? 11 : 10;
    if (
      support >= 0.65 &&
      type === (plain.endsWith("m") ? "min" : "maj") &&
      energy[note] < 0.3 * peak
    )
      return {
        ...event,
        review: true,
        state: {
          ...state,
          label: plain,
          rawLabel: state.rawLabel.split(":")[0] + ":" + type,
        },
      };
    return event;
  }
  const minor = state.label.endsWith("m");
  if (
    type === "(1,5)" &&
    support >= 0.8 &&
    energy[7] > 0.25 * peak &&
    Math.max(energy[3], energy[4]) < 0.3 * peak
  )
    return { ...event, strongFifth: true, review: true };
  const suffix = minor
    ? { min7: "7", min9: "9" }
    : { 7: "7", maj7: "maj7", 9: "9", maj9: "maj9" };
  if (support < 0.55 || !Object.hasOwn(suffix, type)) return event;
  const note = type.startsWith("maj") ? 11 : 10;
  if (energy[note] < 0.2 * peak) return event;
  return {
    ...event,
    review: true,
    state: {
      ...state,
      label: state.label + suffix[type],
      rawLabel: state.rawLabel.split(":")[0] + ":" + type,
    },
  };
}
