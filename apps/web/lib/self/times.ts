import { words } from "../time/words";

/** When each import was made. Two of the same minute also get their seconds, and two of the same second a number. */
export function importTimes(made: readonly number[], zone: string): string[] {
  const say = words(zone);
  const clock = new Intl.DateTimeFormat(undefined, { timeZone: zone, hour: "numeric", minute: "2-digit", second: "2-digit" });
  const plain = made.map(say.when);
  const exact = made.map((ms, i) => (plain.filter((text) => text === plain[i]).length > 1 ? plain[i].replace(say.time(ms), clock.format(ms).replace(/\s/g, " ")) : plain[i]));
  return exact.map((text, i) => {
    const same = exact.flatMap((other, at) => (other === text ? [at] : []));
    // The list has the newest first, so the oldest of them is number 1.
    return same.length > 1 ? `${text} (${same.length - same.indexOf(i)})` : text;
  });
}
