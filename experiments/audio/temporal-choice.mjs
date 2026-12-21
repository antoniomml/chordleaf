import { decode, display, evidence } from "./voicing.mjs";

// A loud passing note must not win solely on the strength of its attack.
// Each third contains a fraction of ALL windows, not just of its section.
export function sustained(row, strict = false) {
  const support = row[29];
  return (
    support >= (strict ? 0.75 : 0.5) &&
    Math.min(row[30], row[31], row[32]) >= (strict ? 0.15 : 0.06) &&
    row[28] + row[35] >= support
  );
}

function measure(rows, model, root) {
  if (
    rows.length !== 12 ||
    rows.some((x) => x.length !== 36) ||
    model.layers[0].w[0].length !== 48
  )
    throw Error("Incomplete temporal evidence");
  return evidence(rows, model.layers, root);
}

export function temporalChoice(events, features, model, strict = false) {
  if (events.length !== features.length)
    throw Error("Misaligned spectral features");
  return events.map((e, i) => {
    const [root, m, d] = decode(e.label);
    const rows = features[i];
    if (!rows || root < 0 || d || e.secondListen || e.recovered) return null;
    const { notes, bass, confidence } = measure(rows, model, root);
    const stable =
      confidence >= (strict ? 0.98 : 0.85) &&
      sustained(rows[(root + bass) % 12], strict);
    const protectedType = [1161, 2193, 1169].includes(m);
    const interval = notes[2] > notes[5] ? 2 : 5;
    const suspension = interval === 2 ? 133 : 161;
    const candidate = display([root, suspension, 0]);
    const weakThird = Math.max(notes[3], notes[4]);
    const agreement = e.alternatives?.includes(candidate);
    const simple = m === 145 || m === 137 || m === 129;
    // Do not infer the seventh from a missing third or remove an existing one.
    if (
      simple &&
      weakThird < 0 &&
      notes[interval] > 0 &&
      notes[interval] - weakThird >= 3 &&
      notes[7] > 0 &&
      notes[0] > 0 &&
      (!strict || agreement || m === 129)
    ) {
      const inverted = stable && suspension & (1 << bass) ? bass : 0;
      return {
        label: display([root, suspension, inverted]),
        kind: "sus",
        confidence,
      };
    }
    if (!stable || !bass || !(m & (1 << bass))) return null;
    if (strict && !e.review && (protectedType || simple)) return null;
    const label = display([root, m, bass]);
    return label ? { label, kind: "bass", confidence } : null;
  });
}

// Control for chords contaminated by an independent melody. Require exactly
// one clear set, including every chord member and no convincing extra pitch.
export function isolatedChoice(events, features, model) {
  if (events.length !== features.length)
    throw Error("Misaligned spectral features");
  return events.map((e, i) => {
    const [root, m, d] = decode(e.label);
    const rows = features[i];
    if (!rows || root < 0 || d || e.secondListen || e.recovered) return null;
    const { notes, bass, confidence } = measure(rows, model, root);
    if (notes.some((v) => Math.abs(v) < 0.75)) return null;
    const mask = notes.reduce(
      (bits, v, k) => (v > 0 ? bits | (1 << k) : bits),
      0,
    );
    if (
      !(mask & (1 << bass)) ||
      confidence < 0.95 ||
      !sustained(rows[(root + bass) % 12])
    )
      return null;
    if (mask === m) {
      if (!bass) return null;
    } else if (![129, 137, 145].includes(m) || ![133, 161].includes(mask))
      return null;
    const label = display([root, mask, bass]);
    return label
      ? { label, kind: m === mask ? "bass" : "sus", confidence }
      : null;
  });
}
