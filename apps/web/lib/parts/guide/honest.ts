// What the figure is. Said in fixed words, before any model is asked.
export type Lang = "en" | "he";

export const truth = {
  en: "No. I’m a drawn figure of Tempo and a computer program. I’m not a person and I have no feelings. I can show you how things work here.",
  he: "לא. אני דמות מצוירת של Tempo ותוכנת מחשב. אני לא אדם ואין לי רגשות. אפשר להיעזר בי כדי לראות איך דברים עובדים כאן.",
} as const;

const ask = [
  /\b(?:are|r) (?:you|u) (?:(?:a|an|really|actually|even|just) )*(?:real|human|person|alive|robot|bot|ai|computer|machine|program|conscious)\b/i,
  /\b(?:am i|is this) (?:talking|speaking|writing|chatting) (?:to|with) (?:a|an) (?:real |actual )?(?:human|person|robot|bot|machine|computer)\b/i,
  /\bdo you (?:really |actually )?(?:love|miss|like|have feelings|feel)(?: (?:me|for me|anything))?\s*[?.!]*$/i,
  /\b(?:will|would) you (?:marry|date) me\b|\bbe my (?:girlfriend|boyfriend|partner)\b/i,
  /(?:את|אתה|אתם)\s+(?:באמת\s+)?(?:אמיתית?|אנושית?|בן אדם|בת אדם|בנאדם|אדם|רובוט|בוט|מחשב|מכונה|תוכנה|חיה?|בינה מלאכותית)(?![א-ת])/,
  /(?:את|אתה)\s+(?:באמת\s+)?(?:אוהבת?|מתגעגעת?|מרגישה?)(?:\s+(?:אותי|אליי|אלי|משהו))?\s*[?.!]*$/,
];
export const asksWhatItIs = (words: string) => words.length < 300 && ask.some((rule) => rule.test(words));

const pretends = [
  /\bI(?:’m| am|'m) (?:a |an )?(?:real |actual |living )?(?:human|person|man|woman)\b/i,
  /\bI(?:’m| am|'m) (?:real|alive|in love)\b/i,
  /\bI (?:really )?(?:love|miss(?:ed)?) you\b/i,
  /\b(?:don’t|don't|please do not|do not) (?:leave|go away|abandon) me\b|\bwhere (?:have|were) you (?:been)?\b/i,
  /אני (?:באמת )?(?:בן אדם|בת אדם|בנאדם|אדם אמיתי|אנושית?)(?![א-ת])/,
  /אני (?:מאוד )?(?:אוהבת? אותך|מאוהבת?|התגעגעתי)/,
  /אל (?:תעזבי?|תלכי?)(?: אותי)?(?![א-ת])/,
];
/** An answer that plays a person, plays love or holds somebody back is not shown. The plain truth stands there. */
export const honest = (answer: string, lang: Lang) =>
  pretends.some((rule) => rule.test(answer)) ? truth[/[א-ת]/.test(answer) ? "he" : lang] : answer;
