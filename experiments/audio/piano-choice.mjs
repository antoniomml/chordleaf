import { decode, display, evidence, propose } from "./voicing.mjs";

// Use the register actually heard. No filenames or instrument tags.
export function profile(events, rows) {
  if (rows.length !== events.length)
    throw Error("Misaligned spectral features");
  let low = 0,
    overtones = 0,
    supported = 0,
    rich = 0,
    sounding = 0;
  for (const [i, e] of events.entries()) {
    if (e.label === "N") continue;
    sounding++;
    if (/sus|7|\/|6|9|dim/.test(e.label)) rich++;
    if (!rows[i] || e.recovered || e.secondListen) continue;
    supported++;
    for (const x of rows[i]) {
      low += x[34];
      overtones += x[43];
    }
  }
  return {
    overtones: overtones / Math.max(1, supported),
    low: low / Math.max(1, supported),
    rich: rich / Math.max(1, sounding),
  };
}

export function select(events, rows, models, guard = false) {
  const track = profile(events, rows);
  const lower = track.low >= 0.1;
  // Keep the existing suggestion policy for a guitar-like register.
  if (!lower && !guard)
    return propose(
      events,
      rows.map((x) => x?.map((v) => v.slice(0, 36)) ?? null),
      models.temporal,
    );
  if (lower && track.rich < 0.25) return events.map(() => null);
  const model = lower ? models.harmonic : models.temporal;
  return events.map((e, i) => {
    const [root, m, d] = decode(e.label);
    const full = rows[i];
    if (!full || root < 0 || d || e.secondListen || e.recovered) return null;
    const inputs = lower ? full : full.map((v) => v.slice(0, 36));
    const { notes, bass, confidence } = evidence(inputs, model.layers, root);
    const row = full[(root + bass) % 12],
      base = full[root];
    // Direct and inferred bass estimates compete with evidence for the
    // original root. A pedal or competing low notes call for abstention.
    const direct = row[29],
      virtual = row[42];
    const advantage = Math.max(direct, virtual) - Math.max(base[29], base[42]);
    const steady =
      confidence >= (guard ? 0.97 : 0.82) &&
      advantage > (guard ? 0.35 : 0.1) &&
      Math.max(direct, virtual) >= (guard ? 0.55 : 0.33);
    const q = notes[2] > notes[5] ? 2 : 5;
    const suspension = q === 2 ? 133 : 161;
    const third = Math.max(notes[3], notes[4]);
    if (
      [129, 137, 145].includes(m) &&
      third < 0 &&
      Math.min(notes[0], notes[7], notes[q]) > 0 &&
      notes[q] - third >= (guard ? 5 : 3) &&
      (!guard ||
        (bass === 0 &&
          steadyRoot(full[root], confidence) &&
          (e.review || m === 129)))
    ) {
      const inverted = steady && suspension & (1 << bass) ? bass : 0;
      return {
        label: display([root, suspension, inverted]),
        kind: "sus",
        confidence,
      };
    }
    if (!steady || !bass || !(m & (1 << bass))) return null;
    if (guard && (!e.review || notes[0] < 0 || notes[bass] < 0)) return null;
    const label = display([root, m, bass]);
    return label ? { label, kind: "bass", confidence } : null;
  });
}
function steadyRoot(row, confidence) {
  return confidence >= 0.9 && Math.max(row[29], row[42]) >= 0.55;
}

// One network per track. Only the acoustic profile and the hybrid sequence
// are available. Fallback on sparse evidence should not add a slash chord.
export function routeName({ low, rich, overtones }) {
  if (low >= 0.1 && rich < 0.3) return "skip";
  if (low < 0.15 && overtones >= 0.55) return "harmonic";
  if (low >= 0.15 && low < 0.75) return "guard";
  return "temporal";
}
export function route(events, rows, models) {
  switch (routeName(profile(events, rows))) {
    case "skip":
      return events.map(() => null);
    case "guard":
      return select(events, rows, models, true);
    case "harmonic":
      return propose(events, rows, models.harmonic);
    default:
      return propose(
        events,
        rows.map((x) => x?.map((v) => v.slice(0, 36)) ?? null),
        models.temporal,
      );
  }
}
