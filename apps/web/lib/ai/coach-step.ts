// Reads the words of a "stuck" step: how long they say it takes, and whether they are a list.
// A step that is refused costs one more question to the AI. A long step that gets through costs the person.
// So when the words can be read in two ways, the longer one counts.

const NUMBERS = new Map<string, number>([
  ..."zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen"
    .split(" ")
    .map((word, n): [string, number] => [word, n]),
  ..."twenty thirty forty fifty sixty seventy eighty ninety".split(" ").map((word, n): [string, number] => [word, (n + 2) * 10]),
  ["a", 1], ["an", 1], ["another", 1], ["single", 1], ["couple", 2], ["pair", 2], ["both", 2], ["few", 3], ["some", 3],
  ["several", 7], ["many", 10], ["multiple", 10], ["lots", 10], ["plenty", 10], ["dozen", 12], ["dozens", 24],
  ["half", 0.5], ["quarter", 0.25], ["quarters", 0.25],
]);
const SCALE = new Map([["hundred", 100], ["hundreds", 100], ["thousand", 1000], ["thousands", 1000]]);
const digits = (word: string) => /^\d/.test(word);
const isNumber = (word = "") => digits(word) || NUMBERS.has(word) || SCALE.has(word);

/** "2½", "2 1/2" and "1,5" become 2.5 and 1.5. "5min" becomes "5 min", and "1:30" becomes "1.5 minutes". */
const plain = (step: string) =>
  step
    .replace(/(\d*)\s*([¼-¾⅐-⅞])/g, (_all, whole: string, part: string) => {
      const [top, bottom] = part.normalize("NFKC").split("⁄").map(Number);
      return ` ${Number(whole) + top / bottom} `;
    })
    .normalize("NFKC")
    .toLowerCase()
    .replace(/(?:(\d+)\s+(?:and\s+)?)?(\d+)\s*[/⁄]\s*(\d+)/g, (_all, whole: string | undefined, top: string, bottom: string) =>
      String(Number(whole ?? 0) + Number(top) / (Number(bottom) || 1))
    )
    .replace(/(\d),(?=\d{3}(?!\d))/g, "$1")
    .replace(/(\d),(?=\d)/g, "$1.")
    .replace(/(?<![\d.])\.(?=\d)/g, "0.")
    .replace(/(\d+):(\d\d)(?::(\d\d))?(?!\d)/g, (_all, a: string, b: string, c?: string) =>
      ` ${c ? Number(a) * 60 + Number(b) + Number(c) / 60 : Number(a) + Number(b) / 60} minutes `
    )
    .replace(/(\d)\s*′/g, "$1 minutes ");

/** The number that a run of number words says. "one hundred and eighty", "two and a half", "2 to 5", "three 1". */
function amount(run: string[]): number {
  let most = 0;
  let total = 0;
  run.forEach((word, i) => {
    if (word === "to" || word === "or") {
      most = Math.max(most, total);
      total = 0;
    } else if (SCALE.has(word)) total = Math.max(total, 1) * (SCALE.get(word) ?? 1);
    // "a few", "a couple" and "a half" are not one more. "three quarters" is three times a quarter.
    else if (/^an?$/.test(word) && run.length > 1) return;
    else if (/^quarters?$/.test(word) && NUMBERS.has(run[i - 1] ?? "") && !/^an?$/.test(run[i - 1]))
      total += (NUMBERS.get(run[i - 1]) ?? 0) * -0.75;
    else if (/^dozens?$/.test(word) && total) total *= 12;
    else total += digits(word) ? Number(word) : (NUMBERS.get(word) ?? 0);
  });
  return Math.max(most, total) || 1;
}

/** The last quantity before word `at`, at most `reach` other words back. Null when there is none. */
function before(words: string[], at: number, reach: number, stop?: RegExp): { value: number; from: number } | null {
  let end = at - 1;
  while (end >= 0 && !isNumber(words[end])) {
    if (at - end > reach || stop?.test(words[end])) return null;
    end--;
  }
  if (end < 0) return null;
  let from = end;
  // "two and a half", "5 to 10" and "one or two" are one quantity.
  while (isNumber(words[from - 1]) || (/^(?:and|to|or)$/.test(words[from - 1] ?? "") && isNumber(words[from - 2])))
    from -= isNumber(words[from - 1]) ? 1 : 2;
  return { value: amount(words.slice(from, end + 1)), from };
}

const LONG = /^(?:(?:mid)?days?|weeks?|weekends?|fortnights?|months?|years?|decades?|mornings?|afternoons?|evenings?|nights?)$/;
/** Words that end the search for a quantity: "write a plan for the day" is not a day long. */
const APART = /^(?:the|this|that|last|next|your|my|for|from|in|on|to|about|with|each|every|by|at|before|after)$/;
const HEBREW_LONG = /(?<!\p{L})(?:ה?(?:שעה|שעות|שעתיים)|יום|יומיים|ימים|שבוע|שבועיים|שבועות|חודש|חודשיים|חודשים)(?!\p{L})/u;

/** Minutes that the words of a step ask for, all together. Infinity for an hour, a day, and a time with no end. */
export function saidMinutes(step: string): number {
  const text = plain(step);
  if (/(?<!\p{L})(?:half-?)?(?:hours?|hourly|hrs?|pomodoros?|overnight)(?!\p{L})|\d\s*h(?![\p{L}\d])/u.test(text)) return Infinity;
  if (/\b(?:all|whole|entire|full|rest of the|rest of your|spend the|spend this|spend your|take the|through the|throughout the|for)[\s-]+(?:days?|weeks?|weekends?|months?|years?|mornings?|afternoons?|evenings?|nights?)\b/.test(text))
    return Infinity;
  if (/\b(?:until|till)\s+(?:\d|noon|midnight|tomorrow|tonight|later|lunch|dinner|bedtime|(?:the |this )?(?:morning|afternoon|evening|night|weekend)|next\b|(?:mon|tues|wednes|thurs|fri|satur|sun)day)/.test(text))
    return Infinity;
  if (HEBREW_LONG.test(text)) return Infinity;
  // Hebrew minutes: only "two minutes" is short enough.
  if ([...text.matchAll(/(\S*)\s*(?:דקות|דק['׳])(\s+וחצי)?/gu)].some((m) => m[2] || !/^ל?(?:[12]|שתי)$/u.test(m[1]))) return Infinity;
  if ([...text.matchAll(/(\S+)\s*שניות/gu)].some((m) => Number(m[1]) > 120 || /מא|אלף/u.test(m[1]))) return Infinity;

  let sum = 0;
  let times = 1;
  // One sentence at a time. The dot of "1.5" does not end one.
  for (const sentence of text.split(/[.!?;](?!\d)/)) {
    const words = sentence.match(/\d+(?:\.\d+)?|\p{L}+/gu) ?? [];
    words.forEach((word, i) => {
      if (LONG.test(word) && before(words, i, 5, APART)) sum = Infinity;
      if (/^(?:times|rounds?|sets?|reps?)$/.test(word)) times = Math.max(times, before(words, i, 2, APART)?.value ?? 1);
      if (word === "twice") times = Math.max(times, 2);
      // "Set a timer for ten": a timer with no unit is in minutes.
      if (/^timers?$/.test(word) && /^(?:for|to|at|of)$/.test(words[i + 1] ?? "") && isNumber(words[i + 2])) {
        let end = i + 3;
        while (isNumber(words[end])) end++;
        if (!words.slice(end, end + 6).some((w) => /^(?:s|m|secs?|seconds?|mins?|minutes?)$/.test(w))) sum += amount(words.slice(i + 2, end));
      }
      const minutes = /^(?:minutes?|mins?)$/.test(word) || (word === "m" && digits(words[i - 1] ?? ""));
      const seconds = /^(?:seconds?|secs?)$/.test(word) || (word === "s" && digits(words[i - 1] ?? ""));
      if (!minutes && !seconds) return;
      const found = before(words, i, 6);
      let value = found?.value ?? 0;
      // "for minutes" has no number and no end.
      if (!found && words[i - 1] === "for" && /s$/.test(word)) value = Infinity;
      if (words[i + 1] === "and" && words[i + 2] === "a" && /^(?:half|quarter)$/.test(words[i + 3] ?? ""))
        value += NUMBERS.get(words[i + 3]) ?? 0;
      // "a minute or five", "set the minutes to 10"
      if (/^(?:or|to)$/.test(words[i + 1] ?? "") && isNumber(words[i + 2]) && !/^(?:s|seconds?|secs?)$/.test(words[i + 3] ?? ""))
        value = Math.max(value, amount([words[i + 2]]));
      if (seconds) value /= 60;
      // "more than two minutes", "two minutes or more", "two or more minutes"
      const near = [...words.slice(Math.max(0, (found?.from ?? i) - 3), found?.from ?? i), ...words.slice(i + 1, i + 3)].join(" ");
      const between = found ? words.slice(found.from, i).join(" ") : "";
      if (value >= 2 && (/\b(?:more than|longer than|over|at least|minimum|or (?:more|longer)|plus)\b/.test(near) || /\bor more\b/.test(between)))
        value = Infinity;
      sum += value;
    });
  }
  return sum * times;
}

const COUNT = "one|two|three|four|five|six|seven|eight|nine|ten";
/** The start of a list item: "1." "1)" "(1)" "[1]" "#1" "1:" "1 -" "a)" "ii." "One:" "Step 1" */
const MARK = `(?:step\\s+(?:\\d+|${COUNT})\\b|#\\d{1,2}\\b|[(\\[#]?(?:\\d{1,2}\\s*(?:[.):\\]/](?=\\s*\\p{L})|[-–—]\\s+(?=\\p{L}))|(?:\\p{L}|[ivx]{2,4})[.):\\]]\\s)|(?:${COUNT}|first|second|third)\\s*[:)])`;
const FIRST = new RegExp(`^${MARK}`, "iu");
const ANY = new RegExp(`(?<=^|\\s)(?:${MARK}|[-*+–—](?=\\s))`, "giu");

/** More than one line, a line that starts like a list item, or two or more items in one line. */
export function isList(words: string): boolean {
  const text = words.trim();
  // "(page 2)" is not the mark "2)".
  const open = text.replace(/\((?!(?:\d{1,2}|\p{L})\))[^()]*\)/gu, " ");
  return (
    /[\r\n\u2028\u2029]/.test(text) ||
    // Signs that only lists use: bullets, boxes, arrows, circled numbers and keycaps.
    /[•‣▪▫◦●○■□☐☑✓✔➔→►▶·\u2460-\u24ff\u2776-\u2793]|\u20e3/u.test(text) ||
    /<(?:li|ol|ul|br)\b/i.test(text) ||
    /^[-*+–—]/.test(text) ||
    FIRST.test(text) ||
    /(?:^|\s)(?:\d{1,2}|\p{L})\)\s*\p{L}/u.test(open) ||
    (text.match(ANY) ?? []).length > 1 ||
    /^first(?:ly)?\b.*\b(?:then|second(?:ly)?|next|after that)\b/i.test(text) ||
    /;\s*\S/.test(text)
  );
}
