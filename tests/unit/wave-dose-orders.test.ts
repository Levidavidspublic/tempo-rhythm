// Orders of one to four sentences, with quotes, titles and kinds as a model may give them. A fixed list, no random run.
// Whatever the model says: it never gets a sentence about a medicine, each of those is one card, whole, and no sentence
// is lost.
import { expect, test } from "bun:test";
import { splitMemory } from "../../apps/web/lib/ai/coach-memory";
import { namesMedicine, saysMedicine } from "../../apps/web/lib/ai/dose";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";
import { sortDump } from "../../apps/web/lib/server/ops/flow/capture";

/** `line`: how it stands on a line of its own. `missed`: it becomes a note, never something to do. */
type Sentence = { text: string; medicine: boolean; line?: string; missed?: true };
const TEN: Sentence[] = [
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
const ALL: Sentence[] = [
  ...TEN,
  { text: "buy milk, take my tablet at 9", medicine: true, line: "buy milk, take my tablet at 9" },
  { text: "I forgot my inhaler this morning.", medicine: true, missed: true },
  { text: "Take my capsule at 8 p.m. with food.", medicine: true },
];
function orders(length: number, list: Sentence[], from: Sentence[] = []): Sentence[][] {
  return from.length === length ? [from] : list.filter((s) => !from.includes(s)).flatMap((s) => orders(length, list, [...from, s]));
}
/** Up to three of the thirteen, four of the ten, and the same sentence twice, alone and with another one between. */
const TEXTS = [
  ...[1, 2, 3].flatMap((length) => orders(length, ALL)),
  ...orders(4, TEN),
  ...ALL.map((s) => [s, s]),
  ...orders(2, ALL).map(([a, b]) => [a, b, a]),
];
/** The text of an order, and where each sentence stands. */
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
type Span = { start: number; end: number };
const QUOTES: ((at: Span[], i: number, text: string) => Span)[] = [
  (at, i) => at[i],
  // All but its last word, its first words, all but its first word, and this sentence with the next one.
  (at, i, text) => ({ start: at[i].start, end: at[i].start + Math.max(4, text.slice(at[i].start, at[i].end).lastIndexOf(" ")) }),
  (at, i, text) => ({ start: at[i].start, end: at[i].start + text.slice(at[i].start, at[i].end).split(" ").slice(0, 2).join(" ").length }),
  (at, i, text) => ({ start: at[i].start + text.slice(at[i].start, at[i].end).indexOf(" ") + 1, end: at[i].end }),
  (at, i) => ({ start: at[i].start, end: at[Math.min(i + 1, at.length - 1)].end }),
];
const KINDS = ["task", "event", "note"];
const cal = calendar("Asia/Jerusalem");
const ctx = { cal, today: "2026-12-24", projects: [] };
/** The same few texts come thousands of times, so each is read once. */
const read = new Map<string, boolean>();
const names = (text: string) => read.get(text) ?? (read.set(text, namesMedicine(text)), read.get(text) === true);
const flat = (text: string) => text.replace(/\s+/g, " ").trim();

type Case = { order: Sentence[]; quotes: string[]; sent: string[] };
type Out = Awaited<ReturnType<typeof sortDump>>;
/** Everything that is wrong with a result. */
function faults({ order, quotes, sent }: Case, out: Out): string[] {
  const wrong: string[] = [];
  const own = (item: Out["items"][number]) => String(item.payload.body ?? item.payload.title);
  for (const text of sent) if (names(text) || order.some((s) => s.medicine && text.includes(s.text))) wrong.push(`the model got ${text}`);
  for (const item of out.items) {
    if (item.title !== item.payload.title) wrong.push("two titles");
    if (!names(own(item)) && !names(item.title)) continue;
    const sentence = order.find((s) => s.medicine && s.text === own(item));
    if (!sentence) wrong.push(`nobody typed ${own(item)}`);
    else {
      // The title starts the same sentence, and the explanation quotes the first 160 signs of it.
      if (!sentence.text.startsWith(item.title) || !item.why?.startsWith(`You wrote: “${flat(sentence.text).slice(0, 150)}`)) wrong.push(`the card of ${sentence.text} says something else`);
      if (sentence.missed && item.kind !== "page") wrong.push(`something to do: ${sentence.text}`);
    }
  }
  for (const s of new Set(order)) {
    const times = order.filter((o) => o === s).length;
    const left = out.later.filter((l) => l === s.text).length;
    const cards = out.items.filter((item) => own(item) === s.text).length;
    if (s.medicine && (left || cards !== times)) wrong.push(`${left} times left and ${cards} times on a card: ${s.text}`);
    // Another sentence is left as it is, or a card has it: in its own words, or in the words that it quotes.
    const quoted = () => out.items.some((item) => own(item).includes(s.text) || quotes.some((quote) => (s.text.includes(quote) || quote.includes(s.text)) && flat(item.why ?? "").includes(flat(quote).slice(0, 100))));
    if (!s.medicine && !left && !cards && !quoted()) wrong.push(`lost: ${s.text}`);
  }
  return wrong;
}

test("a brain dump: the model gets no medicine, each such sentence is one whole card, and nothing is lost", async () => {
  let runs = 0;
  const wrong: string[] = [];
  const pairs = QUOTES.flatMap((_, q) => TITLES.map((_, t) => [q, t]));
  for (const [n, order] of TEXTS.entries()) {
    const { text, at } = write(order);
    // One and two sentences meet every quote with every title. Longer ones take their turn. Up to three have both a row
    // for each sentence and only one row, four take turns. The kinds go round.
    for (const [q, t] of order.length < 3 ? pairs : [pairs[n % pairs.length]]) for (const all of order.length < 4 ? [false, true] : [n % 2 > 0]) {
      const rows = all ? order.map((_, i) => i) : [n % order.length];
      const quotes = rows.map((i) => {
        const { start, end } = QUOTES[q](at, i, text);
        return text.slice(start, end).trim();
      });
      const items = rows.map((i, r) => ({ kind: KINDS[(runs + (t % 2 ? i : 0)) % 3], day: "tomorrow", start: "09:00", confidence: 0.9 + r / 1000, title: TITLES[t](order, i), quote: quotes[r] }));
      const sent: string[] = [];
      const out = await sortDump(text, ctx, (rest) => (sent.push(rest), JSON.stringify({ items })));
      const found = faults({ order, quotes, sent }, out);
      if (found.length) wrong.push(JSON.stringify({ found, text, items: items.map(({ kind, title, quote }) => ({ kind, title, quote })), cards: out.items.map((i) => [i.kind, i.title, i.payload.body]), later: out.later }));
      runs++;
    }
  }
  expect(wrong.slice(0, 5)).toEqual([]);
  expect([TEXTS.length, runs]).toEqual([7094, 21524]);
}, 60_000);

test("the check itself sees a swap of two titles, a lost card and a medicine that was sent", async () => {
  const order = [TEN[0], TEN[1], TEN[7]];
  const quotes = order.map((s) => s.text);
  const run = () => sortDump(write(order).text, ctx, () => JSON.stringify({ items: [{ kind: "task", title: "Buy bread", quote: "Buy bread.", confidence: 0.9 }] }));
  expect(faults({ order, quotes, sent: ["Buy bread."] }, await run())).toEqual([]);
  const swapped = await run();
  for (const key of ["title", "payload"] as const) [swapped.items[0][key], swapped.items[1][key]] = [swapped.items[1][key], swapped.items[0][key]] as never;
  expect(faults({ order, quotes, sent: [] }, swapped).length).toBeGreaterThan(0);
  const lost = await run();
  lost.items.splice(1, 1);
  expect(faults({ order, quotes, sent: [] }, lost).length).toBeGreaterThan(0);
  expect(faults({ order, quotes, sent: [quotes[1]] }, await run()).length).toBeGreaterThan(0);
});

test("a memory: exactly the medicine sentences of the message, once", () => {
  const wrong: string[] = [];
  for (const [n, order] of TEXTS.entries()) {
    const { text } = write(order);
    const message = order[0].line?.startsWith("-") ? text : `Remember that ${text}`;
    const own = order.filter((s) => s.medicine).map((s) => s.text).join(" ");
    const facts = [...order.map((_, i) => TITLES[n % TITLES.length](order, i)), "I like tea"];
    const remember = facts.map((content) => ({ content, confidence: 0.9 }));
    const { items } = splitMemory(`Done.\n\`\`\`tempo-memory\n${JSON.stringify({ remember })}\n\`\`\``, [], message);
    const kept = items.map((item) => String(item.payload.content)).filter(namesMedicine);
    // An answer keeps three facts at most, in its own order, as on the wave. The same fact twice is one.
    const first = facts.findIndex((fact) => saysMedicine(fact, message));
    const before = facts.slice(0, Math.max(0, first));
    const asked = first >= 0 && new Set(before).size < 3 && own ? [own] : [];
    if (JSON.stringify(kept) !== JSON.stringify(asked)) wrong.push(JSON.stringify({ message, facts, kept, asked }));
  }
  expect(wrong.slice(0, 5)).toEqual([]);
}, 60_000);
