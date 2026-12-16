import test from "node:test";
import assert from "node:assert/strict";
import { fitToPage, layout, PAGE } from "../src/layout.js";
import { diagram } from "../src/music.js";
const base = {
  title: "Prueba",
  artist: "",
  text: "[C]Luz de mañana",
  columns: 1,
  margin: 10,
  fontSize: 10,
};
test("automatic fit caps small songs at 12 pt and keeps modest margins", () => {
  const fit = fitToPage(base);
  assert.equal(fit.fontSize, 12);
  assert.equal(fit.margin, 10);
  assert.equal(fit.columns, 1);
  assert.equal(base.fontSize, 10);
});
test("automatic fit selects the largest size across both column options", () => {
  const song = { ...base, text: "[C]Luz de mañana\n".repeat(42) };
  const fit = fitToPage(song);
  assert.equal(fit.columns, 2);
  assert.equal(layout({ ...song, ...fit }).pages.length, 1);
  if (fit.fontSize === 12) return;
  for (const columns of [1, 2])
    for (const margin of [6, 7, 8, 9, 10])
      assert.ok(
        layout({ ...song, columns, margin, fontSize: fit.fontSize + 0.5 }).pages
          .length > 1,
      );
});
test("automatic fit avoids wrapping source lines on one page", () => {
  const song = {
    ...base,
    text: "[C]" + "Palabra ".repeat(10).trim() + "\n" + "[G]Corta\n".repeat(6),
  };
  const fit = fitToPage(song);
  const result = layout({ ...song, ...fit });
  assert.equal(result.pages.length, 1);
  assert.equal(result.wrapped, 0);
  assert.equal(fit.columns, 1);
  assert.ok(fit.margin >= 6 && fit.margin <= 10);
  // A larger size also fits one page, but only by breaking the long line.
  const larger = layout({
    ...song,
    fontSize: fit.fontSize + 0.5,
    columns: fit.columns,
    margin: fit.margin,
  });
  assert.equal(larger.pages.length, 1);
  assert.ok(larger.wrapped > 0);
});
test("wrapping is kept and minimized when no readable size can avoid it", () => {
  const song = { ...base, text: "[C]" + "a".repeat(200) };
  const fit = fitToPage(song);
  const result = layout({ ...song, ...fit });
  assert.equal(fit.columns, 2);
  assert.equal(result.pages.length, 1);
  assert.ok(result.wrapped > 0);
});
test("two columns keep the fewest pages and broken lines", () => {
  const line = "[C]" + "Palabra ".repeat(6).trim();
  const song = { ...base, text: (line + "\n").repeat(70) };
  const fit = fitToPage(song);
  const result = layout({ ...song, ...fit });
  assert.equal(result.wrapped, 0);
  assert.ok(result.pages.length > 1);
  assert.equal(fit.columns, 2);
  // The old font-first choice used a larger size with broken lines instead.
  let first;
  outer: for (let fontSize = 20; fontSize >= 8; fontSize -= 0.5)
    for (const columns of [1, 2])
      for (const margin of [10, 9, 8, 7, 6]) {
        const pages = layout({ ...song, fontSize, columns, margin }).pages
          .length;
        if (pages === result.pages.length) {
          first = { fontSize, columns, margin };
          break outer;
        }
      }
  assert.ok(first);
  assert.ok(fit.fontSize < first.fontSize);
  assert.ok(layout({ ...song, ...first }).wrapped > 0);
});
test("very long songs retain every line and readable type across pages", () => {
  const song = { ...base, text: "[C]Luz de mañana\n".repeat(200) };
  const fit = fitToPage(song),
    result = layout({ ...song, ...fit });
  assert.equal(fit.text, song.text);
  assert.ok(fit.fontSize >= 8);
  assert.ok(result.pages.length > 1);
  assert.equal(
    result.pages.flatMap((p) => p.columns.flat()).filter((r) => r.lyric.trim())
      .length,
    200,
  );
  for (const row of result.pages.flatMap((p) => p.columns.flat()))
    assert.ok(row.y + row.height <= PAGE.height - 24);
});
test("manual page and column breaks survive automatic fitting", () => {
  assert.equal(
    fitToPage({
      ...base,
      text: "[C]Uno\n{column}\n[D]Dos\n{new_page}\n[G]Tres",
    }).text,
    "[C]Uno\n{column}\n[D]Dos\n{new_page}\n[G]Tres",
  );
  const fitted = fitToPage({
    ...base,
    text: "[C]Uno\n{column}\n[D]Dos\n{new_page}\n[G]Tres",
  });
  assert.ok(layout({ ...base, ...fitted }).pages.length >= 2);
});
test("F has a full barre, Bm a partial barre, open chords no barre", () => {
  assert.match(diagram("F"), /class="diagram-barre" d="M30 39H115"/);
  assert.match(diagram("Bm"), /class="diagram-barre"/);
  for (const c of ["C", "D", "E", "Am", "G"])
    assert.doesNotMatch(diagram(c), /diagram-barre/, c);
  assert.doesNotMatch(diagram("C", 0, [1, 0, 3, 2, 1, 1]), /diagram-barre/);
});

function verse(n, chord = "C") {
  return Array.from({ length: n }, (_, i) => `[${chord}]Verso ${i + 1}`).join(
    "\n",
  );
}

test("automatic columns keep consecutive stanzas whole and preserve every anchor", () => {
  const song = {
    ...base,
    columns: 2,
    fontSize: 12,
    text: verse(13) + "\n\n" + verse(15, "G"),
  };
  const { pages } = layout(song);
  assert.equal(pages.length, 1);
  const [left, right] = pages[0].columns;
  assert.equal(left.filter((r) => r.marks.length).length, 13);
  assert.equal(right.filter((r) => r.marks.length).length, 15);
  assert.deepEqual(
    [...left, ...right].map((r) => r.index),
    Array.from({ length: 29 }, (_, i) => i),
  );
  assert.equal(right.find((r) => r.marks.length).marks[0].chord, "G");
});

test("balance a sparse last page without adding pages or overflowing the footer", () => {
  const song = { ...base, columns: 2, fontSize: 12, text: verse(45) };
  const { pages } = layout(song);
  assert.equal(pages.length, 2);
  assert.ok(pages[1].columns[0].length >= 10);
  const rows = pages.flatMap((p) => p.columns.flat());
  assert.equal(rows.length, 45);
  assert.ok(rows.every((r) => r.y + r.height <= PAGE.height - 24));
  assert.deepEqual(
    rows.map((r) => r.index),
    Array.from({ length: 45 }, (_, i) => i),
  );
});

test("only inferred columns can move to allow larger type", () => {
  const song = {
    ...base,
    text: verse(15) + "\n\n" + verse(11) + "\n{column}\n" + verse(4, "G"),
  };
  const manual = fitToPage(song);
  const flowing = fitToPage({ ...song, inferredColumns: true });
  assert.equal(manual.text, song.text);
  assert.ok(flowing.fontSize > manual.fontSize);
  assert.equal(flowing.text, song.text.replace("{column}", ""));
  assert.equal(layout({ ...song, ...flowing }).pages.length, 1);
});

test("a forced column is never balanced away even with unequal heights", () => {
  const song = {
    ...base,
    columns: 2,
    text: verse(17) + "\n{column}\n" + verse(2),
  };
  assert.deepEqual(
    layout(song).pages[0].columns.map((c) => c.length),
    [17, 2],
  );
});

test("do not trade an intact inferred boundary for equal column heights", () => {
  const song = {
    ...base,
    inferredColumns: true,
    text: verse(18) + "\n{column}\n" + verse(7),
  };
  assert.equal(fitToPage(song).text, song.text);
});

test("automatic balancing keeps wrapped fragments together when space permits", () => {
  const song = {
    ...base,
    columns: 2,
    fontSize: 12,
    text: verse(13) + "\n" + "palabra ".repeat(13) + "\n" + verse(13),
  };
  const columns = layout(song).pages[0].columns;
  const fragments = columns.map(
    (c) => c.filter((row) => row.index === 13).length,
  );
  assert.ok(Math.max(...fragments) > 1);
  assert.equal(Math.min(...fragments), 0);
});

test("reflow preserves row order, chords and printable bounds across page settings", () => {
  // A fixed seed makes every failure reproducible.
  let seed = 413;
  function pick(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % n;
  }
  function content(result) {
    return result.pages
      .flatMap((p) => p.columns.flat())
      .map((r) => [r.index, r.lyric, r.offset, r.marks]);
  }
  for (let k = 0; k < 120; k++) {
    const song = {
      title: "Título ".repeat(1 + pick(20)),
      artist: "Grupo",
      columns: pick(2) + 1,
      fontSize: 7 + pick(27) / 2,
      margin: 5 + pick(31),
      text: Array.from({ length: 10 + pick(165) }, () =>
        pick(5) === 0
          ? ""
          : (pick(3) ? "[Am]" : "") + "Luz ".repeat(pick(14) + 1),
      ).join("\n"),
    };
    const original = layout(song, undefined, false);
    const result = layout(song);
    assert.equal(result.pages.length, original.pages.length);
    assert.deepEqual(content(result), content(original));
    result.pages.forEach((page, i) =>
      page.columns.forEach((column, j) => {
        let y = result.margin + (i ? 0 : result.headerHeight);
        for (const row of column) {
          assert.equal(row.x, result.margin + j * (result.width + result.gap));
          assert.ok(Math.abs(row.y - y) < 1e-6);
          y += row.height;
          assert.ok(y <= PAGE.height - Math.max(result.margin, 24) + 1e-6);
        }
      }),
    );
  }
});
