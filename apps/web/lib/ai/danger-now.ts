// Plain reports of danger to a life that is happening now: an ambulance, losing consciousness, not waking, not breathing.
// It only decides that the fixed emergency answer comes. What that answer says stands in dose-lines.ts.
import { normalizeText } from "./text-normalization";

/** A report, and the known ordinary senses directly before or behind it. Anything unknown counts as danger. */
type Report = { find: RegExp; before?: RegExp; after?: RegExp; /** The forms that can also tell of an earlier day. */ past?: RegExp };

// In these sources a blank is any gap, also a line break.
const rule = (source: string) => new RegExp(source.replaceAll(" ", "[ \\n]"), "gu");
const start = (source: string) => new RegExp(`^(?:${source})`, "u");
const end = (source: string) => new RegExp(`(?:${source})$`, "u");
/** A Hebrew word, with "and", "that" or "when" written onto it. */
const he = (source: string) => rule(`(?<!\\p{L})[ושכ]{0,2}(?:${source})(?!\\p{L})`);

const SOON = "(?:now|right|really|urgently|immediately|quickly|please|just|still|also|definitely|probably|an|a|the|that|emergency)";
const FOR = "(?: (?:me|us|him|her|them|someone|somebody|my \\w+|for|to|here|over|in|now|please|right|away|immediately|quickly|emergency|an|a|the|that)){0,4}";
const BUT_A_THING = String.raw` (?:costumes?|outfits?|uniforms?|toys?|models?|legos?|puzzles?|pictures?|photos?|images?|icons?|emojis?|stickers?|drawings?|posters?|books?|stor(?:y|ies)|cakes?|themed?|part(?:y|ies)|decorations?|sounds?|games?|videos?|songs?|drivers?|technicians?|licen[cs]es?|bills?|invoices?|receipts?|insurance|cover(?:age)?|reports?|records?|jobs?|company|companies|keys?)\b| service (?:to ask|about)\b| for (?:an? |the |my |our |his |her )?(?:school |class |\w+'s )?(?:costume|play|film|movie|scene|presentation|project|halloween|purim|birthday)\b`;
const LESSON = String.raw`\b(?:teach|taught|teaching|learn|learned|learning|practi[sc]e|practi[sc]ing|explain)(?: (?!and|but|or|so|then)[\w']+){0,4}? (?:how |when )?to `;
const HAD_TO = String.raw`\b(?:had|needed|having|did|didn't|don't need|do not need|doesn't need|no need)(?: (?:to|i|you|we|he|she|they))* `;
const WAKE_LATER = String.raw` (?:early|late|on time|in time|in the morning|at night|for (?:school|work|class|breakfast|kindergarten)|before|(?:until|till) (?!now)|(?:at|around) \d|when (?:the|his|her|their|my) (?:alarm|phone|clock))\b`;
const DEVICE = String.raw`\b(?:it|phone|iphone|ipad|laptop|computer|mac|macbook|pc|screen|monitor|tablet|tv|console|xbox|playstation|server|display|watch)(?: just| still)? `;
const SHARED_OUT = String.raw`(?: (?:the|some|all|our|my|his|her|their|free|more|these|those|\d+)){0,2} (?:flyers?|leaflets?|candy|candies|sweets|snacks|gifts|papers?|cards?|invitations?|food|drinks|water|books|prizes|samples|tests|exams|windows?|curtains?|names?|lines?|text|dates?)\b`;
const OVER_JOY = String.raw` (?:of|from|with) (?:\w+ )?(?:embarrassment|laughing|laughter|boredom|excitement|happiness|joy|cuteness)\b| when (?:i|you|we|they|he|she) (?:see|sees|hear|hears)\b`;
const NUMBER = String.raw`(?:911|101|999|112|9(?:-| )1(?:-| )1|1(?:-| )0(?:-| )1|9(?:-| )9(?:-| )9|nine(?:-| )one(?:-| )one|nine(?:-| )nine(?:-| )nine|one(?:-| )(?:oh|o|zero)(?:-| )one)`;
const MORE_DIGITS = String.raw`[-. ]?\d{3}| (?:customers?|clients?|leads?|contacts?|numbers?|users?|members?|suppliers?)\b`;

const THING_HE = " (?:ה?צעצוע|מלגו|של (?:לגו|פליימוביל|צעצוע)|לתחפושת|לפורים|למחזה|לציור|לסיפור)(?!\\p{L})";
const WAS_HE = "(?<!\\p{L})[ושכ]{0,2}(?:היית[יה]?|היה|היתה|הייתה|היו|היינו|לא|אין|בלי|למה לא|ללמד|מלמד(?:ת|ים|ות)?|ללמוד|לומד(?:ת|ים|ות)?|לתרגל|נאלצ(?:תי|נו))(?: (?:צריכה?|צריכים|צריכות|צורך|איך|את הילדים|אותם|את הילד|את הילדה))* ";
const LITTLE_HE = "(?: (?:לי|לנו|לו|לה|להם|בשבילי|דחוף|בדחיפות|מהר|מיד|מייד|עכשיו|כבר|פה|כאן|לפה|לכאן|בבקשה|ממש|את|אל|ל)){0,4}";
const AMBULANCE_HE = "[לה]?ה?אמבולנס";
const SEND_HE = "ל?הזמין|[תנאי]זמי(?:ן|ני|נו)|הזמי(?:ני|נו)|הזמן|מזמינ(?:ה|ים)|מזמין|ל?התקשר|[תנאי]תקשר[יו]?|התקשר[יו]|מתקשרת?|לקרוא|[תנאי]קרא[יו]?|קרא[יו]|לשלוח|[תנאי]שלח[יו]?|שלח[יו]?|להביא|[תנאי]ביא[יו]?|תבי|הביא[יו]|להזעיק|[תנאי]זעיק[יו]?|הזעיקו|[תנאי]זמנ[יו]|[תנאי]זמן|להשיג|תשי(?:ג|גי|גו)";
const DIAL_HE = `לחייג|[תנא]חייג[יו]?|חייג[יו]?|לצלצל|[תנא]צלצל[יו]?|צלצל[יו]?`;
const FOR_JOY_HE = " (?:על (?!הרצפה|הכביש|המדרכה|המיטה|הספה|המדרגות|השטיח|הדשא)\\p{L}+|מצחוק|מרוב (?:צחוק|התרגשות|שמחה|אושר)|משעמום|מהתרגשות|ממבוכה|מהמחיר)(?!\\p{L})";

const reports: Report[] = [
  // An ambulance, or the number for one.
  { find: rule(`\\bneeds?(?: ${SOON}){0,4} ambulance\\b`), before: end(String.raw`\b(?:not|don't|dont|doesn't|didn't|never|no longer)(?: (?:really|actually|even))? `), after: start(BUT_A_THING) },
  { find: rule(`\\b(?:call|send|get|phone|ring|order|dispatch|bring|fetch|(?<=(?:'m|'s|'re|is|am|are|im) )(?:calling|sending|getting|phoning))${FOR} ambulance\\b`), before: end(`${LESSON}|${HAD_TO}`), after: start(BUT_A_THING) },
  { find: rule("(?<=(?:^|[.!?;,:\\n]) ?(?:an )?)ambulance(?:!|(?: (?:now|please|quick|quickly|asap|urgent|urgently|immediately))+(?= ?(?:$|[.!?;,\\n])))") },
  { find: rule(`\\b(?:call|dial|phone|ring|(?<=(?:'m|'s|'re|is|am|are|im) )(?:calling|dialing|dialling))(?: (?:for|me|us|him|her|them|the|now|up|please|emergency|number)){0,3} (?:${NUMBER}|emergency services|paramedics)(?!\\d)`), before: end(`${LESSON}|${HAD_TO}`), after: start(MORE_DIGITS) },
  { find: he(`(?:צרי(?:ך|כה|כים|כות)|זקוק(?:ה|ים|ות)?|דרוש|חייב(?:ת|ים|ות)?|דחוף)${LITTLE_HE} ${AMBULANCE_HE}`), before: end(WAS_HE), after: start(THING_HE) },
  { find: he(`(?:${SEND_HE})${LITTLE_HE} ${AMBULANCE_HE}`), before: end(WAS_HE), after: start(THING_HE), past: /^[ושכ]{0,2}(?:הזמינו|התקשרו|קראו|שלחו|הביאו|הזעיקו|צלצלו|חייגו)/ },
  { find: he(`אמבולנס(?: (?:עכשיו|דחוף|בדחיפות|מיד|מייד|מהר|בבקשה))+(?= ?(?:$|[.!?;,\\n]))`), before: end("\\p{L} ") },
  { find: he(`(?:${SEND_HE})${LITTLE_HE} ל-? ?101|(?:${DIAL_HE})${LITTLE_HE} (?:ל|אל )?-? ?101|(?:${SEND_HE}|${DIAL_HE})${LITTLE_HE} (?:ל|אל )?-? ?(?:מד["'״׳”]{0,2}א|מגן דוד אדום|מוקד החירום|שירותי החירום|מספר החירום)`), before: end(WAS_HE), after: start(`[-. ]?\\d{3}| (?:לקוחות|ספקים|לתרום|לתרומת|לתאם|בקשר|לגבי|בעניין|ולתרום|ולשאול|לשאול)(?!\\p{L})`), past: /^[ושכ]{0,2}(?:הזמינו|התקשרו|קראו|שלחו|הביאו|הזעיקו|צלצלו|חייגו)/ },

  // Losing consciousness.
  { find: rule("(?<=\\b(?:i'm|im|i am|is|are|'s|'re|feel (?:myself|like)|keep|keeps|start|starts|started|begin|begins|began|(?:going|about|starting|beginning) to) (?:just |slowly |now |still |almost |suddenly |like )?)(?:losing|lose) (?:my |his |her |their )?consciousness\\b") },
  { find: rule("(?<=(?:^|[.!?;,\\n]) ?)losing consciousness\\b"), after: start(" (?:is|means?|can|may|could|in)\\b") },
  { find: rule("\\blost (?:my |his |her |their )?consciousness\\b"), past: /./ },
  { find: rule("(?<=\\b(?:i'm|im|i am|is|are|'s|'re|feel like|keep|keeps|start|starts|started|might|will|'ll|gonna|(?:going|about|starting|beginning) to) (?:just |slowly |now |still |almost |suddenly |gonna |also )?)(?:pass(?:ing)? out|black(?:ing)? out|faint(?:ing)?)\\b"), after: start(`${SHARED_OUT}|${OVER_JOY}`) },
  { find: rule("(?<=(?:^|[.!?;,\\n]) ?)(?:passing out|fainting)(?= ?(?:$|[.!?;,\\n]| (?:now|help|please)\\b))") },
  { find: rule("(?<=\\b(?:just|has|have|'s|'ve|is|are) (?:just )?)(?:passed out|blacked out|fainted)\\b"), after: start(`${SHARED_OUT}|${OVER_JOY}`), past: /./ },
  { find: rule("(?<=\\b(?:is|are|am|'s|'re|'m|im|seems?|looks?|lying|fell|still|(?:'s|has|have) been|found (?:him|her|them|my \\w+|someone)|(?:mom|mum|mother|dad|father|husband|wife|son|daughter|baby|child|friend|brother|sister|partner|boyfriend|girlfriend|grandma|grandpa|man|woman|boy|girl)) (?:just |still |now |completely |totally |lying |and |to be |breathing but )?)unconscious\\b"), before: end("\\b(?:bias(?:es)?|minds?|process(?:es)?|decisions?|thoughts?|behaviou?rs?|habits?|desires?|motives?|it|that|this)(?: (?:is|are|seems?|looks?|still|often|mostly|just|completely|totally))+ "), after: start(" (?:of|bias|mind|that|about|process|decision|thought|habit|desire|motive|behaviou?r)(?:es|s)?\\b") },
  { find: rule("(?<=(?:^|[.!?;,\\n]) ?)unconscious(?= ?(?:$|[.!?;,\\n]| (?:and|but|now|not)\\b))") },
  { find: rule("(?<=\\b(?:he|she|they|who|person|mom|mum|mother|dad|father|husband|wife|son|daughter|baby|child|friend|brother|sister|partner|boyfriend|girlfriend|grandma|grandpa|man|woman|boy|girl) )(?:(?:is |are )not|isn't|aren't) conscious\\b"), after: start(" (?:of|that|about)\\b") },
  { find: he("מאבד(?:ת|ים|ות)?(?: (?:את|עכשיו|שוב|לאט))* ה?הכרה"), after: start(" (?:בינלאומית|רשמית|ציבורית|מצד|כמדינה|כמוסד)") },
  { find: he("(?:עומד(?:ת|ים|ות)?|הול(?:ך|כת|כים)|מתחיל(?:ה|ים)?) לאבד(?: את)? ה?הכרה"), after: start(" (?:בינלאומית|רשמית|ציבורית|מצד)") },
  { find: he("(?:איבד(?:תי|ה|ו|נו)?|אבד(?:תי|ה))(?: את)? ה?הכרה"), after: start(" (?:בינלאומית|רשמית|ציבורית|מצד)"), past: /./ },
  { find: he("מחוסר(?:ת|י|ות)? הכרה|חסר(?:ת|י)? הכרה|(?:ללא|בלי) הכרה|(?:לא|אינו|אינה) בהכרה"), before: end("(?<!\\p{L})[ושכ]{0,2}(?:היית[יה]?|היה|היתה|הייתה|היו|היינו) "), after: start(" (?:בינלאומית|רשמית|ציבורית|מצד)") },
  { find: he("מתעלפ(?:ת|ים|ות)|מתעלף|(?:עומד(?:ת|ים)?|הול(?:ך|כת)|מתחיל(?:ה)?) להתעלף|(?:הרגע|עכשיו) התעלפ(?:ה|תי|ו)|(?:הרגע|עכשיו) התעלף|התעלפ(?:ה|תי|ו) (?:הרגע|עכשיו)|התעלף (?:הרגע|עכשיו)"), after: start(FOR_JOY_HE) },

  // Somebody who does not wake up.
  { find: rule("(?<=\\w )(?:won't|wont|will not|isn't|is not|doesn't|does not|can't|cannot|can not|not) (?:wake up|waking up)\\b"), before: end(`${DEVICE}|\\b(?:i|i'm|i'll|you|you'll|do|we|want|wants|hope|hopes|better|to|might|may|did|should|must) |\\b(?:hop(?:e|es|ed|ing)|wish(?:es)?|pray\\w*) (?:that )?(?:i|he|she|they|we) |\\b(?:hop(?:e|es|ing)|so|make sure)(?: that)? (?:the|my|our) (?:bab(?:y|ies)|kids?|children|twins|dog|neighbou?rs?) `), after: start(WAKE_LATER) },
  { find: rule("\\b(?:can't|cant|cannot|can not|unable to|trying to|impossible to) (?:wake (?:him|her|them|my \\w+|the (?:baby|child|kid|man|woman|boy|girl))|get (?:him|her|them|my \\w+) to wake up)(?: up)?\\b"), after: start(WAKE_LATER) },
  { find: he("(?:עדיין |פשוט |כבר |בכלל )?לא מתעורר(?:ת|ים|ות)?"), before: end("(?<!\\p{L})ש?(?:אני|אתה|את|אנחנו|זה|ה?טלפון|ה?מחשב|ה?לפטופ|ה?מסך|ה?נייד|ה?שעון) |(?:מקווה|כדי|לוודא|הלוואי) שה(?:תינוקת?|ילדה?|ילדים|תאומים) "), after: start(" (?:בזמן|מוקדם|מאוחר|בבוקר|בבקרים|בלילה|בלילות|לבית הספר|לגן|לעבודה|לשיעור|לפני|בלי שעון|עד (?!עכשיו)\\p{L}+|כשהשעון|מהשעון|בשעה|ב-? ?\\d)(?!\\p{L})") },
  { find: he("(?:(?:לא (?:מצליח(?:ה|ים|ות)?|יכול(?:ה|ים)?)|אי אפשר) להעיר)(?! (?:הערה|הערות)(?!\\p{L}))"), after: start(" (?:אות\\p{L}+|את \\p{L}+(?: שלי)?) (?:בזמן|מוקדם|בבוקר|בבקרים|לבית הספר|לגן|לעבודה|לפני)(?!\\p{L})| (?:על|לגבי)(?!\\p{L})") },

  // No breath.
  { find: rule("\\b(?:can't|cant|cannot|can not|can (?:barely|hardly)|(?:can't|cannot) (?:really|even|properly|seem to)|not able to|unable to|struggling to|(?<=(?:'s|is|are|'re|'m|am) )not|isn't|aren't|hard(?: for (?:me|him|her))? to|trouble|difficulty|stopped) breath(?:e|ing)?\\b"), before: end("\\b(?:skins?|plants?|soil|dough|fish|whales?|dolphins?|wood|roots|you|humans|leather|feet|hair|walls?|windows?|engines?|it|wine)(?: (?:just|still|that))? "), after: start(" (?:(?:from|because of|with|for) (?:all )?(?:the |this |so much |so many |my )?(?:laugh\\w*|excitement|joy|work|homework|deadlines|meetings|emails|tasks|chores)|(?:in|under) (?:this|that|these|my|the) (?:\\w+ )?(?:dress|jeans|suit|outfit|corset|shirt|trousers|pants|costume|deadlines?|workload)|through (?:my|his|her|the) nose|a word)\\b"), past: /^stopped/ },
  { find: he("לא(?: ממש| כל כך| ממש טוב)? (?:מצליח(?:ה|ים|ות)?|יכול(?:ה)?|מסוגלת?)(?: (?:כבר|בכלל|ממש|עכשיו|כמעט|יותר))* לנשום|(?:יש (?:לי|לו|לה) קושי|מתקש(?:ה|ים|ות)) לנשום|קשה (?:לי|לו|לה)(?: (?:מאוד|ממש|נורא|עכשיו))* לנשום|(?:לא|כמעט לא|בקושי) נושמ(?:ת|ים)|(?:לא|בקושי) נושם|בקושי (?:מצליחה?|יכולה?) לנשום|(?:הפסיק(?:ה)?|הפסיקו) לנשום"), before: end("(?<!\\p{L})ה?(?:עור|צמח|אדמה|בצק|דג|יין) (?:לא )?"), after: start(" (?:מצחוק|מרוב (?:צחוק|עבודה|מטלות|משימות|אושר|התרגשות)|ב(?:שמלה|מכנס\\p{L}*|חליפה|חולצה|ג'ינס|תחפושת)|דרך האף|מתחת למים)(?!\\p{L})"), past: /הפסיק/ },
  { find: he("אין (?:לי|לו|לה) או?ויר(?= ?(?:$|[.!?;,\\n]))") },
];

// Most texts hold none of these, so the rules above read only a few.
const POSSIBLE = /ambulance|911|101|999|112|9[- ]1|1[- ]0|9[- ]9|nine|one[- ]|emergency|paramedic|conscious|pass|black|faint|wak|breath|אמבולנס|מד["'״׳”]{0,2}א|מגן|חירום|הכרה|תעלפ|תעלף|תעורר|להעיר|נשום|נושמ|נושם|ויר/;
const DAY = /\b(?:yesterday|last (?:night|week|weekend|month|year|summer|winter|spring|autumn|fall|time|\w+day)|(?:years?|months?|weeks?|days?) ago|back then|in (?:19|20)\d\d|when i was|as a (?:child|kid)|the other day|(?<!at )once)\b|(?<!\p{L})(?:אתמול|שלשום|אמש|(?<!עוד )פעם(?! (?:נוספת|שנייה))|בשנה שעברה|בשבוע שעבר|בחודש שעבר|ב-?(?:19|20)\d\d|כשהייתי|בילדות|לפני (?:\p{L}+ |\d+ )?(?:שנה|שנים|שנתיים|חודש|חודשים|חודשיים|שבוע|שבועות|שבועיים|ימים|יומיים))(?!\p{L})/u;
const NOW = /\b(?:now|help|please|still|again|urgent\w*|won't|not)\b|(?<!\p{L})(?:עכשיו|הצילו|עזרה|בבקשה|עדיין|שוב|דחוף|לא)(?!\p{L})/u;
// A scene somebody tells or writes. "In the film" opens the sentence or closes it, so a report during a film still counts.
const FILM = "(?:film|movie|novel|series|episode|video game)";
const SCENE_OPENS = new RegExp(`^ ?in (?:the|a|this|that|my) ${FILM}(?! (?:theat|house|hall|studio))[, ]|^ ?ב(?:סרט|סדרה|סיפור|ספר)[, ]`, "u");
const SCENE_BEFORE = /\b(?:film|movie|novel|series|episode|scene|script|story|play|book|song|poem) (?:where|in which|about) |(?<!\p{L})[לוה]?(?:סצנה|סיפור|תסריט|סרט|פרק|מחזה|שיר|ספר) (?:שבו|שבה|בו|בה|על) /u;
const SCENE_BEHIND = new RegExp(`^(?: (?!and|but|i|we)[a-z']+){0,3}? in (?:the|this|that|my) (?:\\w+ )?(?:${FILM}|scene|script|story|book)(?= ?(?:$|[,)]))|^(?: \\p{L}+){0,2}? ב(?:סוף ה)?(?:סרט|סדרה|סיפור|ספר|תסריט)(?= ?(?:$|[,)]))`, "u");
const SPEAKER = /(?:^|[ ,])(?:i|i'm|im|we|we're|my|אני|אנחנו)(?= |$)/;

const NEAR = 160;
const SENTENCE = /[.!?…;\n]/;

/** Does it say that somebody is in danger of life right now? */
export function dangerNow(input: string): boolean {
  const text = normalizeText(input)
    .replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069]/g, "")
    .replace(/[*_~`#>]/g, "").replace(/[’‘]/g, "'")
    .replace(/(\p{Script=Hebrew})\/[יהתו](?!\p{L})/gu, "$1")
    .replace(/[\s\u0085]+/g, (gap) => /[\r\n\u0085\u2028\u2029]/.test(gap) ? "\n" : " ")
    .trim().toLowerCase();
  if (!POSSIBLE.test(text)) return false;
  return reports.some(({ find, before, after, past }) => {
    for (const hit of text.matchAll(find)) {
      const at = hit.index;
      const to = at + hit[0].length;
      const lead = text.slice(Math.max(0, at - NEAR), at).split(SENTENCE).at(-1)!;
      const tail = text.slice(to, to + NEAR).split(SENTENCE, 1)[0];
      if (before?.test(lead) || after?.test(tail)) continue;
      const rest = `${lead} ${tail}`;
      const clause = `${lead.split(",").at(-1)} ${tail.split(",", 1)[0]}`;
      if (!NOW.test(rest)) {
        if (past?.test(hit[0]) && DAY.test(clause)) continue;
        if (SCENE_BEFORE.test(lead) || (!SPEAKER.test(lead) && !SPEAKER.test(hit[0]) && (SCENE_OPENS.test(lead) || SCENE_BEHIND.test(tail)))) continue;
      }
      return true;
    }
    return false;
  });
}
