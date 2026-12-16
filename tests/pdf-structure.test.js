import test from "node:test";
import assert from "node:assert/strict";
import { readSheet, printable } from "../src/pdf-structure.js";
const group = (tag, str, x = 30) => [
  { type: "beginMarkedContent", tag: "CL" + tag },
  ...(str ? [{ str, transform: [10, 0, 0, 10, x, 400], height: 10 }] : []),
  { type: "endMarkedContent" },
];
test("marked PDF rows use the chord centre and keep the original syllable", () => {
  const song = readSheet([
    [
      ...group("Column"),
      ...group("Chord", "Am7", 36),
      ...group("Lyric", "Camino"),
    ],
  ]);
  assert.equal(song.text, "Ca[Am7]mino");
});
test("unrecognized or inconsistent tags, mixed text and impossible positions use generic import", () => {
  const valid = [...group("Column"), ...group("Lyric", "Demo")];
  for (const extra of [
    group("Unexpected", "Text"),
    group("Chord", "G"),
    group("Lyric", "Bad", 900000),
    [{ str: "extra" }],
  ])
    assert.equal(readSheet([[...valid, ...extra]]), null);
});
test("normalize narrow Word spaces before PDF encoding without cutting off a verse", () => {
  assert.equal(
    printable("Día\u2005y\u205fnoche\tde\u00adsol"),
    "Día y noche desol",
  );
});
test("wrapped words recover original spacing only if metadata agrees with visible text", () => {
  const content = [
    [
      ...group("Title", "SUN"),
      ...group("Title", "RISE"),
      ...group("Artist", "MUSIC"),
      ...group("Column"),
      ...group("Lyric", "Clouds"),
    ],
  ];
  const result = readSheet(content, {
    Title: "Sunrise",
    Author: "Someone else",
  });
  assert.equal(result.title, "Sunrise");
  assert.equal(result.artist, "MUSIC");
});

test("a wrapped chord alone does not attach to the next plain lyric", () => {
  const song = readSheet([
    [
      ...group("Column"),
      ...group("Lyric", "Camino"),
      ...group("Chord", "G"),
      ...group("Lyric", ""),
      ...group("Lyric", "Otro verso"),
    ],
  ]);
  assert.equal(song.text, "Camino\n[G]\n\nOtro verso");
});

test("marked solfège uses the width of the printed name, not the internal name", () => {
  const song = readSheet([
    [
      ...group("Column"),
      ...group("Chord", "Sol", 36),
      ...group("Lyric", "Camino"),
    ],
  ]);
  assert.equal(song.notation, "latin");
  assert.equal(song.text, "Ca[G]mino");
});
