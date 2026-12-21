import { decode, display, evidence } from "./voicing.mjs";

// A low candidate must persist in one octave. For a suspension require
// independent support for the fifth and the second/fourth, and a weak third.
// Never introduce a seventh from the support for a suspension alone.
export function registerChoice(
  events,
  partials,
  model,
  { strict = false } = {},
) {
  if (events.length !== partials.length)
    throw Error("Misaligned spectral features");
  return events.map((e, i) => {
    const [root, m, b] = decode(e.label);
    const rows = partials[i];
    if (!rows || root < 0 || e.recovered || e.secondListen || b) return null;
    if (
      rows.length !== 12 ||
      rows.some(
        (r) => r.length !== (model.layers[0].w[0].length === 40 ? 28 : 24),
      )
    )
      throw Error("Missing low register");
    const { notes, bass, confidence } = evidence(rows, model.layers, root);
    const low = rows[(root + bass) % 12];
    const presence = Math.max(low[25] ?? 0, low[1], low[9]);
    const reliable =
      confidence >= (strict ? 0.99 : 0.85) &&
      presence >= (strict ? 0.75 : 0.35);
    const inversion = bass && reliable && m & (1 << bass) ? bass : 0;
    const stable = [145, 137, 129, 1169, 1161, 2193].includes(m);
    if (stable) {
      // Sus2 and sus4 are ambiguous under relabeling. Prefer the decoded
      // root. Try a different one only with a corroborating bass.
      for (const shift of !strict && reliable && bass ? [0, bass] : [0]) {
        const note = (d) => notes[(d + shift) % 12];
        const interval = note(2) > note(5) ? 2 : 5;
        const strength = strict ? 1.5 : 0;
        if (
          Math.min(note(0), note(7), note(interval)) < strength ||
          Math.max(note(3), note(4)) >= -strength ||
          note(interval) - Math.max(note(3), note(4)) < 3
        )
          continue;
        if (strict && (m > 145 || bass !== 0 || !reliable)) continue;
        const seventh = m & 1024 && interval === 5 && note(10) > 0;
        const mask = seventh ? 1185 : interval === 2 ? 133 : 161;
        const d = shift ? 0 : reliable && mask & (1 << bass) ? bass : 0;
        const label = display([(root + shift) % 12, mask, d]);
        if (label) return { label, kind: "sus", confidence };
      }
    }
    if (!inversion) return null;
    const label = display([root, m, inversion]);
    return label ? { label, kind: "bass", confidence } : null;
  });
}

// Does a local bass line or resolution corroborate this suggestion?
// Compare with the decoded neighbors only, never with other suggestions.
export function corroborated(events, proposals) {
  if (events.length !== proposals.length) throw Error("Misaligned choices");
  const chords = events.map((e) => decode(e.label));
  const pitch = ([r, , b]) => (r + b) % 12;
  const step = (a, b) => ((b - a + 18) % 12) - 6;
  return proposals.map((p, i) => {
    if (!p) return null;
    const [r, , d] = decode(p.label);
    const left = chords[i - 1],
      right = chords[i + 1];
    if (p.kind === "sus") {
      const resolves = (c) => c?.[0] === r && Boolean(c[1] & 24);
      return resolves(left) || resolves(right) ? p : null;
    }
    if (p.kind !== "bass" || !(left?.[0] >= 0 && right?.[0] >= 0)) return null;
    const low = (r + d) % 12;
    const a = step(pitch(left), low),
      b = step(low, pitch(right));
    const passing = a * b > 0 && Math.max(Math.abs(a), Math.abs(b)) <= 2;
    const pedal = a === 0 && b === 0;
    return passing || pedal ? p : null;
  });
}
