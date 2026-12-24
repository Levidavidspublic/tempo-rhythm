// The one check on a "stuck" step from the AI, for its first answer and for every retry.
// It does not look for bad words. A step passes only when every word is on a short list here and the words stand in one
// of a few orders. So a time, a number, a list or a repeat that nobody thought of is refused like any other unknown word.
// A refused step costs one more question or gives our own small step. A long step that gets through costs the person.

export const MAX_STEP_MINUTES = 2;
const MAX_WORDS = 12;

const list = (words: string) => words.split(" ");
/**
 * Every word a step may have, next to the small ones in the order below. The prompt shows these lists to the AI.
 * Never add a word that can name a time, an amount or a repeat.
 */
export const STEP_WORDS = {
  /** What someone can do without a thing. */
  alone: list("read write look stand sit stretch breathe go walk"),
  /** What someone does with a thing. */
  actions: list(
    "open close read write type find pick choose put place move grab get bring click tap press save copy paste print draw underline circle highlight name label fold unfold fill empty wash rinse wipe drink turn plug unplug add delete remove check"
  ),
  things: list(
    "file folder document page title heading line sentence word paragraph note notes notebook list table report letter form email message draft outline question name book chapter essay slide paper pen pencil desk chair door window drawer box bag bin cup glass bottle water plate sink bed lamp phone laptop computer screen keyboard browser tab app link website inbox picture photo key shirt shoes coat towel shelf floor plant mail envelope receipt bill invoice project task"
  ),
  /** What a thing may be like. The name of another thing may stand there too ("the report file"). */
  kinds: list("rough short small new blank messy plain main top bottom left right nearest big easy to-do shopping tax"),
};

const any = (words: readonly string[]) => `(?:${words.join("|")})`;
const { alone, actions, things, kinds } = STEP_WORDS;
const KIND = any([...kinds, ...things]);
const THING = `(?:it|this|that|(?:the|your|a|an|this|that|some) (?:${KIND} ){0,2}${any(things)}(?: of (?:the|your|this|that) (?:${KIND} )?${any(things)})?)`;
const WAY = "(?:up|down|out loud|out|away|off|aloud)";
const ACTION = `(?:${any(alone)}|${any(actions)}(?: ${WAY})? ${THING})(?: ${WAY})?(?: (?:into|onto|to|with|under) ${THING})?`;
/** The one way to name a time, and only as the last words. */
const TIME = "for (?:(?:a|one|1) minute|(?:two|2) minutes)";
/** One or two actions, or a timer, which always needs its time. */
const STEP = new RegExp(`^(?:${ACTION}(?: and ${ACTION})?(?: ${TIME})?|(?:set|start) (?:a|the|your) timer ${TIME})\\.$`);

/** The minutes that a step names, 0 when it names none. Null when it is not a step that may be given. */
function saidMinutes(step: string): number | null {
  // Only ASCII, before the case is folded: other letters can turn into ASCII ones.
  if (!/^[A-Za-z0-9 .-]+$/.test(step) || step.split(" ").length > MAX_WORDS) return null;
  const text = step.toLowerCase();
  if (!STEP.test(text)) return null;
  return / minutes\.$/.test(text) ? 2 : / minute\.$/.test(text) ? 1 : 0;
}

/** The minutes to show for a step that may be given, or null when it may not. Never less than its words say. */
export function stepMinutes(text: unknown, minutes: unknown): number | null {
  if (typeof text !== "string" || (minutes !== 1 && minutes !== MAX_STEP_MINUTES)) return null;
  const said = saidMinutes(text);
  return said === null ? null : Math.max(minutes, said);
}
export const isValidStep = (text: unknown, minutes: unknown) => stepMinutes(text, minutes) !== null;
