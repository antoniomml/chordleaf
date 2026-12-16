import { wordProjector } from "../src/import-chords.js";
import test from "node:test";
import assert from "node:assert/strict";
import { chordPro, downloadName, importText, titleCase } from "../src/files.js";
import { layout } from "../src/layout.js";

test("download names drop unsafe characters and keep the song title", () => {
  assert.equal(downloadName("Luz / del : día", "Canción"), "Luz - del - día");
  assert.equal(downloadName("C:\\temp\\a\u0000b", "Canción"), "C--temp-ab");
  assert.equal(downloadName("a\nb\tc", "Canción"), "abc");
  assert.equal(downloadName("  Corazón  ", "Canción"), "Corazón");
});

test("download names fall back when the title is empty", () => {
  assert.equal(downloadName("", "Canción"), "Canción");
  assert.equal(downloadName("   ", "Canción"), "Canción");
  assert.equal(downloadName(undefined, "Canción"), "Canción");
  assert.equal(downloadName("///", "Canción"), "---");
});

test("ChordPro output carries metadata and inline chords", () => {
  const song = {
    title: "Luz",
    artist: "Noche",
    capo: 3,
    text: "[C]Una ca[G]sa\n[Dm]azul",
  };
  const output = chordPro(song);
  assert.equal(
    output,
    "{title: Luz}\n{artist: Noche}\n{capo: 3}\n\n[C]Una ca[G]sa\n[Dm]azul",
  );
  assert.doesNotMatch(output, /\{chordleaf|\{columns|\{fontSize/);
});

test("ChordPro output omits empty metadata and a zero capo", () => {
  assert.equal(
    chordPro({ title: "", artist: " ", capo: 0, text: "[G]a\n{column}\n[C]b" }),
    "[G]a\n{column_break}\n[C]b",
  );
  assert.equal(
    chordPro({ title: "Luz", artist: "", capo: 0, text: "[G]a" }),
    "{title: Luz}\n\n[G]a",
  );
});

test("ChordPro directives become sheet lines instead of lyrics", () => {
  const imported = importText(
    [
      "{t: Demo}",
      "{st: Yo}",
      "{key: G}",
      "{tempo: 90}",
      "# a file comment",
      "{start_of_verse}",
      "[G]Hola [D]mundo",
      "{end_of_verse}",
      "",
      "{soc}",
      "[C]Canta [G]conmigo",
      "{eoc}",
      "{comment: Puente suave}",
      '{start_of_bridge: label="Final"}',
      "[Am]Adiós",
      "{end_of_bridge}",
      "{chorus}",
      "{colb}",
      "{np}",
      "{unknown_directive: x}",
    ].join("\n"),
    "fallback",
  );
  assert.equal(imported.title, "Demo");
  assert.equal(imported.artist, "Yo");
  assert.equal(
    imported.text,
    "[G]Hola [D]mundo\n\nEstribillo:\n[C]Canta [G]conmigo\n(Puente suave)\nFinal:\n[Am]Adiós\n(Estribillo)\n{column}\n{new_page}",
  );
});

test("plain text keeps hash lines when there are no ChordPro directives", () => {
  assert.equal(importText("#1 [G]Hola", "x").text, "#1 [G]Hola");
});

test("ChordPro round-trip keeps text, capo, title and artist", () => {
  const song = {
    title: "Luz",
    artist: "Noche",
    capo: 3,
    text: "[C]Una ca[G]sa\n[Dm]azul",
  };
  const imported = importText(chordPro(song));
  assert.equal(imported.title, song.title);
  assert.equal(imported.artist, song.artist);
  assert.equal(imported.capo, song.capo);
  assert.equal(imported.text, song.text);
});

test("chord rows with repeat marks and section labels stay chords", () => {
  assert.equal(
    importText("Am   F   G   G  (x4)\n\nC   Em   x2", "x").text,
    "[Am]   [F]   [G]   [G]  (x4)\n\n[C]   [Em]   x2",
  );
  assert.equal(
    importText("Intro X2: G Am\nCoro: Am F\nCoro: dijo que no", "x").text,
    "Intro X2: [G] [Am]\nCoro: [Am] [F]\nCoro: dijo que no",
  );
});

test("title case keeps Irish-style surnames", () => {
  assert.equal(titleCase("GILBERT O'SULLIVAN"), "Gilbert O'Sullivan");
});

test("chord rows preserve label columns, distinct indentation and chords after the final word", () => {
  const sheet =
    "             Em\nUna ventana azul\n    Dadd9               C\n  Otra luz";
  const imported = importText(sheet, "Demo");
  const rows = layout({ ...imported, columns: 1, margin: 10, fontSize: 10 })
    .pages[0].columns[0];
  assert.equal(rows[0].lyric, "Una ventana azul");
  assert.equal(rows[0].marks[0].x, 13);
  assert.equal(rows[1].lyric.trimEnd(), "  Otra luz");
  assert.deepEqual(
    rows[1].marks.map((m) => m.x),
    [4, 24],
  );
  assert.equal(importText(chordPro(imported)).text, imported.text);
});

test("formatted Word columns use measured glyph positions without affecting plain text", () => {
  const text = "C     G\nMontaña";
  const project = wordProjector((c) => (c === " " ? 1 : 2));
  assert.equal(importText(text, "Song", project).text, "[C]Mon[G]taña");
  assert.equal(importText(text, "Song").text, "[C]Montañ[G]a");
  assert.equal(
    importText("C           G\nLuz", "Song", project).text.trimEnd(),
    "[C]Luz       [G]",
  );
});

test("Word tabs advance to the next stop from the current chord position", () => {
  const at = wordProjector(() => 1, 6)("C\tG\tD", "Una mañana de verano");
  assert.equal(at(2), 6);
  assert.equal(at(4), 12);
});
