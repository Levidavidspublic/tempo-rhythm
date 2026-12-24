// The one check on a "stuck" step from the AI, for its first answer and for every retry.
// It does not try to understand a step. It lets through only what is plainly one short action, and refuses the rest:
// a refused step costs one more question or gives our own small step. A long step that gets through costs the person.

export const MAX_STEP_MINUTES = 2;

const UNITS = "one|two|three|four|five|six|seven|eight|nine";
const TEENS = "ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen";
const TENS = "twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety";
const VALUES = new Map<string, number>([
  ...`${UNITS}|${TEENS}`.split("|").map((word, i): [string, number] => [word, i + 1]),
  ...TENS.split("|").map((word, i): [string, number] => [word, (i + 2) * 10]),
  ["a", 1],
  ["an", 1],
  ["half", 0.5],
  ["quarter", 0.25],
  ["quarters", 0.25],
]);

const SMALL = `(?:(?:${TENS})(?: (?:${UNITS}))?|${TEENS}|${UNITS})`;
const PART = "(?: (?:and )?(?:(?:an? |one )?(?:half|quarter)|three quarters|0\\.\\d+))";
/** One number that can be read in one way only. */
const NUMBER = `(?:\\d+(?:\\.\\d+)?|(?:an?|one) hundred(?:(?: and)? ${SMALL})?|half(?: an?)?|${SMALL}|an?)`;
const TIME = new RegExp(`(?<![\\w.])(${NUMBER})(${PART})? (?:(?:full|whole|quiet|single|short) )?(minutes?|mins?|m|seconds?|secs?|s)(?![\\w])(${PART}(?! \\w))?`, "g");
function value(words = ""): number {
  let sum = 0;
  for (const word of words.trim().split(" ")) {
    if (word === "hundred") sum = Math.max(sum, 1) * 100;
    else if (/^quarters$/.test(word)) sum = 0.75;
    else if (/^(?:half|quarter)$/.test(word)) sum = VALUES.get(word) ?? 0;
    else if (/^\d/.test(word)) sum += Number(word);
    else sum += VALUES.get(word) ?? 0;
  }
  return sum;
}

/** Words that say a thing is done more than once, or that a time has no clear end. */
const REPEAT = new RegExp(
  `\\b(?:${[
    "again|twice|thrice|double|triple|once more|more|another|extra|additional|further|times?|each|every|per|apiece|both",
    "repeat\\w*|rounds?|sets|set of|blocks|intervals?|occasions?|sessions?|laps?|reps?|repetitions?|cycles?|series",
    "bursts?|sprints?|stints?|bouts?|spells?|chunks|segments?|periods?|attempts?|tries|turns|goes|passes",
    "keep|continue\\w*|continuous\\w*|loop|over|until|till|while|plus|then rest",
    "a bit|bits|or so|or longer|longer|at least|minimum|about|around|almost|nearly|roughly|approximately|circa",
    "x ?\\d\\w*|\\d+ ?x",
  ].join("|")})\\b`
);
/** An hour, a day and everything longer. */
const LONG =
  /hour|fortnight|month|pomodoro|decade|centur|overnight|midnight|\b(?:h|hrs?|(?:mid|all|work)?days?|daily|\w*week\w*|years?|yearly|mornings?|afternoons?|evenings?|nights?|tonight|tomorrow|noon)\b/;
/** A time word that is not an amount we can read, also in the languages closest to English. */
const UNCLEAR = /minut|\bmins?\b|\bsecs?\b|\bseconds\b|sekund|segund|stund|\bheures?\b|\bhoras?\b|(?<=\d )[ms]\b/;
const COUNT = `(?:\\d+(?:\\.\\d+)?|${UNITS}|${TEENS}|${TENS}|hundreds?|thousands?|dozens?|couple|pair|few|several|many|multiple|lots|half|quarters?)`;

/** Hebrew steps may name one or two minutes, and no other time, number or count. */
const HEBREW_TIME = /שתי דקות|דקה(?: אחת)?/;
const HEBREW_NO =
  /\d|דק|שני(?:ה|ות)|שעה|שעות|שעתיים|(?:^|[^\p{L}])ה?(?:יום|ימים|יומיים|שבוע|שבועות|שבועיים|חודש|חודשים|חודשיים|שנה|בוקר|ערב|לילה|מחר)(?!\p{L})|רבע|חצי|פעם|פעמ|שוב|כל |עוד|סבב|סט|לפחות|בערך|עד |שלוש|ארבע|חמש|שש|שבע|שמונ|תשע|עשר|אחד\.|ראשית|שנית/u;

/** Lower case, no accents, digits for fractions, one space between words. "2½" is "2.5" and "1m30s" is "1 m 30 s". */
const plain = (text: string) =>
  text
    .replace(/(\d*)\s*([¼-¾⅐-⅞])/gu, (_all, whole: string, part: string) => {
      const [top, bottom] = part.normalize("NFKC").split("⁄").map(Number);
      return ` ${Number(whole) + top / bottom} `;
    })
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)/g, (_all, whole: string | undefined, top: string, bottom: string) =>
      String(Number(whole ?? 0) + Number(top) / (Number(bottom) || 1))
    )
    .replace(/(\d),(?=\d{3}(?!\d))/g, "$1")
    .replace(/(\d),(?=\d)/g, "$1.")
    .replace(/(\d)\s*[-–—]\s*(?=\d)/g, "$1 to ")
    .replace(/(?<=\d)(?=\p{L})|(?<=\p{L})(?=\d)/gu, " ")
    .replace(/(?<!\d)\.|\.(?!\d)|[^\p{L}\d.]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Minutes that the words of a step name: 0 when they name no time, null when the time or its count is not clear. */
export function saidMinutes(step: string): number | null {
  const text = plain(step);
  if (/\p{Script=Hebrew}/u.test(text)) {
    const time = HEBREW_TIME.exec(text)?.[0];
    if (HEBREW_NO.test(time ? text.replace(time, " ") : text)) return null;
    return time ? (time.startsWith("שתי") ? 2 : 1) : 0;
  }
  if (REPEAT.test(text) || LONG.test(text)) return null;
  const found = [...text.matchAll(TIME)];
  if (found.length > 1) return null;
  if (!found.length) return UNCLEAR.test(text) || (/\btimers?\b/.test(text) && new RegExp(`\\b${COUNT}\\b`).test(text)) ? null : 0;

  const [all, number, part, unit, after] = found[0];
  const before = text.slice(0, found[0].index);
  const rest = text.slice((found[0].index ?? 0) + all.length);
  if (UNCLEAR.test(`${before} | ${rest}`) || new RegExp(`^ (?:or\\b|to (?:an?|${COUNT})\\b|and (?:an?|one)\\b)`).test(rest) || /\b(?:or|to|than)\s*$/.test(before.replace(/\b(?:up|down) to $/, ""))) return null;
  if (/\ball\b/.test(`${before} ${rest}`)) return null;
  // "one-minute looks": nobody says how many.
  if (!/s$/.test(unit) && /^ (?!as\b|is\b|its\b|this\b|across\b)\w+s\b/.test(rest)) return null;
  // Any other number may count the time. Not when the time is a limit for all of it ("ten words in one minute"), and
  // not the name of a page.
  const limit = /\b(?:in|within) $/.test(before);
  const others = `${before} | ${rest}`.replace(/\b(?:page|chapter|line|section|question|room|slide) \d+\b/g, " ").replace(/\bone\b/g, " ");
  if (!limit && new RegExp(`\\b${COUNT}\\b`).test(others)) return null;
  return (value(number) + value(part) + value(after)) / (/^s/.test(unit) ? 60 : 1);
}

const FIRST = `(?:\\d+|${UNITS}|${TEENS}|first(?:ly)?|second(?:ly)?|third(?:ly)?|step)`;
/** A dot that does not end a sentence: in "1.5" and in the name of a file. */
const INNER_DOT = /(?<=\d)\.(?=\d)|(?<=[\p{L}\d_-])\.(?=(?:txt|md|pdf|docx?|odt|rtf|csv|xlsx?|pptx?|html?|json|xml|jpe?g|png|gif|zip|pages|key|numbers|com|org|net)(?![\p{L}\d]))/giu;

/** One sentence on one line, with no mark that a list could use. */
function isOneSentence(text: string): boolean {
  // Only letters, digits and the signs of a plain sentence. No bullets, arrows, tags, boxes or hidden characters.
  if (!/^[\p{Script=Latin}\p{Script=Hebrew}\p{M}0-9 ¼-¾⅐-⅞.,!?'’ʼ"“”()/%&@*_`~\p{Pd}]+$/u.test(text) || /[^\P{N}0-9¼-¾⅐-⅞]/u.test(text)) return false;
  // One word or phrase in bold is fine. More than one can be the parts of a list, and so can a bold number.
  const marks = text.match(/[*`~]+|(?<![\p{L}\d])_+|_+(?![\p{L}\d])/gu) ?? [];
  // A mark with a space after it, at the start of a word, is a bullet.
  if (marks.length > 2 || /~\s*\d|\d\s*[*~]+\s*\d|(?:^|\s)[*_`~]+\s/.test(text)) return false;
  if (new RegExp(`[*_\`~]\\s*\\(?(?:${FIRST}|\\p{L})[.:),]*\\s*[*_\`~]`, "iu").test(text)) return false;
  const words = text.replace(/[*`~]+|(?<![\p{L}\d])_+|_+(?![\p{L}\d])/gu, "").trim();
  const inner = words.replace(/[.!?](["'”’)]*)$/, "$1").replace(INNER_DOT, "");
  if (/[.!?:;]/.test(inner)) return false;
  // A dash with a space next to it, or a third part after commas, can be a list.
  if (/^\p{Pd}|\s\p{Pd}|\p{Pd}\s/u.test(inner) || (inner.match(/,/g) ?? []).length > 1) return false;
  if (new RegExp(`^["'“(]*(?:\\d|${FIRST}(?![\\p{L}\\d]))`, "iu").test(inner)) return false;
  return !new RegExp(`(?<![\\p{L}\\d])(?:(?:${FIRST}|\\p{L})\\s*[),](?!\\d)|step\\s+(?:\\d|${UNITS}))`, "iu").test(inner);
}

/** The minutes to show for a step that may be given, or null when it may not. Never less than its words say. */
export function stepMinutes(text: unknown, minutes: unknown): number | null {
  if (typeof text !== "string" || (minutes !== 1 && minutes !== 2) || !isOneSentence(text.trim())) return null;
  const said = saidMinutes(text);
  return said === null || said > MAX_STEP_MINUTES ? null : Math.max(minutes, Math.ceil(said));
}
export const isValidStep = (text: unknown, minutes: unknown) => stepMinutes(text, minutes) !== null;
