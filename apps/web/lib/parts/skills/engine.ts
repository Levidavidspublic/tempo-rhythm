import { exact, type Question, type Skill } from "./library";
import { guard } from "./safety";

export type Kind = "Strength" | "Need" | "Setting" | "Never" | "Skill";
export type Line = {
  kind: Kind;
  text: string;
  skill: string;
  when: string;
  steps: string[];
  never: string;
  source: "talk" | "report" | "typed";
  date: string;
};
export type Book = { lines: Line[]; hidden: string[]; unhelpful: Record<string, number> };
export type Review = { name: string; date: string };
export type Loaded = {
  version: number;
  book: Book;
  skills: Skill[];
  questions: Question[];
  owner: boolean;
  reviews: Record<string, Review>;
};
export const empty: Book = { lines: [], hidden: [], unhelpful: {} };
export const today = () => new Date().toISOString().slice(0, 10);
export function line(
  kind: Kind,
  text: string,
  skill = "",
  when = "",
  source: Line["source"] = "talk"
): Line {
  return { kind, text, skill, when, steps: [], never: "", source, date: "" };
}
export function lineWords(l: Line) {
  return [l.text, l.when, ...l.steps, l.never];
}
const safeText = (s: unknown) => typeof s === "string" && s.length <= 300 && !/[<>\p{C}]/u.test(s);
function dateOk(s: string) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().startsWith(s) &&
    s <= today()
  );
}
export function validReview(v: unknown): v is Review {
  const r = v as Review;
  return (
    exact(r, "name date") &&
    safeText(r.name) &&
    !!r.name.trim() &&
    r.name.length <= 100 &&
    typeof r.date === "string" &&
    dateOk(r.date) &&
    !guard([r.name])
  );
}
export function validBook(value: unknown, ids: string[]): value is Book {
  if (!exact(value, "lines hidden unhelpful")) return false;
  const { lines, hidden, unhelpful } = value as Book;
  return (
    JSON.stringify(value).length <= 60000 &&
    Array.isArray(lines) &&
    lines.length <= 128 &&
    lines.every(
      (l) =>
        exact(l, "kind text skill when steps never source date") &&
        ["Strength", "Need", "Setting", "Never", "Skill"].includes(l.kind) &&
        ["talk", "report", "typed"].includes(l.source) &&
        typeof l.date === "string" &&
        dateOk(l.date) &&
        (l.kind === "Skill" ? ids.includes(l.skill) : l.skill === "") &&
        Array.isArray(l.steps) &&
        l.steps.length <= 3 &&
        lineWords(l).every(safeText) &&
        !!l.text.trim() &&
        (l.kind === "Skill" || (!l.when && !l.steps.length && !l.never)) &&
        !guard(lineWords(l))
    ) &&
    Array.isArray(hidden) &&
    hidden.every((id) => ids.includes(id)) &&
    new Set(hidden).size === hidden.length &&
    !!unhelpful &&
    typeof unhelpful === "object" &&
    !Array.isArray(unhelpful) &&
    Object.entries(unhelpful).every(([id, n]) => ids.includes(id) && [1, 2, 3].includes(n))
  );
}
export function permits(book: Book, s: Skill, personal?: Line) {
  if (book.hidden.includes(s.id) || book.unhelpful[s.id] === 3) return false;
  const words = [
    s.name,
    s.when,
    ...s.tags,
    ...s.questions,
    s.quick,
    ...(personal ? lineWords(personal).slice(0, -1) : []),
  ]
    .join(" ")
    .toLowerCase();
  const bans = book.lines.filter((l) => l.kind === "Never").map((l) => l.text.toLowerCase().trim());
  if (personal?.never) bans.push(personal.never.toLowerCase().trim());
  return !bans.some((b) => !!b && words.includes(b));
}
export function accept(book: Book, l: Line, replace = -1): Book {
  const saved = { ...l, date: today() };
  return {
    ...book,
    lines:
      replace < 0
        ? [...book.lines, saved]
        : book.lines.map((old, i) => (i === replace ? saved : old)),
  };
}
export type Answers = Record<number, string[]>;
export function suggestions(
  a: Answers,
  count: number,
  skills: Skill[],
  book: Book = empty
): Line[] {
  const results: Line[] = [];
  const offered = new Set<string>();
  const values = (n: number) => a[n] ?? [];
  const v = (n: number) => values(n).join(" · ");
  const has = (n: number, p: RegExp) => p.test(v(n));
  const offer = (n: number, ...ids: string[]) => {
    for (const id of ids) {
      if (offered.size >= 3 || offered.has(id)) continue;
      const s = skills.find((x) => x.id === id);
      if (!s || !permits(book, s)) continue;
      offered.add(id);
      results.push(line("Skill", s.name, id, v(n).slice(0, 300)));
    }
  };
  const rule = (n: number, p: RegExp, ...ids: string[]) => {
    if (has(n, p)) offer(n, ...ids);
  };
  for (const n of [5, 15, 16, 34, 35]) if (v(n)) results.push(line("Strength", v(n)));
  for (const n of [1, 3, 4, 19, 30, 32]) if (v(n)) results.push(line("Need", v(n)));
  rule(1, /begin|start|להתחיל/i, "getting-started");
  rule(1, /comes first/i, "breaking-down", "week-planning");
  rule(1, /time/i, "time-blindness");
  rule(1, /staying|focus/i, "focus-and-breaks");
  rule(1, /remember/i, "outside-memory");
  rule(1, /feelings/i, "harsh-thought", "emotional-overwhelm");
  rule(1, /people/i, "asking-for-needs");
  rule(1, /paper|numbers/i, "forms-bureaucracy", "dyscalculia-numbers");
  for (const x of values(19)) {
    for (const [key, id] of Object.entries({
      home: "home-admin",
      forms: "forms-bureaucracy",
      money: "money-admin",
      calls: "phone-calls",
      study: "study-and-memory",
    }))
      if (x.toLowerCase().includes(key)) offer(19, id);
  }
  rule(18, /tiny/i, "getting-started");
  rule(18, /all the parts/i, "breaking-down", "week-planning");
  rule(8, /vanish|longer|too late/i, "time-blindness");
  rule(8, /cannot begin/i, "waiting-mode");
  for (const n of [7, 17, 18, 33])
    rule(n, /a person|company|with someone|online/i, "body-doubling");
  for (const n of [7, 17]) rule(n, /./, "focus-and-breaks");
  for (const n of [9, 22]) rule(n, /./, "outside-memory");
  rule(12, /asking|disagreement/i, "asking-for-needs");
  rule(12, /silence/i, "rejection-sensitivity");
  if (v(25) && !has(25, /do not know/i)) offer(25, "rejection-sensitivity");
  rule(12, /phone/i, "phone-calls");
  rule(12, /groups/i, "social-planning");
  rule(28, /forms/i, "forms-bureaucracy");
  rule(11, /bills/i, "money-admin");
  if (values(11).some((x) => !/bills|nowhere/i.test(x))) offer(11, "dyscalculia-numbers");
  rule(29, /picture|spoken|one at a time/i, "dyscalculia-numbers");
  rule(3, /mess/i, "home-admin");
  rule(2, /listen/i, "dyslexia-reading-writing");
  rule(27, /read aloud/i, "dyslexia-reading-writing");
  rule(28, /emails|long texts|spelling/i, "dyslexia-reading-writing");
  rule(10, /speaking|someone writes/i, "handwriting-aids");
  rule(28, /by hand/i, "handwriting-aids");
  if (values(3).length >= 2) offer(3, "sensory-overload");
  if (v(26) && has(24, /my body/i)) offer(26, "sensory-overload");
  if (v(21) && !has(21, /nothing/i)) offer(21, "transitions");
  rule(14, /screens|busy|loud|different/i, "sleep-wind-down", "bending-routines");
  rule(13, /changes/i, "low-energy-priorities");
  rule(31, /now|today|currently|עכשיו/i, "burnout-signs", "low-energy-priorities");
  rule(23, /getting|keeping|showing/i, "study-and-memory");
  rule(24, /./, "emotional-overwhelm");
  for (const n of [5, 16]) rule(n, /./, "interest-motivation");
  rule(30, /./, "telling-others");
  rule(35, /./, "values-and-goals");
  rule(6, /count/i, "kind-review");
  rule(34, /./, "kind-review");
  const all = Object.values(a).flat().join(" ");
  for (const n of Object.keys(a)) rule(+n, /worr|דאג/i, "problem-solving");
  const settings = new Set<string>();
  const setting = (n: number, p: RegExp, t: string) => {
    if (has(n, p)) settings.add(t);
  };
  setting(2, /listen/i, "Read questions aloud automatically");
  setting(2, /short/i, "Short text");
  setting(2, /pictures/i, "Pictures and cards first");
  setting(2, /talk/i, "Voice talk. Ask before explaining");
  setting(4, /tiny/i, "One short, direct step");
  setting(4, /quiet/i, "Soft words. Wait for me");
  setting(4, /alone/i, "Offer quiet for today");
  setting(4, /facts/i, "Clear facts without figures of speech");
  setting(4, /humour/i, "Gentle humour on good days");
  setting(3, /light/i, "Calm colours and no movement");
  setting(27, /colour/i, "Calm colours and no movement");
  setting(3, /sound/i, "Buzz instead of sound");
  if (v(13) && !has(13, /changes/i)) settings.add("Offer harder tasks then · " + v(13));
  if (v(20)) settings.add("Early reminders · " + v(20));
  setting(21, /reason|writing/i, "Explain changes and write the new plan");
  setting(27, /bigger/i, "Bigger letters");
  setting(27, /more space/i, "More space");
  setting(27, /fewer/i, "Short text");
  if (v(29)) settings.add("Show amounts · " + v(29));
  setting(10, /speaking/i, "Microphone first");
  setting(6, /push me/i, "Ask once, then stay silent");
  setting(6, /long texts/i, "Always use short text");
  setting(6, /night/i, "Quiet hours at night");
  setting(6, /many questions/i, "One question at a time");
  for (const x of values(6))
    if (
      !/^(push me|count what i missed|send long texts|call at night|ask many questions)$/i.test(x)
    )
      results.push(line("Never", x));
  if (has(24, /only afterwards/i)) settings.add("Offer an early check-in");
  if (!all || (has(18, /all the parts/i) && /control/i.test(all)))
    settings.add(!all ? "Standard look" : "Advanced look");
  else if (
    count === 6 ||
    has(4, /tiny/i) ||
    Object.values(a).filter((x) => x.length === 3).length >= 3
  )
    settings.add("Simple look");
  else if (count === 15) settings.add("Standard look");
  if (has(17, /treat/i) || /\bplay\b/i.test(all)) settings.add("Offer games only when I ask");
  return [...results, ...Array.from(settings, (t) => line("Setting", t))];
}
