/** A ZIP comment can itself contain an end signature. Check the directory before trusting it. */
export function zipDirectory(view: DataView, maxEntries = 65535) {
  const u16 = (at: number) => view.getUint16(at, true);
  const u32 = (at: number) => view.getUint32(at, true);
  const last = view.byteLength - 22;
  const first = Math.max(0, last - 65535);
  for (let end = last; end >= first; end--) {
    if (u32(end) !== 0x06054b50 || end + u16(end + 20) !== last) continue;
    const count = u16(end + 10);
    const start = u32(end + 16);
    const size = u32(end + 12);
    if (!count || count > maxEntries || count !== u16(end + 8) || start + count * 46 > end) continue;
    // Some writers omit the size. In either case walk exactly count entries up to the end record.
    if (size && start + size !== end) continue;
    let at = start;
    let entries = 0;
    while (entries < count && at + 46 <= end && u32(at) === 0x02014b50) {
      at += 46 + u16(at + 28) + u16(at + 30) + u16(at + 32);
      entries++;
    }
    if (entries === count && at === end) return { start, count, end };
  }
  return null;
}
