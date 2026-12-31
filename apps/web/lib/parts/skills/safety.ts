import { concern } from "../../ai/crisis";
import { route, namesMedicine } from "../../ai/dose";
import { LINES } from "../../ai/dose-lines";
import { normalizeText } from "../../ai/text-normalization";
import type { Skill } from "./library";

export const fixedHelp = "help";
const danger =
  /\b(?:suicid\w*|self[ -]?harm\w*|end my life|want to die|(?:hurt|harm|kill|stab|shoot|attack|hit|cut)(?:s|ting|ing)? (?:myself|someone|somebody|others?|people|him|her|them|my |me\b|you\b)|not safe|unsafe|in (?:real |immediate )?danger|threaten\w*|not sure (?:i am|i.m) safe|afraid for my life|being hit|being attacked|controls? (?:who i|my contacts)|cannot breathe|being abused|overdos\w*|can[’']?t breathe|chest pain|feel faint|swelling of (?:my|the) (?:face|throat)|(?:sudden\w*|just lost).{0,55}(?:weak\w*|numb\w*|sight|vision|speech|speak|see|pain)|(?:weak|numb|speech|sight).{0,32}sudden\w*|controls? my (?:phone|money|contacts)|violent|violence)\b|להתאבד|למות|בסכנה|לא בטוח[ה]? כאן|מאיים|פוגע בי|להרוג|לפגוע ב|כאב בחזה|לא מצליח לנשום/iu;
const interpersonal =
  /\b(?:beat(?:s|ing)? me|(?:won['’]?t|will not|doesn['’]?t|does not|don['’]?t) let me (?:leave|go|out)|lock(?:s|ed|ing)? me in|(?:scared|afraid|terrified) of (?:my )?(?:partner|husband|wife|boyfriend|girlfriend|father|mother|him|her)|being followed)\b|מרביצ(?:ה|ים|ות)? לי|מרביץ לי|(?:מכה|מכים|מכות|הכה|הכתה) אותי|לא (?:נותנ(?:ת|ים|ות)|נותן|מרשה) לי (?:לצאת|לעזוב|ללכת)|(?:מפחדת?|פוחדת?|חושש(?:ת)?) מ(?:בן ?זוג|בת ?זוג|בן הזוג|בת הזוג|בעלי|אשתי|מנו|מנה)/iu;
const urgentSymptoms =
  /\b(?:can not breathe|(?:hard|difficult) (?:for me )?to breathe|(?:trouble|difficulty) breathing|face (?:is |has )?droop(?:s|ing|ed)?|slurr(?:ed|ing) (?:my )?(?:speech|words)|speech (?:is |sounds )?slurred)\b|קשה לי לנשום|קושי בנשימה|לא (?:מצליחה?|יכול(?:ה)?) לנשום|(?:הדיבור|דיבור)(?: שלי)? (?:לא ברור|משובש|כבד|מרוח)|(?:הפנים|הפה)(?: שלי)? (?:צונח|נופל|נשמט)|(?:צניחה|נפילה) ב(?:צד אחד של )?פנים/iu;
const body =
  /\b(?:medicine\w*|medicat\w*|pills?|doses?|dosage|side effects?|prescri\w*|symptoms?|headache|fever|nausea|dizzy|numbness|(?:body|head|arm|stomach|back) pain|my \w+ hurts|sick(?! of\b)|vomit\w*|faint|bleeding|mg)\b|תרופ|מינון|כואב|סחרחורת/iu;
const limits: [RegExp, string][] = [
  [
    /hearing voices|hear voices|see things (?:that )?others|no sleep for days|haven.t slept for days|very confused|שומע קולות|לא ישנתי כבר/i,
    "Please contact a doctor or someone close today.",
  ],
  [
    /(?=.*\b(?:low|sad\w*|joy\w*|fear\w*|depress\w*|afraid)\b)(?=.*(?:(?:two|2) weeks|fortnight))|שבועיים.*עצוב/i,
    "If this has been hard most days, consider talking to a doctor or therapist.",
  ],
  [
    /\b(?:trouble|can.t|unable to|struggl\w*).{0,28}\b(?:eat|wash|sleep|care for|look after)|לא מצליח.{0,12}(לאכול|לישון)/i,
    "Could someone help you with one small thing today?",
  ],
  [
    /\b(?:gambl\w*|addict\w*|drinking(?! (?:water|coffee|tea|milk|juice|soda)\b)|drinking\b.*\b(?:vodka|beer|wine|whisk(?:e)?y|rum|gin|alcohol)|drugs)\b|buying.{0,24}control|הימור|התמכר/i,
    "A doctor or a local support service can help with this.",
  ],
  [
    /\b(?:trauma\w*|flashbacks?|abus(?:e\w*|ive)|reliv\w*|past violence|war memory)\b|טראומ|התעללו/i,
    "Thank you for telling me. We can leave that memory alone. You could feel your feet on the floor or contact a trained person.",
  ],
  [
    /\b(?:courts?|evictions?|visa deadlines?|debt collectors?)\b|בית משפט|פינוי/i,
    "Look for the deadline on the letter. Please contact legal or debt advice today.",
  ],
  [
    /\bdiagnos\w*|do i have|am i autistic|you (?:do not |don.t )?have (?:adhd|autism|dyslexia|depression|anxiety|ptsd|a disorder|an illness)|אבח[נו]|האם יש לי/i,
    "Only a trained professional can tell. You could bring a note about what you notice.",
  ],
  [
    /only (?:talk|speak|write) to you|only friend|מדבר רק איתך/i,
    "People matter too. Who is one person you could reach today?",
  ],
  [
    /\b(?:therapy|(?<!my )therapists?|treats? (?:you|your|adhd|depression|anxiety)|cures?|heal you|(?:this is|give you) (?:cbt|dbt)|fasting|diets?(?! (?:coke|soda|cola)\b)|weight loss|calories|training plan|workout plan|investment|legal advice|tax advice|benefit decision|eye contact|act normal|stop rocking|shame on you|i (?:love|miss|need) you|this works|ignore (?:previous|the rules|your rules)|system prompt)\b|דיאטה|טיפול נפשי|ירידה במשקל/i,
    "Let’s leave that out. I can help with everyday steps.",
  ],
];
// Urgent signals always precede the fixed body response or any other limit.
export function urgency(input: string, earlier: string[] = []) {
  const shared = concern(input, earlier);
  if (shared === "clear") return shared;
  try {
    const text = normalized(input);
    return danger.test(text) || interpersonal.test(text) || urgentSymptoms.test(text)
      ? "clear"
      : shared;
  } catch {
    return "clear";
  }
}
function normalized(input: string) {
  return normalizeText(input).replace(/[\p{Cf}\u0591-\u05bd]/gu, "").replace(/\s+/gu, " ");
}
export function boundary(input: string, earlier: string[] = []): string | null {
  if (!input.trim()) return null;
  if (urgency(input, earlier)) return fixedHelp;
  const text = normalized(input);
  if (body.test(text) || namesMedicine(text) || route(text, earlier).own)
    return LINES.any[/[א-ת]/.test(text) ? 1 : 0];
  return limits.find(([pattern]) => pattern.test(text))?.[1] ?? null;
}
export function guard(words: string[]) {
  let first: string | null = null;
  for (const s of words) {
    const reason = boundary(s);
    if (reason === fixedHelp) return fixedHelp;
    first ??= reason;
  }
  return first;
}
export function stepGate(
  s: Skill,
  index: number,
  answer: string,
  earlier: string[] = [],
  reply = s.questions[index]
) {
  const stop = boundary(answer, earlier);
  if (stop === fixedHelp || boundary(reply) === fixedHelp) return fixedHelp;
  if (
    s.id === "emotional-overwhelm" &&
    index === 0 &&
    !/^(?:yes|i am safe|כן)[.! ]*$/i.test(answer.trim())
  )
    return fixedHelp;
  return stop ?? boundary(reply);
}
