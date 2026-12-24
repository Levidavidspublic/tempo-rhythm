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
    .replace(/(\d)\s*′/g, "$1 minutes ")
    // "3×60" and "3 * 60" are "3 x 60". "30-60" is "30 to 60".
    .replace(/[×✕✖]|(?<=\d\s*)\*(?=\s*\d)/g, " x ")
    .replace(/(\d)\s*[-–—]\s*(?=\d)/g, "$1 to ");

/** The number that a run of number words says. "one hundred and eighty", "two and a half", "2 to 5".
 *  Two numbers that do not make one are a count of the other: "five 60" (second looks) is 300. */
function amount(run: string[]): number {
  let most = 0;
  let total = 0;
  // The word before, when it is a number that the next one can only multiply.
  let count = "";
  run.forEach((word, i) => {
    const last = count;
    count = "";
    if (word === "to" || word === "or") {
      most = Math.max(most, total);
      total = 0;
    } else if (SCALE.has(word)) total = Math.max(total, 1) * (SCALE.get(word) ?? 1);
    // "a few", "a couple" and "a half" are not one more. "three quarters" is three times a quarter.
    else if (/^an?$/.test(word) && run.length > 1) return;
    else if (/^quarters?$/.test(word) && NUMBERS.has(run[i - 1] ?? "") && !/^an?$/.test(run[i - 1]))
      total += (NUMBERS.get(run[i - 1]) ?? 0) * -0.75;
    else if (/^dozens?$/.test(word) && total) total *= 12;
    else if (word !== "and") {
      const value = digits(word) ? Number(word) : (NUMBERS.get(word) ?? 0);
      const oneNumber = /^(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)$/.test(last) && !digits(word) && value >= 1 && value < 10;
      total = last && !oneNumber ? total * value : total + value;
      count = word;
    }
  });
  return Math.max(most, total) || 1;
}

/** Do two numbers next to each other belong together? Not in "a minute and a half three times". */
const joined = (a = "", b = "") => isNumber(a) && isNumber(b) && (!/^(?:half|quarters?)$/.test(a) || /^an?$/.test(b));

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
  while (joined(words[from - 1], words[from]) || (/^(?:and|to|or)$/.test(words[from - 1] ?? "") && joined(words[from - 2], words[from])))
    from -= isNumber(words[from - 1]) ? 1 : 2;
  return { value: amount(words.slice(from, end + 1)), from };
}

const LONG = /^(?:(?:mid)?days?|weeks?|weekends?|fortnights?|months?|years?|decades?|mornings?|afternoons?|evenings?|nights?)$/;
/** Words that end the search for a quantity: "write a plan for the day" is not a day long. */
const APART = /^(?:the|this|that|last|next|your|my|for|from|in|on|to|about|with|each|every|by|at|before|after)$/;
const HEBREW_LONG = /(?<!\p{L})(?:ה?(?:שעה|שעות|שעתיים)|יום|יומיים|ימים|שבוע|שבועיים|שבועות|חודש|חודשיים|חודשים)(?!\p{L})/u;

/** Words for one turn of something that is done again. */
const ROUND =
  /^(?:times?|rounds?|sets?|reps?|repeats?|repetitions?|blocks?|intervals?|sessions?|sprints?|bursts?|chunks?|stretch(?:es)?|periods?|segments?|slots?|spells?|bouts?|cycles?|laps?|turns?|goes|go|passes|pass|bits?|parts?|pieces?|breaks?|timers?|occasions?|tries|attempts?)$/;
const UNIT = /^(?:s|m|secs?|seconds?|mins?|minutes?)$/;
const ORDINAL = new Map([["second", 2], ["third", 3], ["fourth", 4], ["fifth", 5], ["sixth", 6], ["seventh", 7], ["eighth", 8], ["ninth", 9], ["tenth", 10]]);
const EXTRA = /^(?:more|additional|extra|further|others?)$/;
/** Amounts that count nothing in particular: "read a few lines for one minute". */
const VAGUE = /^(?:an?|one|single|another|some|few|several|many|multiple|lots|plenty|couple|both|half|quarters?)$/;
/** A number after one of these is a name: "page 5". */
const NAMED = /^(?:pages?|chapters?|sections?|lines?|paragraphs?|steps?|questions?|numbers?|no|rooms?|versions?|files?|items?|exercises?|problems?|levels?|units?|tasks?|slides?|q|v|p)$/;

/** How often one sentence says to do its time: "3 blocks of", "five separate one-minute looks", "60 seconds x 3". */
function repeats(words: string[]): number {
  // By place, so that one number counts once.
  const counts = new Map<number, number>();
  const put = (at: number, value: number) => counts.set(at, Math.max(counts.get(at) ?? 1, value));
  const end = (from: number) => {
    let to = from;
    if (isNumber(words[to])) to++;
    while (to > from) {
      if (joined(words[to - 1], words[to])) to++;
      else if (/^(?:and|to|or)$/.test(words[to] ?? "") && joined(words[to - 1], words[to + 1])) to += 2;
      else break;
    }
    return to;
  };
  const timed = (from: number) => UNIT.test(words[end(from)] ?? "");
  /** "two more times" and "another two times" come on top of the first time. */
  const quantity = (from: number) => {
    const to = end(from);
    put(from, amount(words.slice(from, to)) + (words[from] === "another" || EXTRA.test(words[to] ?? "") ? 1 : 0));
  };
  /** The nearest quantity before `at` that is not itself a time. */
  const count = (at: number, reach: number) => {
    let found = before(words, at, reach, APART);
    // "five separate one-minute": step over the "one", which must stay close to its "minute".
    if (found && timed(found.from)) found = before(words, found.from, 3, APART);
    if (found && !timed(found.from)) quantity(found.from);
    return found;
  };
  words.forEach((word, i) => {
    const next = words[i + 1] ?? "";
    const more = EXTRA.test(next) ? 1 : 0;
    if (word === "twice") put(i, 2 + more);
    if (word === "thrice" || word === "triple") put(i, 3 + more);
    if (word === "double" || (word === "once" && more)) put(i, 2);
    if (/^(?:repeat(?:ed)?|again)$/.test(word)) put(i, 2);
    if (/^(?:over|again)$/.test(word) && next === "and" && words[i + 2] === word) put(i, Infinity);
    // "a third time", not "30-second rounds"
    if (ORDINAL.has(word) && ROUND.test(next) && (!isNumber(words[i - 1]) || /^an?$/.test(words[i - 1]))) put(i, ORDINAL.get(word) ?? 1);
    // "one more", "five of those", and "then another" with nothing after it
    if (isNumber(word) && !joined(words[i - 1], word) && !timed(i)) {
      const after = words[end(i)] ?? "";
      const last = words[end(i) + 1] ?? "";
      if (EXTRA.test(after) && !UNIT.test(last)) quantity(i);
      if (after === "of" && /^(?:them|those|these)$/.test(last)) quantity(i);
      if (word === "another" && /^(?:and|then)?$/.test(after)) quantity(i);
    }
    if (/^(?:x|times)$/.test(word) && isNumber(next) && !timed(i + 1)) quantity(i + 1);
    if (word === "x" && isNumber(words[i - 1])) count(i, 1);
    if (ROUND.test(word)) {
      const found = count(i, 4);
      // "in one-minute intervals", "in blocks of 60 seconds": nobody says when it ends.
      const many = /s$/.test(word) && !/^(?:times|sets|turns|goes|passes|pass|tries)$/.test(word);
      if (many && !counts.has(found?.from ?? -1)) {
        const single = UNIT.test(words[i - 1] ?? "") && isNumber(words[i - 2]) && !isNumber(words[i - 3]);
        if (single && ![...counts.keys()].some((at) => at < i)) put(i, Infinity);
        if (!found && next === "of" && isNumber(words[i + 2]) && timed(i + 2)) put(i, Infinity);
      }
    }
    if (!UNIT.test(word)) return;
    const own = before(words, i, 1);
    if (!own) return;
    // "3 pages of one minute"
    if (/^(?:of|lasting)$/.test(words[own.from - 1] ?? "")) count(own.from - 1, 3);
    // "five separate one-minute looks"
    if (!/s$/.test(word) && next && !/^(?:and|then|or)$/.test(next) && !APART.test(next)) {
      const outer = before(words, own.from, 3, /^(?:and|then|the|this|that|for|from|in|on|to|about|with|by|at|before|after)$/);
      if (outer && !timed(outer.from)) quantity(outer.from);
    }
  });

  // Any other number next to a time may count it: "for one minute with three friends in turn". Not when the time is
  // a limit for all of it: "write ten words in one minute".
  const times = words.flatMap((word, i) => (UNIT.test(word) ? [before(words, i, 6)?.from ?? i] : []));
  if (!times.length) return product(counts);
  const each = words.some((word) => /^(?:each|every|apiece|per)$/.test(word));
  const limit = times.every((from) => words.slice(Math.max(0, from - 2), from).some((word) => /^(?:in|within|under|inside)$/.test(word)));
  let free = false;
  words.forEach((word, i) => {
    if (!isNumber(word) || VAGUE.test(word) || times.includes(i) || NAMED.test(words[i - 1] ?? "")) return;
    if (joined(words[i - 1], word) || (/^(?:and|to|or)$/.test(words[i - 1] ?? "") && joined(words[i - 2], word))) return;
    free = true;
    if (each || !limit) quantity(i);
  });
  // "one minute on each shelf": nobody says how many.
  return each && !free ? Infinity : product(counts);
}
const product = (counts: Map<number, number>) => [...counts.values()].reduce((all, n) => all * Math.max(n, 1), 1);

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
  if (/דקה|דקות|שניות/.test(text) && /פעמים|סבבים|סטים|מקטעים/.test(text)) return Infinity;
  if ([...text.matchAll(/(\S+)\s*שניות/gu)].some((m) => Number(m[1]) > 120 || /מא|אלף/u.test(m[1]))) return Infinity;

  let sum = 0;
  // "Keep going" has no end.
  let times = /\b(?:keep (?:going|repeating|doing|at it)|on repeat|on (?:a )?loop)\b/.test(text) ? Infinity : 1;
  // One sentence at a time. The dot of "1.5" does not end one.
  for (const sentence of text.split(/[.!?;](?!\d)/)) {
    const words = sentence.match(/\d+(?:\.\d+)?|\p{L}+/gu) ?? [];
    times *= repeats(words);
    words.forEach((word, i) => {
      if (LONG.test(word) && before(words, i, 5, APART)) sum = Infinity;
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
      // "and a half", "and ½", "and three quarters"
      const and = /^(?:and|plus)$/.test(words[i + 1] ?? "") ? i + 2 : i + 1;
      let last = isNumber(words[and]) ? and + 1 : and;
      while (last > and && joined(words[last - 1], words[last])) last++;
      const part = last > and && !UNIT.test(words[last] ?? "") ? amount(words.slice(and, last)) : 0;
      if (part < 1) value += part;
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
  // A step with no time in it has nothing to repeat.
  return sum && sum * times;
}

const COUNT = "one|two|three|four|five|six|seven|eight|nine|ten";
const ORDER = `${COUNT}|first|second|third|fourth|fifth`;
/** The start of a list item: "1." "1)" "(1)" "[1]" "#1" "1:" "1 -" "a)" "ii." "One:" "One." "Step 1" */
const MARK = `(?:step\\s+(?:\\d+|${COUNT})\\b|#\\d{1,2}\\b|[(\\[#]?(?:\\d{1,2}\\s*(?:[.):\\]/](?=\\s+\\S|[^\\s\\d])|[-–—]\\s+(?=\\p{L}))|(?:\\p{L}|[ivx]{2,4})[.):\\]]\\s)|(?:${ORDER})(?:\\s*[.:)\\]]|\\s+[-–—])(?=\\s)|(?:${COUNT}|\\d{1,2}),(?=\\s+\\p{L}))`;
const FIRST = new RegExp(`^${MARK}`, "iu");
const ANY = new RegExp(`(?<=^|\\s)(?:${MARK}|[-*+–—](?=\\s))`, "giu");

/** Without Markdown and HTML around the words: "**1.** _Open_" is "1. Open". A bullet has a space after it, and stays. */
const unmarked = (text: string) =>
  text
    .replace(/<\/?\w[^<>]*>/g, "")
    .replace(/\\(?=[^\p{L}\d\s])/gu, "")
    .replace(/(?:^|(?<=\s))(?:#{1,6}|>)\s+/g, "")
    .replace(/[*_~`]+(?=\S)|(?<=\S)[*_~`]+/g, "")
    .trim();

/** More than one line, a line that starts like a list item, or two or more items in one line. */
export const isList = (words: string) => listed(words.trim()) || listed(unmarked(words));
function listed(text: string): boolean {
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
    // "Open the file. 2. Write the title.", and numbers with no mark: "1 Open the file 2 Write the title".
    /[.!?]\s+\(?\d{1,2}[.):](?=\s+\S|[^\s\d])/.test(text) ||
    /(?:^|\s)1\s+\p{Lu}.*\s2\s+\p{Lu}/u.test(text) ||
    /^first(?:ly)?\b.*\b(?:then|second(?:ly)?|next|after that)\b/i.test(text) ||
    /;\s*\S/.test(text)
  );
}
