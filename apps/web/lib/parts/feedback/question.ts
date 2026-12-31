export function question(start: number, last: number, now: number) {
  const days = Math.floor((now - start) / 86400000);
  if (days >= 10 && last < 10) return 10;
  if (days >= 3 && last < 3) return 3;
  return 0;
}
