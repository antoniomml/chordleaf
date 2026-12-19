import { separateDemucs } from "../src/browser-audio/demucs.js";
import { recoverLyrics } from "../src/browser-audio/voice.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { separateMono } from "../src/browser-audio/separate.js";

test("the two stems preserve timing, length and the input across 512-frame boundaries", async () => {
  const original = Float32Array.from(
    { length: 512 * 512 + 4117 },
    (_, i) => 0.3 * Math.sin((2 * Math.PI * 330 * i) / 22050),
  );
  const fractions = [];
  const calls = [];
  const { voice, harmony } = await separateMono(
    original.slice(),
    async (name, input) => {
      calls.push(name);
      assert.equal(input.length, 2 * 512 * 1024);
      return new Float32Array(input.length).fill(name === "vocals" ? 2 : 1);
    },
    (f) => fractions.push(f),
  );
  assert.equal(voice.length, original.length);
  assert.equal(harmony.length, original.length);
  assert.deepEqual(calls, [
    "vocals",
    "accompaniment",
    "vocals",
    "accompaniment",
  ]);
  assert.equal(fractions.length, 2);
  assert.ok(fractions[0] < 1 && fractions[1] === 1);
  for (let i = 0; i < original.length; i++) {
    assert.ok(Math.abs(voice[i] + harmony[i] - original[i]) < 1e-6);
    // Ignore only the outer edges where the Nyquist bin was discarded.
    if (i >= 2048 && i < original.length - 2048)
      assert.ok(Math.abs(voice[i] - 0.8 * original[i]) < 1e-5);
  }
});

test("zero estimates and silence never create sound", async () => {
  const { voice, harmony } = await separateMono(
    new Float32Array(22051),
    async (_, x) => x,
  );
  assert.ok(voice.every((x) => x === 0));
  assert.ok(harmony.every((x) => x === 0));
});

test("reject malformed separation results before sending audio to the recognizers", async () => {
  const mix = new Float32Array(1200);
  await assert.rejects(
    separateMono(mix, async () => new Float32Array(2)),
    /Invalid separation output/,
  );
  await assert.rejects(
    separateMono(mix, async (_, x) => x.fill(NaN)),
    /Invalid separation mask/,
  );
});

test("only replace a failed Whisper block with a complete, timed retry", async () => {
  let calls = 0;
  const mix = { text: "original", chunks: [{}] };
  const broken = { ...mix, repeated: true, partial: true };
  const retry = {
    text: "recovered",
    chunks: [{ text: "recovered", timestamp: [0, 1] }],
  };
  const clip = new Float32Array(16000);
  const model = {
    async transcribe(audio, language) {
      calls++;
      assert.equal(audio, clip);
      assert.equal(language, "es");
      return retry;
    },
  };
  assert.equal(await recoverLyrics(model, mix, clip, "es"), mix);
  assert.equal(await recoverLyrics(model, broken, null, "es"), broken);
  assert.equal(calls, 0);
  assert.equal(await recoverLyrics(model, broken, clip, "es"), retry);
  assert.equal(calls, 1);
  for (const fallback of [
    broken,
    { text: "", chunks: [] },
    { text: "missing timing" },
  ]) {
    assert.equal(
      await recoverLyrics(
        { transcribe: async () => fallback },
        broken,
        clip,
        "es",
      ),
      broken,
    );
  }
  assert.equal(
    await recoverLyrics(
      {
        transcribe: async () => {
          throw Error("oom");
        },
      },
      broken,
      clip,
      "es",
    ),
    broken,
  );
});

test("HTDemucs keeps spectral and waveform estimates aligned through overlap and centered tails", async () => {
  const pcm = Float32Array.from(
    { length: 330001 },
    (_, i) => 0.36 * Math.sin((2 * Math.PI * 330 * i) / 22050),
  );
  const progress = [];
  const { voice, harmony } = await separateDemucs(
    pcm.slice(),
    async (wave, spectrum) => {
      assert.equal(wave.length, 2 * 343980);
      assert.equal(spectrum.length, 4 * 2048 * 336);
      assert.ok(
        wave.subarray(0, 343980).every((x, i) => x === wave[i + 343980]),
      );
      // Reconstruct half the signal through each branch.
      return {
        wave: wave.map((x) => x / 2),
        spectrum: spectrum.map((x) => x / 2),
      };
    },
    (fraction) => progress.push(fraction),
  );
  assert.equal(voice.length, pcm.length);
  assert.equal(progress.length, 3);
  assert.ok(
    progress[0] < progress[1] && progress[1] < progress[2] && progress[2] === 1,
  );
  for (let i = 0; i < pcm.length; i++) {
    assert.ok(Math.abs(voice[i] + harmony[i] - pcm[i]) < 1e-6);
    if (i > 1000 && i < pcm.length - 1000)
      assert.ok(Math.abs(harmony[i]) < 0.002);
  }
});

test("HTDemucs skips silence and rejects unexpected shapes", async () => {
  const quiet = await separateDemucs(new Float32Array(22050), () =>
    assert.fail(),
  );
  assert.ok(quiet.voice.every((v) => v === 0));
  const signal = new Float32Array(22050);
  signal[100] = 1;
  await assert.rejects(
    separateDemucs(signal, async () => ({ wave: [], spectrum: [] })),
    /Invalid HTDemucs output/,
  );
});
