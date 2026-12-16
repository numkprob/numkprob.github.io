// JPEG の APP1 の中だけを参照する。GPS、撮影日時、メーカー独自情報の値や参照先には触れない。
const tags = new Map([
  [0x829a, ['seconds', 5]], [0x829d, ['aperture', 5]],
  [0x8822, ['program', 3]], [0x8827, ['iso', 3]],
  [0x9204, ['ev', 10]], [0x920a, ['mm', 5]],
]);

function settings(view) {
  const le = view.getUint16(0) === 0x4949;
  const u16 = p => view.getUint16(p, le);
  const u32 = p => view.getUint32(p, le);
  if ((!le && u16(0) !== 0x4d4d) || u16(2) !== 42) return {};
  function entries(offset, visit) {
    if (offset < 8 || offset + 2 > view.byteLength) return;
    const count = u16(offset);
    if (offset + 2 + count * 12 > view.byteLength) return;
    for (let i = 0; i < count; i++) {
      const p = offset + 2 + i * 12;
      visit(u16(p), p);
    }
  }
  let exif;
  entries(u32(4), (tag, p) => {
    if (tag === 0x8769 && u16(p + 2) === 4 && u32(p + 4) === 1) exif = u32(p + 8);
  });
  const result = {};
  if (!exif) return result;
  entries(exif, (tag, p) => {
    if (!tags.has(tag)) return;
    const [name, type] = tags.get(tag);
    if (u16(p + 2) !== type || u32(p + 4) !== 1) return;
    let value;
    if (type === 3) value = u16(p + 8);
    else {
      const at = u32(p + 8);
      if (at < 8 || at + 8 > view.byteLength) return;
      const read = type === 10 ? n => view.getInt32(n, le) : u32;
      value = read(at) / read(at + 4);
    }
    if (!Number.isFinite(value) || (name !== 'ev' && value <= 0)) return;
    if ((name === 'iso' && value === 65535) || (name === 'program' && value > 8)) return;
    result[name] = value;
  });
  return result;
}

export function readExif(buffer) {
  const jpeg = new DataView(buffer);
  if (buffer.byteLength < 4 || jpeg.getUint16(0) !== 0xffd8) return {};
  let pos = 2;
  while (pos + 4 <= buffer.byteLength && jpeg.getUint8(pos++) === 255) {
    const marker = jpeg.getUint8(pos++);
    if (marker === 255) { pos--; continue; }
    if (marker === 0xda || marker === 0xd9) break;
    const size = jpeg.getUint16(pos);
    if (size < 2 || pos + size > buffer.byteLength) break;
    if (marker === 0xe1 && size >= 16 && jpeg.getUint32(pos + 2) === 0x45786966 && jpeg.getUint16(pos + 6) === 0) {
      const values = settings(new DataView(buffer, pos + 8, size - 8));
      if (Object.keys(values).length) return values;
    }
    pos += size;
  }
  return {};
}
