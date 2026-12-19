// Replay the local outputs of replay-partials.mjs without decoding audio again.
// node experiments/audio/check-review.mjs artifacts/compare26/cache artifacts/vocal artifacts/neural/aam
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import manifest from "../../public/models/lv-chordia-web-v1/manifest.json" with { type: "json" };
import { chordChoices } from "../../src/browser-audio/chord-choices.js";
import { analysisToText } from "../../src/audio-import.js";
import { correctAudioChord, reviewChoices } from "../../src/audio-review.js";

const [, , cache, ...roots] = process.argv;
const width = manifest.sizes.reduce((a, b) => a + b);
let tracks = 0,
  anchors = 0;
function check(dir, from) {
  const { previous, hybrid } = JSON.parse(readFileSync(join(dir, "fine.json")));
  const bytes = readFileSync(join(from, "heads.f32"));
  assert.equal(bytes.length % (4 * width), 0);
  const triads = new Float32Array(
    bytes.buffer,
    bytes.byteOffset,
    (bytes.length / (4 * width)) * manifest.sizes[0],
  );
  const chords = chordChoices(
    hybrid,
    previous,
    triads,
    manifest.hop / manifest.sampleRate,
  );
  const data = {
    version: 1,
    duration: hybrid.at(-1).end,
    words: [],
    chords: hybrid,
  };
  for (const guitar of [false, true]) {
    const before = [],
      entries = [];
    const expected = analysisToText(data, [], { guitar, timeline: before });
    const text = analysisToText({ ...data, chords }, [], {
      guitar,
      timeline: entries,
    });
    assert.equal(text, expected, dir);
    const position = ({ line, offset, start, end, label, review }) => [
      line,
      offset,
      start,
      end,
      label,
      review,
    ];
    assert.deepEqual(entries.map(position), before.map(position), dir);
    const lines = text.split("\n");
    for (const e of entries)
      assert.ok(lines[e.line].startsWith("[" + e.label + "]", e.offset), dir);
    if (entries.length) {
      const first = entries[0];
      const [choice] = reviewChoices(first, entries);
      const changed = correctAudioChord({ text, entries }, 0, choice, true);
      assert.equal(
        changed.count,
        entries.filter((e) => e.label === first.label).length,
      );
      assert.equal(
        changed.text,
        text.replaceAll("[" + first.label + "]", "[" + choice + "]"),
        dir,
      );
    }
    anchors += entries.length;
  }
  tracks++;
}
for (const root of roots) {
  for (const path of readdirSync(root, { recursive: true }).sort()) {
    if (!path.endsWith("/fine.json")) continue;
    const dir = path.slice(0, -"/fine.json".length);
    const folder = join(root, dir);
    check(
      folder,
      dir.includes("singing/") || !dir.includes("/")
        ? folder
        : join(cache, dir),
    );
  }
}
assert.ok(tracks);
console.log({ tracks, imports: tracks * 2, anchors });
