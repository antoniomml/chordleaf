// These are relative musical cues, not calibrated posterior probabilities.
// All time indices in this module are analysis frames.
const rootOf = (triad) => (triad ? (triad - 1) % 12 : -1);
const clamp = (x) => Math.max(0, Math.min(1, x));

export function tonalCenter(histogram) {
  // Krumhansl–Kessler major and minor pitch-class profiles.
  const profiles = [
    [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
    [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
  ];
  const candidates = [];
  const meanPitch = histogram.reduce((a, b) => a + b, 0) / 12;
  const centered = histogram.map((x) => x - meanPitch);
  const length = Math.hypot(...centered);
  if (!length) return null;
  for (const [minor, profile] of profiles.entries()) {
    const mean = profile.reduce((a, b) => a + b, 0) / 12;
    const weight = profile.map((x) => x - mean);
    for (let root = 0; root < 12; root++) {
      const score =
        weight.reduce((s, w, j) => s + w * centered[(j + root) % 12], 0) /
        (Math.hypot(...weight) * length);
      candidates.push({ root, minor: Boolean(minor), score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const first = candidates[0];
  return first.score < 0.5
    ? null
    : { ...first, strength: clamp((first.score - candidates[1].score) * 6) };
}

// Periodic accents in pitch-class energy. Require multiple cycles and a
// distinct phase before using the beat grid. Leave free-time passages alone.
export function beatGrid(chroma, delta) {
  const n = chroma.length / 12;
  if (n * delta < 5) return null;
  const flux = new Float32Array(n);
  for (let i = 1; i < n; i++)
    for (let j = 0; j < 12; j++)
      flux[i] += Math.max(0, chroma[i * 12 + j] - chroma[(i - 1) * 12 + j]);
  const avg = flux.reduce((a, b) => a + b, 0) / n;
  if (!avg) return null;
  let best = 0,
    period = 0;
  for (
    let lag = Math.ceil(60 / 185 / delta);
    lag <= Math.min(n / 6, 60 / 62 / delta);
    lag++
  ) {
    let dot = 0,
      energy = 0;
    for (let i = lag; i < n; i++) {
      const x = flux[i] - avg,
        y = flux[i - lag] - avg;
      dot += x * y;
      energy += x * x + y * y;
    }
    const score = energy ? (2 * dot) / energy : 0;
    if (score > best) {
      best = score;
      period = lag;
    }
  }
  if (best < 0.09) return null;
  // Refine the integer lag: rounding a tempo to a whole frame accumulates
  // substantial drift over a song. Fit the phase at the strongest frequency.
  let strength = 0,
    phase = 0,
    step = 0;
  for (let q = -10; q <= 10; q++) {
    const p = period + q / 20;
    let x = 0,
      y = 0;
    for (let i = 0; i < n; i++) {
      const angle = (2 * Math.PI * i) / p;
      x += flux[i] * Math.cos(angle);
      y += flux[i] * Math.sin(angle);
    }
    const score = Math.hypot(x, y) / (n * avg);
    if (score > strength) {
      strength = score;
      phase = (Math.atan2(y, x) * p) / (2 * Math.PI);
      step = p;
    }
  }
  if (strength < 0.09) return null;
  const beats = [];
  for (let t = phase < 0 ? phase + step : phase; t < n; t += step) {
    let accent = 0;
    for (
      let j = Math.max(0, Math.round(t) - 2);
      j < Math.min(n, Math.round(t) + 3);
      j++
    )
      accent += flux[j];
    beats.push(accent);
  }
  // Meter remains unknown when accents do not distinguish triples from fours.
  let meter = null,
    downbeat = 0,
    contrast = 0.2;
  for (const size of [3, 4]) {
    if (beats.length < 4 * size) continue;
    const sums = Array(size).fill(0),
      counts = sums.slice();
    beats.forEach((value, i) => {
      sums[i % size] += value;
      counts[i % size]++;
    });
    const means = sums.map((s, i) => s / counts[i]);
    const peak = Math.max(...means);
    const contrastHere = peak
      ? 1 - means.reduce((a, b) => a + b, 0) / size / peak
      : 0;
    if (contrastHere > contrast) {
      meter = size;
      downbeat = means.indexOf(peak);
      contrast = contrastHere;
    }
  }
  return {
    period: step,
    phase: phase < 0 ? phase + step : phase,
    meter,
    downbeat,
    strength,
  };
}

function contextVotes(events) {
  // Match the surrounding progression, excluding the chord being tested.
  // A bounded history avoids quadratic alignment on long recordings.
  const history = new Map(),
    votes = events.map(() => []);
  for (let i = 1; i + 2 < events.length; i++) {
    const neighbors = [events[i - 1], events[i + 1], events[i + 2]];
    if (
      neighbors.some((e) => !e.triad) ||
      new Set(neighbors.map((e) => e.root)).size < 2
    )
      continue;
    const key = neighbors.map((e) => e.triad).join(",");
    const seen = history.get(key) ?? [];
    for (const j of seen) {
      if (i - j < 4) continue;
      const a = events[i],
        b = events[j];
      if (Math.min(a.length, b.length) < 0.6 * Math.max(a.length, b.length))
        continue;
      votes[i].push(b);
      votes[j].push(a);
    }
    seen.push(i);
    if (seen.length > 6) seen.shift();
    history.set(key, seen);
  }
  return votes;
}

function musicalSupport(candidate, previous, next, key, votes) {
  const triad = candidate.array[0],
    root = rootOf(triad);
  let support = 0;
  if (key && triad <= 24) {
    const relative = (root - key.root + 12) % 12;
    const major = key.minor ? [3, 8, 10] : [0, 5, 7];
    const minor = key.minor ? [0, 5, 7] : [2, 4, 9];
    if ((triad <= 12 ? major : minor).includes(relative))
      support += 0.18 * key.strength;
  }
  // Dominant resolution and the fifths motion in ii–V–I.
  if (previous?.root >= 0 && (root - previous.root + 12) % 12 === 5)
    support += 0.08;
  if (next?.root >= 0 && (next.root - root + 12) % 12 === 5)
    support += candidate.array[2] === 2 ? 0.14 : 0.06;
  if (votes.length) {
    for (const other of votes)
      if (other.triad === triad)
        support +=
          ((other.state === candidate ? 0.52 : 0.22) * other.certainty) /
          votes.length;
  }
  return support;
}

export function refineHarmony(events, heads, manifest, chroma, delta) {
  const hist = new Float64Array(12);
  for (const e of events) {
    e.triad = e.state.array[0];
    e.root = rootOf(e.triad);
    e.length = e.end - e.start;
    e.p = heads.map((head, h) => {
      const size = manifest.sizes[h],
        mean = new Float64Array(size);
      for (let i = e.start; i < e.end; i++)
        for (let j = 0; j < size; j++) mean[j] += head[i * size + j] / e.length;
      return mean;
    });
    e.certainty = e.p[0][e.triad];
    for (let i = e.start; i < e.end; i++)
      for (let j = 0; j < 12; j++) hist[j] += chroma[i * 12 + j];
  }
  const key = tonalCenter(hist),
    grid = beatGrid(chroma, delta),
    votes = contextVotes(events);
  const output = events.map((e, i) => {
    if (!e.triad) return { ...e };
    const [triad, bass, seventh] = e.p;
    const acoustic = (s) =>
      s.array.reduce((score, v, h) => {
        const bin = v + Number(h === 1);
        return bin < 0 ? score : score + Math.log(Math.max(1e-8, e.p[h][bin]));
      }, 0);
    const energy = new Float64Array(12);
    for (let f = e.start; f < e.end; f++)
      for (let j = 0; j < 12; j++) energy[j] += chroma[f * 12 + j];
    const peak = Math.max(...energy);
    const note = (root, degree) =>
      peak ? energy[(root + degree) % 12] / peak : 0;
    const context = (s) => {
      const [t, , seventh] = s.array,
        root = rootOf(t);
      let value = musicalSupport(
        s,
        events[i - 1],
        events[i + 1],
        key,
        votes[i],
      );
      if (peak && e.length >= 12) {
        if (t <= 24)
          value +=
            0.35 * (note(root, t <= 12 ? 4 : 3) - note(root, t <= 12 ? 3 : 4));
        if (seventh === 1 || seventh === 2)
          value += 0.95 * (note(root, 12 - seventh) - 0.32);
      }
      return value;
    };
    const baseline = acoustic(e.state);
    let best = baseline + context(e.state),
      state = e.state;
    for (const candidate of manifest.dictionary) {
      const t = candidate.array[0];
      if (!t || candidate === e.state || triad[t] < 0.45 * e.certainty)
        continue;
      const score = acoustic(candidate);
      // Context can break close ties but must not overrule clear evidence.
      if (Math.abs(score - baseline) > 0.65) continue;
      const prior = context(candidate);
      if (prior > context(e.state) && score + prior > best + 0.04) {
        best = score + prior;
        state = candidate;
      }
    }
    const [t, b, s] = state.array;
    const root = rootOf(t);
    // Only reinterpret an unextended, root-position triad. A missing
    // third alone is insufficient: require an audible fifth and reject bleed.
    const strongFifth = Boolean(
      peak &&
      /^[A-G][#b]?m?$/.test(state.label) &&
      e.length >= 12 &&
      ((note(root, 0) > 0.65 &&
        note(root, 7) > 0.4 &&
        energy.every((v, pitch) => {
          const interval = (pitch - root + 12) % 12;
          return (
            interval === 0 ||
            interval === 7 ||
            v / peak < ([3, 4].includes(interval) ? 0.08 : 0.32)
          );
        })) ||
        (note(root, 0) > 0.8 &&
          note(root, 7) > 0.55 &&
          note(root, 3) < 0.13 &&
          note(root, 4) < 0.13 &&
          energy.reduce((a, b) => a + b) / peak < 2.8)),
    );
    const confidence = clamp(
      0.65 * triad[t] + 0.2 * bass[b + 1] + 0.15 * seventh[s],
    );
    return { ...e, state, strongFifth, confidence, review: confidence < 0.55 };
  });
  if (grid)
    for (let i = 1; i < output.length; i++) {
      const e = output[i],
        prev = output[i - 1];
      if (!e.triad || !prev.triad) continue;
      const beat = Math.round((e.start - grid.phase) / grid.period);
      const target = Math.round(grid.phase + beat * grid.period);
      const strong = grid.meter && beat % grid.meter === grid.downbeat;
      if (
        Math.abs(target - e.start) > (strong ? 3 : 2) ||
        target <= prev.start ||
        target >= e.end
      )
        continue;
      // Do not move a syncopated onset if the frames support the original cut.
      let cost = 0;
      for (
        let j = Math.min(target, e.start);
        j < Math.max(target, e.start);
        j++
      ) {
        const at = j * manifest.sizes[0];
        cost +=
          (heads[0][at + e.triad] - heads[0][at + prev.triad]) *
          Math.sign(target - e.start);
      }
      if (cost < 0.25) prev.end = e.start = target;
    }
  // LV-Chordia reports a change at the beginning of a hop. On performed
  // guitar the median prediction leads the annotated change by about one
  // hop. Compensate only between sustained, sounding chords.
  for (let i = 1; i < output.length; i++) {
    const prev = output[i - 1],
      e = output[i];
    if (
      prev.triad &&
      e.triad &&
      prev.length >= 12 &&
      e.length >= 12 &&
      e.end - e.start > 1
    ) {
      prev.end = ++e.start;
    }
  }
  return output;
}
