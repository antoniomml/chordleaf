import { t } from "./i18n.js";

/** Decoded `word/document.xml` bytes allowed before mammoth sees the archive. */
export const MAX_DOCUMENT_BYTES = 8 * 1024 * 1024;
/** Declared expansion allowed across every entry of the archive. */
export const MAX_DECLARED_BYTES = 32 * 1024 * 1024;
const MAX_ENTRIES = 2000;
const DOCUMENT_PATH = "word/document.xml";
const DEFLATE = 8;
const STORED = 0;

function damaged() {
  return new Error(
    t("El documento Word está dañado o supera los límites de descompresión."),
  );
}

function findEnd(view) {
  for (
    let offset = view.byteLength - 22;
    offset >= Math.max(0, view.byteLength - 65557);
    offset--
  )
    if (
      view.getUint32(offset, true) === 0x06054b50 &&
      offset + 22 + view.getUint16(offset + 20, true) === view.byteLength
    )
      return offset;
  return -1;
}

function hasZip64Extra(view, start, length, limit) {
  let cursor = start;
  while (cursor + 4 <= Math.min(start + length, limit)) {
    const tag = view.getUint16(cursor, true);
    if (tag === 0x0001) return true;
    cursor += 4 + view.getUint16(cursor + 2, true);
  }
  return false;
}

/** Inflate raw deflate bytes while counting output. Returns the decoded size,
 * or null when the platform has no DecompressionStream to enforce it. */
async function inflateSize(bytes) {
  let decompression;
  try {
    decompression = new DecompressionStream("deflate-raw");
  } catch {
    return null;
  }
  const reader = new Blob([bytes])
    .stream()
    .pipeThrough(decompression)
    .getReader();
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_DOCUMENT_BYTES) {
        await reader.cancel().catch(() => {});
        break;
      }
    }
  } catch {
    throw damaged();
  }
  return total;
}

// Streaming writers put the CRC and sizes after the compressed bytes.
// Accept only signed 32-bit descriptors consistent with the directory.
function checkDescriptor(view, record, directory, decode) {
  const local = view.getUint32(record + 42, true);
  if (
    local + 30 > directory ||
    view.getUint32(local, true) !== 0x04034b50 ||
    view.getUint16(local + 6, true) !== view.getUint16(record + 8, true) ||
    view.getUint16(local + 8, true) !== DEFLATE ||
    view.getUint16(record + 10, true) !== DEFLATE
  )
    throw damaged();
  const length = view.getUint16(local + 26, true);
  const extra = view.getUint16(local + 28, true);
  const start = local + 30 + length + extra;
  const descriptor = start + view.getUint32(record + 20, true);
  if (
    descriptor + 16 > directory ||
    length !== view.getUint16(record + 28, true) ||
    decode(local + 30, length) !== decode(record + 46, length) ||
    hasZip64Extra(view, local + 30 + length, extra, directory) ||
    view.getUint32(descriptor, true) !== 0x08074b50
  )
    throw damaged();
  for (const field of [0, 4, 8]) {
    const value = view.getUint32(record + 16 + field, true);
    const header = view.getUint32(local + 14 + field, true);
    if (
      (header !== 0 && header !== value) ||
      view.getUint32(descriptor + 4 + field, true) !== value
    )
      throw damaged();
  }
}

/** Reject ZIP64 and encrypted entries, cap declared sizes and
 * inflate `word/document.xml` to reject bombs before mammoth decodes them. */
export async function validateDocxArchive(buffer) {
  const view = new DataView(buffer);
  const end = findEnd(view);
  if (end < 0) throw damaged();
  const entries = view.getUint16(end + 10, true);
  const size = view.getUint32(end + 12, true);
  let cursor = view.getUint32(end + 16, true);
  if (
    view.getUint16(end + 4, true) ||
    view.getUint16(end + 6, true) ||
    view.getUint16(end + 8, true) !== entries ||
    entries === 0xffff ||
    size === 0xffffffff ||
    cursor === 0xffffffff ||
    entries > MAX_ENTRIES ||
    cursor + size !== end
  )
    throw damaged();
  const directory = cursor;
  let expanded = 0;
  let document = null;
  const decode = (offset, length) =>
    new TextDecoder().decode(
      new Uint8Array(view.buffer, view.byteOffset + offset, length),
    );
  for (let i = 0; i < entries; i++) {
    if (cursor + 46 > end || view.getUint32(cursor, true) !== 0x02014b50)
      throw damaged();
    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const compressed = view.getUint32(cursor + 20, true);
    const uncompressed = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const after = cursor + 46 + nameLength + extraLength + commentLength;
    if (
      after > end ||
      flags & 0x1 ||
      view.getUint16(cursor + 34, true) ||
      compressed === 0xffffffff ||
      uncompressed === 0xffffffff ||
      view.getUint32(cursor + 42, true) === 0xffffffff ||
      hasZip64Extra(view, cursor + 46 + nameLength, extraLength, end)
    )
      throw damaged();
    if (flags & 0x8) checkDescriptor(view, cursor, directory, decode);
    expanded += uncompressed;
    if (expanded > MAX_DECLARED_BYTES) throw damaged();
    const name = decode(cursor + 46, nameLength);
    if (name === DOCUMENT_PATH)
      document = {
        name,
        flags,
        uncompressed,
        method,
        compressed,
        localOffset: view.getUint32(cursor + 42, true),
      };
    cursor = after;
  }
  if (cursor !== end || !document) return;
  // The local header points to the real payload; declared sizes can lie.
  if (
    document.localOffset + 30 > end ||
    view.getUint32(document.localOffset, true) !== 0x04034b50
  )
    throw damaged();
  const localFlags = view.getUint16(document.localOffset + 6, true);
  if (localFlags !== document.flags) throw damaged();
  const nameLength = view.getUint16(document.localOffset + 26, true);
  const extraLength = view.getUint16(document.localOffset + 28, true);
  const extraStart = document.localOffset + 30 + nameLength;
  const dataStart = extraStart + extraLength;
  if (
    dataStart + document.compressed > directory ||
    decode(document.localOffset + 30, nameLength) !== document.name
  )
    throw damaged();
  // Some writers reserve an unused, zero-filled ZIP64 field even for small
  // entries. Only accept that placeholder with matching real 32-bit sizes.
  if (hasZip64Extra(view, extraStart, extraLength, directory)) {
    if (
      extraLength !== 20 ||
      view.getUint32(extraStart, true) !== 0x00100001 ||
      new Uint8Array(buffer, extraStart + 4, 16).some((byte) => byte !== 0) ||
      view.getUint32(document.localOffset + 18, true) !== document.compressed ||
      view.getUint32(document.localOffset + 22, true) !== document.uncompressed
    )
      throw damaged();
  }
  if (document.method === STORED) {
    if (document.compressed > MAX_DOCUMENT_BYTES) throw damaged();
    return;
  }
  if (document.method !== DEFLATE) throw damaged();
  const expandedSize = await inflateSize(
    new Uint8Array(
      view.buffer,
      view.byteOffset + dataStart,
      document.compressed,
    ),
  );
  if (
    (document.flags & 8 && expandedSize !== document.uncompressed) ||
    (expandedSize !== null && expandedSize > MAX_DOCUMENT_BYTES)
  )
    throw damaged();
}
