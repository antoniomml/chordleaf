import test from "node:test";
import assert from "node:assert/strict";
import { parsePdfPages, chordRow } from "../src/pdf-import.js";
import { chordRE, parseSong, transpose } from "../src/music.js";
import { layout } from "../src/layout.js";
const item = (text, x, y, size = 8) => ({
  text,
  x,
  y,
  size,
  width: text.length * size * 0.6,
});
test("same-line artist does not merge two PDF columns", () => {
  const items = [
    item("The title", 15, 25, 16),
    item("The artist", 260, 25, 12),
    item("CAPO 2", 15, 44, 12),
    item("C | E5+ | F#m7b5", 15, 70),
  ];
  for (let n = 0; n < 4; n++)
    items.push(
      item("C", 15, 90 + n * 24),
      item("First column verse", 15, 102 + n * 24),
      item("E5+", 300, 90 + n * 24),
      item("Second column verse", 300, 102 + n * 24),
    );
  const s = parsePdfPages([{ width: 595, height: 842, items }], "file");
  assert.equal(s.title, "The title");
  assert.equal(s.artist, "The artist");
  assert.equal(s.capo, 2);
  assert.equal(s.columns, 2);
  assert.equal(s.fontSize, 8);
  assert.ok(
    s.text.indexOf("{column}") > s.text.lastIndexOf("First column verse"),
  );
  const right = parseSong(s.text.split("{column}")[1]).find(
    (l) => l.marks.length,
  );
  assert.equal(right.lyric, "Second column verse");
  assert.equal(right.marks[0].at, 1);
  assert.ok(s.text.startsWith("[C] | [E5+] | [F#m7b5]"));
});
test("augmented and altered chords are music, including instrumentals", () => {
  assert.ok(chordRE.test("E5+"));
  assert.ok(chordRE.test("G#m7b5"));
  assert.ok(chordRow([item("E - E5+ - F#m7b5", 0, 0)]));
  assert.equal(transpose("[E5+]", 1), "[F5+]");
});
test("chords after the end of a verse do not split its final word", () => {
  const s = parsePdfPages(
    [
      {
        width: 595,
        height: 842,
        items: [
          item("G#m7", 15, 90),
          item("C#7", 150, 90),
          item("Naturally", 15, 102),
        ],
      },
    ],
    "file",
  );
  const p = parseSong(s.text)[0];
  assert.equal(p.lyric.trim(), "Naturally");
  assert.ok(p.marks[1].at > p.lyric.trim().length);
});
test("crowded chords reserve horizontal space on one row without changing source anchors", () => {
  const l = layout({
    title: "",
    artist: "",
    fontSize: 10,
    margin: 10,
    columns: 1,
    text: "[Cmaj7]a[Dmaj7]b[Am]c",
  });
  const r = l.pages[0].columns[0][0];
  assert.equal(r.lyric.replace(/\s/g, ""), "abc");
  assert.deepEqual(
    r.marks.map((m) => m.at),
    [0, 1, 2],
  );
  assert.deepEqual(
    r.marks.map((m) => m.x),
    [0, 6, 12],
  );
  assert.equal(new Set(r.marks.map((m) => m.lane)).size, 1);
});
test("instrumental separators share a line with chords", () => {
  const l = layout({
    title: "",
    artist: "",
    fontSize: 8,
    margin: 5,
    columns: 2,
    text: "[C] | [E5+] - [F#m7b5]\n{column}\n[G]Next verse",
  });
  const r = l.pages[0].columns[0][0];
  assert.equal(r.instrumental, true);
  assert.equal(r.lyricOffset, 0);
  assert.equal(l.pages[0].columns[1][0].lyric, "Next verse");
});

test("split CAPO label and number are metadata, not artist or lyrics", () => {
  const s = parsePdfPages(
    [
      {
        width: 595,
        height: 842,
        items: [
          item("Title", 15, 25, 16),
          item("Artist", 200, 25, 12),
          item("CAPO", 15, 44, 11),
          item("0", 48, 44, 11),
          item("C", 15, 90),
          item("The verse", 15, 102),
        ],
      },
    ],
    "file",
  );
  assert.equal(s.artist, "Artist");
  assert.equal(s.capo, 0);
  assert.equal(s.text, "[C]The verse");
});

test("a single instrumental chord never consumes the next page or column break", () => {
  for (const type of ["column", "new_page"]) {
    const lines = parseSong("[C]\n{" + type + "}\n[Am]Viento");
    assert.equal(lines.length, 3);
    assert.equal(lines[0].lyric, "");
    assert.equal(lines[1].break, true);
    assert.equal(lines[2].lyric, "Viento");
  }
});

test("verses above the first chord are not truncated into the artist field", () => {
  const items = [
    item("Paseo", 20, 23, 16),
    item("Paseo", 20, 54, 10),
    item("La tarde se queda en el camino y guarda los colores", 20, 70, 10),
    item("Canta la brisa bajo las ventanas de las casas", 20, 84, 10),
    item("Sigue la sombra hasta el río", 20, 98, 10),
    item("Am", 20, 113, 10),
    item("Final de la canción", 20, 126, 10),
  ];
  const song = parsePdfPages([{ width: 595, height: 842, items }], "fallback");
  assert.equal(song.title, "Paseo");
  assert.equal(song.artist, "");
  for (const verse of items.slice(1, 5))
    assert.ok(song.text.includes(verse.text));
  assert.match(song.text, /\[Am\]Final/);
});

test("proportional chord labels project their central character onto the verse", () => {
  const chord = { ...item("F#m", 10, 150), width: 28, advances: [0, 0.5, 0.7] };
  const lyric = {
    ...item("Camino", 10, 162),
    width: 30,
    advances: [0, 0.2, 0.47, 0.63, 0.75, 0.9],
  };
  const song = parsePdfPages(
    [{ width: 595, height: 842, items: [chord, lyric] }],
    "test",
  );
  assert.equal(song.text, "Ca[F#m]mino");
});

test("adjacent section lists are independent of the following verse", () => {
  const song = parsePdfPages(
    [
      {
        width: 595,
        height: 842,
        items: [
          item("Estrofa: Am – G", 10, 150),
          item("Estribillo: F – C", 231, 150),
          item("Otra mañana", 10, 162),
        ],
      },
    ],
    "test",
  );
  assert.equal(
    song.text,
    "Estrofa: [Am] – [G]\nEstribillo: [F] – [C]\nOtra mañana",
  );
});

test("Spanish roots, extensions and basses preserve the printed notation", () => {
  const song = parsePdfPages(
    [
      {
        width: 595,
        height: 842,
        items: [
          item("SOL", 10, 150),
          item("LAm7/MI", 62.8, 150),
          item("Una mañana de verano", 10, 162),
        ],
      },
    ],
    "test",
  );
  assert.equal(song.notation, "latin");
  assert.equal(song.text, "U[G]na mañana de [Am7/E]verano");
});

test("touching PDF runs preserve the whole instrumental progression", () => {
  const items = [
    item("C", 10, 150),
    item("–", 14.8, 150),
    item("Em", 19.6, 150),
    item("Nuevo verso", 10, 162),
  ];
  assert.equal(
    parsePdfPages([{ width: 595, height: 842, items }], "test").text,
    "[C] – [Em]\nNuevo verso",
  );
});
test("chords mapped to the same syllable keep their reading order", () => {
  const items = [
    item("C", 10, 150),
    item("D", 15, 150),
    item("Otra vez", 30, 162),
  ];
  assert.equal(
    parsePdfPages([{ width: 595, height: 842, items }], "test").text,
    "[C][D]Otra vez",
  );
});
