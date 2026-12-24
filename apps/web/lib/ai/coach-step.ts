// The one check on a "stuck" step from the AI, for its first answer and for every retry.
// It does not try to understand a step. It lets through one plain shape, and refuses the rest: a refused step costs one
// more question or gives our own small step. A long step that gets through costs the person.

export const MAX_STEP_MINUTES = 2;

/**
 * The shape, on the text exactly as the AI gave it: one line of ASCII words with one space between them, at most a comma
 * after a word, hyphens and straight apostrophes only inside words, and one period as the very last character.
 */
const WORD = "[A-Za-z0-9]+(?:['-][A-Za-z0-9]+)*";
const SHAPE = new RegExp(`^(?=[A-Za-z])${WORD}(?:,? ${WORD})*\\.$`);

/** The one way to name a time. It comes last, or before what it is for ("Take a minute to breathe."). */
const TIME = /\b(?:for|in|within|take|spend|pick|just|only) (?:(a|1|one) minute|(?:2|two) minutes)(?=\.$|, then stop\.$| to )/;

const TEENS = "ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen";
const TENS = "(?:twenty|thirty|forty|fourty|fifty|sixty|seventy|eighty|ninety)\\w*";
/** Any number or amount above two, or one that is not clear. */
const AMOUNT = `three|four|five|six|seven|eight|nine|${TEENS}|${TENS}|zero|hundreds?|thousands?|millions?|dozens?|couple|few|several|many|multiple|lots|half|halves|quarters?|all|whole|entire`;
/** Words that say a thing is done more than once, or that it has no clear end. */
const REPEAT = [
  "again|anew|twice|thrice|double|triple|more|another|extra|additional|further|\\w*times?|each|every|per|apiece|both",
  "repeat\\w*|redo|reread|rewrite|rounds?|sets|set of|blocks|intervals?|occasions?|sessions?|laps?|reps?|repetitions?|cycles?|series",
  "bursts?|sprints?|stints?|bouts?|spells?|chunks|segments?|periods?|attempts?|tries|turns|goes|passes",
  "on and on|keep|continu\\w*|constant\\w*|always|nonstop|non stop|endless\\w*|loop|over|until|till|while|plus|long|longer|forever|ages",
  "a bit|bits|or so|at least|minimum|about|around|almost|nearly|roughly|approximately|circa",
].join("|");
/** Every other time word, and any word for minutes that is not in `TIME`. */
const CLOCK = [
  "\\w*(?:minut|hour|sekund|segund|stund|fortnight|month|decade|centur|midnight|week|pomodoro)\\w*|mins?|secs?|seconds|(?<!the )second",
  "o'clock|oclock|hrs?|heures?|horas?|(?:mid|all|work|every)?days?|daily|overnight|years?|yearly|mornings?|afternoons?|evenings?|nights?|tonight|tomorrow|noon",
].join("|");
/** Signs of a list that need no mark: a letter on its own, a Roman number, "step one", a number with nothing after it. */
const LIST = "[b-hj-z]|ii|iii|iv|vi|(?:a|i),|steps? (?:1|2|one|two)|firstly|secondly|thirdly|(?:1|2|one|two)(?:[.,]| (?:and|then|or)\\b)";
const START = /^(?:1|2|one|two|first|second|third|step|next)\b/;
const NO = new RegExp(`(?<![\\w'])(?:${AMOUNT}|${REPEAT}|${CLOCK}|${LIST})(?![\\w'])`);
/** Next to a time, any other number may count it. A timer needs its time. */
const COUNT = /\b(?:1|2|one|two)\b/;

/** The minutes that a step names, 0 when it names none. Null when it is not a step that may be given. */
function saidMinutes(step: string): number | null {
  if (!SHAPE.test(step)) return null;
  const text = step.toLowerCase();
  const time = TIME.exec(text);
  const rest = time ? text.replace(time[0], " ") : text;
  // A digit is only ever a 1 or a 2 that stands alone. One comma, and one "and" or "then": more can be a list.
  if (/\d/.test(rest.replace(/(?<![\w'-])[12](?![\w'-])/g, "")) || (text.match(/,/g) ?? []).length > 1 || (text.match(/\b(?:and then|and|then)\b/g) ?? []).length > 1) return null;
  if (START.test(text) || (time ? COUNT.test(rest) : /\btimers?\b/.test(rest))) return null;
  // "a-gain" and "one-minute": a hyphen or an apostrophe hides no word, together or apart.
  if ([rest, rest.replace(/-/g, " "), rest.replace(/['-]/g, "")].some((view) => NO.test(view))) return null;
  return time ? (time[1] ? 1 : 2) : 0;
}

/** The minutes to show for a step that may be given, or null when it may not. Never less than its words say. */
export function stepMinutes(text: unknown, minutes: unknown): number | null {
  if (typeof text !== "string" || (minutes !== 1 && minutes !== MAX_STEP_MINUTES)) return null;
  const said = saidMinutes(text);
  return said === null ? null : Math.max(minutes, said);
}
export const isValidStep = (text: unknown, minutes: unknown) => stepMinutes(text, minutes) !== null;
