// Repartition adjacent occupied columns in reading order. Both heights are
// bounded by the original page boxes, so this cannot add a page or overflow.
function blank(row) {
  return !row.marks.length && !row.lyric.trim();
}
function penalty(left, right) {
  if (right.wrapped) return 1000;
  if (blank(right)) return 3;
  if (blank(left)) return 0;
  if (/^\s*(?:\[.+\]|.{1,24}:)\s*$/.test(left.lyric)) return 300;
  // Accept up to sixteen lines of height difference before splitting a stanza.
  return 64;
}
function balancePair(left, right, bottom, unit) {
  const rows = left.concat(right);
  const a = left[0],
    b = right[0];
  const total = rows.reduce((sum, row) => sum + row.height, 0);
  let height = 0,
    best = Infinity,
    cut = left.length;
  for (let i = 1; i < rows.length; i++) {
    height += rows[i - 1].height;
    if (a.y + height > bottom) break;
    if (b.y + total - height > bottom) continue;
    const delta = (a.y + height - (b.y + total - height)) / unit;
    const score = delta ** 2 / 4 + penalty(rows[i - 1], rows[i]);
    if (score < best) {
      best = score;
      cut = i;
    }
  }
  if (cut === left.length) return;
  const x = b.x,
    top = b.y;
  left.length = right.length = 0;
  let y = a.y;
  for (const [i, row] of rows.entries()) {
    if (i === cut) y = top;
    row.x = i < cut ? a.x : x;
    row.y = y;
    y += row.height;
    (i < cut ? left : right).push(row);
  }
}

export function balance(pages, bottom, size) {
  const columns = pages.flatMap((page) => page.columns).filter((c) => c.length);
  // Propagate spare space back from the last page, then even out the
  // columns on each page. Bounded passes also work for very long songs.
  for (let i = columns.length - 1; i > 0; i--)
    balancePair(columns[i - 1], columns[i], bottom, size * 1.44);
  if (columns.length > 2)
    for (const {
      columns: [left, right],
    } of pages)
      if (left.length && right?.length)
        balancePair(left, right, bottom, size * 1.44);
}

// A forced boundary has its own source index. A wrapped continuation
// shares its index with the preceding row and is also a split.
export function stanzaCuts(result) {
  let previous,
    cuts = 0;
  for (const { columns } of result.pages) {
    for (const rows of columns) {
      if (!rows.length) continue;
      const first = rows[0];
      if (
        previous &&
        !blank(previous) &&
        !blank(first) &&
        first.index <= (previous.endIndex ?? previous.index) + 1
      )
        cuts++;
      previous = rows.at(-1);
    }
  }
  return cuts;
}
