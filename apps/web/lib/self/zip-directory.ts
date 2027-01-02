/** A ZIP comment can itself contain an end signature. Check the directory before trusting it. */
export function zipDirectory(view: DataView, maxEntries = 65535) {
  const u16 = (at: number) => view.getUint16(at, true);
  const u32 = (at: number) => view.getUint32(at, true);
  const u64 = (at: number) => Number(view.getBigUint64(at, true));
  const last = view.byteLength - 22;
  const first = Math.max(0, last - 65535);
  for (let end = last; end >= first; end--) {
    if (u32(end) !== 0x06054b50 || end + u16(end + 20) > last) continue;
    let count = u16(end + 10);
    let start = u32(end + 16);
    let size = u32(end + 12);
    if (maxEntries < 65535 && count !== u16(end + 8)) continue; // Only the capped skills reader requires matching counts.
    // A ZIP64 end record and its locator follow the directory, outside its size.
    let limit = end;
    if (end >= 76 && u32(end - 20) === 0x07064b50) {
      const record = u64(end - 12);
      if (record + 56 > end - 20 || u32(record) !== 0x06064b50 || record + 12 + u64(record + 4) !== end - 20) continue;
      limit = record;
      count = u64(record + 32);
      if (count !== u64(record + 24)) continue;
      size = u64(record + 40);
      start = u64(record + 48);
    }
    if (count > maxEntries || start + count * 46 > limit || start + size > limit) continue;
    if (!count && (start || size || limit)) continue;
    let at = start;
    let entries = 0;
    while (entries < count && at + 46 <= limit && u32(at) === 0x02014b50) {
      at += 46 + u16(at + 28) + u16(at + 30) + u16(at + 32);
      entries++;
    }
    if (entries !== count || at > limit) continue;
    // Some writers omit the size. Others count the optional digital signature in it.
    if (at + 6 <= limit && u32(at) === 0x05054b50) {
      if (at + 6 + u16(at + 4) !== limit) continue;
    } else if (at !== limit && !(at + 4 === limit && u32(at) === 0)) continue;
    if (!size || start + size === at || start + size === limit) return { start, count, end };
  }
  return null;
}
