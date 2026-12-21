import layers from "./billboard.json" with { type: "json" };

function normalize(v) {
  const scale = Math.max(1e-8, Math.hypot(...v));
  return v.map((x) => x / scale);
}

function dense(layer, input, output) {
  for (let i = 0; i < output.length; i++) {
    let sum = layer.bias[i];
    const row = layer.weights[i];
    for (let j = 0; j < input.length; j++) sum += row[j] * input[j];
    output[i] = sum;
  }
}

// Compare every root in the same relative coordinates used for training.
// The two scores are log odds against "other root", not confidences.
export function chordOdds(local, song, active, features) {
  const input = new Float64Array(24),
    hidden = new Float64Array(32),
    logits = new Float64Array(3);
  const scores = new Float64Array(24);
  for (let root = 0; root < 12; root++) {
    for (let j = 0; j < 12; j++) {
      input[j] = local[(root + j) % 12];
      input[12 + j] = song[(root + j) % 12];
    }
    dense(layers[0], input, hidden);
    for (let i = 0; i < hidden.length; i++) hidden[i] = Math.max(0, hidden[i]);
    if (root === active) features.push(...hidden);
    dense(layers[1], hidden, logits);
    scores[root] = logits[1] - logits[0];
    scores[root + 12] = logits[2] - logits[0];
  }
  return scores;
}

// During transfer use the detected chord boundaries instead of the fixed
// training windows. Pool unit-length chroma vectors for the event and clip.
export function bandEvidence(chroma) {
  const sums = new Float64Array(chroma.length + 12);
  for (let i = 0; i < chroma.length; i += 12) {
    const row = normalize(chroma.subarray(i, i + 12));
    for (let j = 0; j < 12; j++) sums[i + 12 + j] = sums[i + j] + row[j];
  }
  const song = normalize(sums.slice(-12));
  return (start, end, root) => {
    const a = 12 * start,
      b = 12 * end;
    const local = sums.slice(b, b + 12).map((v, j) => v - sums[a + j]);
    const features = [];
    const odds = chordOdds(normalize(local), song, root, features);
    for (let i = 0; i < 24; i++)
      features.push(
        1 / (1 + Math.exp(-odds[((root + i) % 12) + (i >= 12 ? 12 : 0)])),
      );
    return features;
  };
}
