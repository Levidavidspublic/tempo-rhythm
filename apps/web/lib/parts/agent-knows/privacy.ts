import { conversationRoute, needsDeviceVoice } from "../../ai/crisis";
import { ILL, saysMedicine } from "../../ai/dose";
import { findDanger } from "../../ai/help-scan";

// In addition to Coach's danger and dose readers, hold back health details
// even when nobody asked a question about them.
const health = /\b(?:epilep\w*|hiv|stroke|dementia|lithium|miscarr\w*|eating disorder\w*|private|confidential|danger|self.harm|suicid\w*|health\w*|medical|meds?|medicin\w*|medicat\w*|pills?|doses?|mg|doctor\w*|dent\w*|clinic\w*|hospital\w*|patient\w*|prescri\w*|pharmac\w*|therap\w*|psychi\w*|psycholog\w*|counsel\w*|treatment\w*|diagnos\w*|symptom\w*|illness\w*|disease\w*|allerg\w*|diabet\w*|insulin|asthma|cancer|tumou?r|migraine\w*|pain\w*|fever|covid|flu|infection\w*|blood|pressure|surg\w*|pregnan\w*|disab\w*|injur\w*|adhd|autis\w*|anxi\w*|panic|depress\w*|trauma|ptsd|bipolar|ocd|insomnia|addict\w*|overdose|antibiotic\w*|vaccin\w*|\w*ache)\b|אפילפס|דמנציה|הפלה|ליתיום|פרטי|סודי|סכנה|התאבד|פגיעה עצמית|בריאות|רפוא|רופא|שיניים|מרפא|חולים|תרופ|כדור|מינון|מרשם|רוקח|מטפל|טיפול|פסיכ|אבחנ|אבחון|תסמין|מחל|אלרג|סוכר|אינסולין|אסתמה|סרטן|מיגרנ|כאב|חום|קורונה|שפעת|לחץ דם|בדיקת דם|ניתוח|הריון|היריון|פציע|קשב|אוטיז|חרד|דיכאון|טראומ|חיסון/i;

export function onlyMe(words: string) {
  const clean = words.normalize("NFKC").replace(/[\p{M}\p{Cf}]/gu, "");
  return health.test(clean) || ILL.test(clean.toLowerCase()) || !!findDanger(words) ||
    saysMedicine(words) || needsDeviceVoice(words) || !!conversationRoute(words, []).own;
}
