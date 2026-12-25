// Every order of one to four sentences out of ten, with quotes and titles as a model may give them. No random run.
// Whatever the model says: a card about a medicine is one whole sentence of the person, and no sentence is lost.
import { expect, test } from "bun:test";
import { splitMemory } from "../../apps/web/lib/ai/coach-memory";
import { namesMedicine } from "../../apps/web/lib/ai/dose";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";
import { readSplit } from "../../apps/web/lib/server/ops/flow/capture";

type Sentence = { text: string; medicine: boolean; line?: string };
const SENTENCES: Sentence[] = [
  { text: "Take medication at 8.", medicine: true },
  { text: "Take 0.5 mg of Zorphenidate at 21:00.", medicine: true },
  { text: "Do not take Zorphenidate at 10.", medicine: true },
  { text: "Take my pill at 8 p.m.", medicine: true },
  { text: "לקחת תרופה בשמונה וחצי.", medicine: true },
  { text: "Buy my pills from Dr. Levi", medicine: true, line: "- [ ] Buy my pills from Dr. Levi" },
  { text: `Take medication ${"slowly ".repeat(30)}at 7.`, medicine: true },
  { text: "Buy bread.", medicine: false },
  { text: "Call Dana at 3!", medicine: false },
  { text: "להתקשר לדנה.", medicine: false },
];
function orders(length: number, from: Sentence[] = []): Sentence[][] {
  return from.length === length ? [from] : SENTENCES.filter((s) => !from.includes(s)).flatMap((s) => orders(length, [...from, s]));
}
/** The text of an order, and where each sentence stands. A bullet has its own line. */
function write(order: Sentence[]) {
  let text = "";
  const at = order.map((s, i) => {
    if (i) text += s.line || order[i - 1].line ? "\n" : " ";
    text += s.line ?? s.text;
    return { start: text.length - s.text.length, end: text.length };
  });
  return { text, at };
}
const TITLES: ((order: Sentence[], i: number) => string)[] = [
  (order, i) => order[i].text,
  (order, i) => order[i].text.split(" ").slice(0, 2).join(" "),
  (order, i) => order[i].text.split(" ").reverse().join(" "),
  (order, i) => order[(i + 1) % order.length].text,
  (order, i) => order[i].text.replace(/^Do not take|^Take 0\./, "Take "),
  () => "Take 5 mg at 9 instead",
  () => "Morning routine",
];
type Quote = { start: number; end: number };
const QUOTES: ((at: Quote[], i: number, text: string) => Quote)[] = [
  (at, i) => at[i],
  // The first half of its words, the last half, and this sentence with the next one.
  (at, i, text) => ({ start: at[i].start, end: at[i].start + Math.max(4, text.slice(at[i].start, at[i].end).lastIndexOf(" ")) }),
  (at, i, text) => ({ start: at[i].start + text.slice(at[i].start, at[i].end).indexOf(" ") + 1, end: at[i].end }),
  (at, i) => ({ start: at[i].start, end: at[Math.min(i + 1, at.length - 1)].end }),
];
const cal = calendar("Asia/Jerusalem");
const ctx = { cal, today: "2026-12-24", projects: [] };

test("a brain dump: one card for a medicine sentence, whole and as typed, and nothing is lost", () => {
  let texts = 0;
  let runs = 0;
  const wrong: string[] = [];
  for (const length of [1, 2, 3, 4])
    for (const [n, order] of orders(length).entries()) {
      texts++;
      const { text, at } = write(order);
      // Short texts get every quote with every title, for one row and for a row of each sentence. Long ones take their
      // turn, so each pair comes many times.
      const pairs = QUOTES.flatMap((_, q) => TITLES.map((_, t) => [q, t]));
      const chosen = length < 3 ? pairs : [pairs[n % pairs.length]];
      for (const [q, t] of chosen)
        for (const rows of [[n % length], order.map((_, i) => i)].slice(length < 4 ? 0 : -1 - (n % 2)).slice(0, length < 4 ? 2 : 1)) {
          runs++;
          const quotes = rows.map((i) => QUOTES[q](at, i, text));
          const items = rows.map((i, r) => ({ kind: (n + i) % 2 ? "event" : "task", day: "tomorrow", start: "09:00", confidence: 0.9, title: TITLES[t](order, i), quote: text.slice(quotes[r].start, quotes[r].end) }));
          const out = readSplit(JSON.stringify({ items }), text, ctx);
          const titles = out.items.map((item) => item.title);
          const say = (what: string) => wrong.push(`${what} | ${JSON.stringify({ text, items: items.map(({ title, quote }) => ({ title, quote })), titles, later: out.later })}`);
          for (const title of titles) if (namesMedicine(title) && !order.some((s) => s.medicine && s.text === title)) say("a title that nobody typed");
          for (const item of out.items) if (item.title !== item.payload.title) say("two titles");
          for (const [i, s] of order.entries()) {
            const left = out.later.filter((l) => l === s.text).length;
            const cards = titles.filter((title) => title === s.text).length;
            const quoted = quotes.some((one) => one.start < at[i].end && one.end > at[i].start);
            if (s.medicine && left + cards !== 1) say(`${left} times left and ${cards} cards: ${s.text}`);
            if (s.medicine && quoted && rows.length === order.length && !cards) say(`no card: ${s.text}`);
            // Another sentence is left as it is, or a card has it: its title or the words that it quotes.
            if (!s.medicine && !left && !out.items.some((item) => item.title === s.text || quotes.some((one) => one.start < at[i].end && one.end > at[i].start && item.why?.includes(text.slice(one.start, one.end).trim().slice(0, 100))))) say(`lost: ${s.text}`);
          }
        }
    }
  expect(wrong.slice(0, 5)).toEqual([]);
  expect([texts, runs]).toEqual([5860, 12080]);
}, 60_000);

test("a memory: exactly the medicine sentences of the message, once", () => {
  let runs = 0;
  const wrong: string[] = [];
  for (const length of [1, 2, 3, 4])
    for (const [n, order] of orders(length).entries()) {
      const { text } = write(order);
      const message = order[0].line ? text : `Remember that ${text}`;
      const own = order.filter((s) => s.medicine).map((s) => s.text).join(" ");
      const title = TITLES[n % TITLES.length];
      const facts = [...order.map((_, i) => title(order, i)), "I like tea"];
      const remember = facts.map((content) => ({ content, confidence: 0.9 }));
      const { items } = splitMemory(`Done.\n\`\`\`tempo-memory\n${JSON.stringify({ remember })}\n\`\`\``, [], message);
      const kept = items.map((item) => String(item.payload.content)).filter(namesMedicine);
      // An answer keeps three facts at most, in its own order, as on the wave.
      const first = facts.findIndex(namesMedicine);
      const asked = first >= 0 && first < 3 && own ? [own] : [];
      runs++;
      if (JSON.stringify(kept) !== JSON.stringify(asked)) wrong.push(JSON.stringify({ message, facts, kept, asked }));
    }
  expect(wrong.slice(0, 5)).toEqual([]);
  expect(runs).toBe(5860);
}, 60_000);
