import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSpectrum } from "../src/browser-audio/tuning.js";
import {
  pitchNetwork,
  waveTrack,
  waveEvents,
  refineWave,
} from "../src/browser-audio/wave.js";

const hop = 512 / 22050;
test("independent network follows transposed PCM and resets across silence", () => {
  const pcm = new Float32Array(22050 * 5);
  for (const [start, base] of [
    [0, 48],
    [3, 50],
  ]) {
    for (let i = 0; i < 44100; i++) {
      for (const pitch of [base, base + 4, base + 7])
        pcm[start * 22050 + i] +=
          Math.sin((2 * Math.PI * 440 * 2 ** ((pitch - 69) / 12) * i) / 22050) /
          3;
    }
  }
  const events = waveEvents(waveTrack(analyzeSpectrum(pcm).chroma), hop, 5);
  assert.equal(events[0].start, 0);
  assert.equal(events.at(-1).end, 5);
  for (const [time, label] of [
    [1, "C"],
    [2.5, "N"],
    [4, "D"],
  ])
    assert.equal(events.find((e) => e.end > time).label, label);
  for (let i = 1; i < events.length; i++)
    assert.equal(events[i].start, events[i - 1].end);
});
test("all four heads transpose over the twelve pitch classes", () => {
  const predict = pitchNetwork(),
    a = new Float64Array(48),
    b = new Float64Array(48);
  const x = Float32Array.from({ length: 12 }, (_, i) => i / 12);
  predict(x, 0, a);
  predict(
    x.map((_, i) => x[(i + 7) % 12]),
    0,
    b,
  );
  for (let h = 0; h < 4; h++)
    for (let j = 0; j < 12; j++) {
      const y = b[h * 12 + j];
      assert.ok(y >= 0 && y <= 1);
      assert.equal(y, a[h * 12 + ((j + 7) % 12)]);
    }
});
test("only weak colour tones are removed in a predominantly triadic song", () => {
  const track = { path: new Int8Array(20), pitches: new Float32Array(20 * 12) };
  for (let i = 0; i < 20; i++)
    for (const p of [0, 4, 7]) track.pitches[i * 12 + p] = 0.8;
  const chord = {
    label: "C7",
    rawLabel: "C:7",
    start: 0,
    end: 1,
    review: false,
  };
  const simple = Array.from({ length: 12 }, () => ({
    ...chord,
    label: "C",
    rawLabel: "C:maj",
  }));
  const check = (c) => refineWave([c, ...simple], track, hop)[0];
  assert.deepEqual(check(chord), {
    ...chord,
    label: "C",
    rawLabel: "C:maj",
    review: true,
  });
  assert.equal(refineWave([chord], track, hop)[0], chord);
  for (const label of ["C7/E", "Csus2", "Cm", "N", "Cdim"]) {
    const event = { ...chord, label };
    assert.equal(check(event), event);
  }
  for (let i = 0; i < 20; i++) track.pitches[12 * i + 10] = 0.9;
  assert.equal(check(chord), chord);
});
