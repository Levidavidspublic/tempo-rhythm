// Use the same groups for approved source indexing and playback. Fixed help
// bypasses segmentation so it always uses the existing complete line.
export function speechGroups(sentences: readonly string[]): string[][] {
  const groups: string[][] = [];
  for (const text of sentences) {
    let rest = text.trim();
    while (rest) {
      let end = Math.min(200, rest.length);
      if (end < rest.length) {
        const space = rest.lastIndexOf(" ", end);
        if (space > 0) end = space;
        else if (/[\uD800-\uDBFF]/.test(rest[end - 1])) end--;
      }
      if (!groups.length || groups[groups.length - 1].length === 30) groups.push([]);
      groups[groups.length - 1].push(rest.slice(0, end).trimEnd());
      rest = rest.slice(end).trimStart();
    }
  }
  return groups;
}
