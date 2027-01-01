// Operations of the self area (docs/contracts/tempo-wave.md section 11b): bring yourself in, my words, and
// "Plan my day with me". SQL: insforge/migrations/20261225170500_self-import.sql and 20261225170700_self-check.sql.
// Every other name is refused here, also the ones our own server code uses in SQL (words, memories, save_plan).
import { chatWithBudget, rpcLedger } from "../../../ai/budget";
import { dialMessage, readDial } from "../../../ai/coach-dial";
import { findDanger } from "../../../ai/help-scan";
import { contextWithoutRetired } from "../../../ai/coach-memory";
import { conversationDose, conversationRoute } from "../../../ai/crisis";
import { markedAnswer, medicineFree } from "../../../ai/dose";
import { KeyFailure } from "../../../ai/job-provider";
import { stopOf } from "../../../ai/stops";
import { MarkError } from "../../../ai/dose-lines";
import { withFakePlan, withFakeStep } from "../../../ai/fakes/self";
import { type ChatMessage, isFakeMode, ProviderError } from "../../../ai/provider";
import { type Retired, fold, retiredGuard, tellsRetired, textWithoutRetired, wordingsAgainst, withoutRetired } from "../../../ai/retired-guard";
import { fail, reason, validId } from "../../../insforge/flow/contract";
import { validDay } from "../../../insforge/flow/dates";
import { DAY_WORDS, type Day, fitting, fittingSkills, freeTime, makePlan, MAX_MORNING, openTasks, type SkillRow, sortWords, wordsMessage } from "../../../self/plan";
import { type Answers, askInParts } from "../../../self/review";
import { liveProvider } from "../chat";
import type { Input, Rpc } from "../connect";
import { type AreaHandler, flowSql } from "./proposals";

/** The whole request, saving too. A save that is not back by then may still have made its cards: the screen reads them again. */
const REQUEST_MS = 59_500;
/** The wait for the AI. After that "Suggest my day" is the quicker way. */
const PATIENCE_MS = 58_000;
/** The first answer has to be there by then, so that the second one has at least twenty seconds. */
const FIRST_MS = 37_000;
/**
 * The room for one answer, and the thinking counts in it. With 2,000 half the plans were cut there, and the longest whole
 * one took 1,909. Twice the longest seen is 4,000. This is also about what the model writes in FIRST_MS.
 */
const PLAN_TOKENS = 5_000;
type Row = { id: string; content: string };
const rows = <T>(value: unknown) => (Array.isArray(value) ? (value as T[]) : []);
const id = (input: Input) => (typeof input.id === "string" && validId(input.id) ? input.id : fail("validation"));
const ids = (input: Input) =>
  Array.isArray(input.ids) && input.ids.length <= 100 && input.ids.every((one) => typeof one === "string" && validId(one)) ? input.ids : fail("validation");
const guardOf = (db: Rpc, u: string) => retiredGuard(() => flowSql(db, "flow_coach", u, "retired", {}));

/** The person's words and rules for a prompt, in every chat and plan. Null when there are none or they can't be read. */
export async function ownWords(db: Rpc, u: string, guard: () => Promise<Retired>): Promise<string | null> {
  try {
    const raw = await flowSql(db, "flow_self", u, "words", {});
    return wordsMessage(raw.words, (await guard()).wordings);
  } catch {
    return null;
  }
}

/** "I'm stuck", in the chat and on the Coach screen: asks with the person's words in front. */
export function askWithWords(words: string | null, messages: ChatMessage[], ask: (messages: ChatMessage[]) => Promise<string>) {
  const all = words ? [{ role: "system" as const, content: words }, ...messages] : messages;
  return isFakeMode(process.env) ? withFakeStep(all, ask) : ask(all);
}

export type Held = { id: string; old: string | null; now: string | null };
/** The live facts that the coach's guard holds back, each with the old fact it repeats and what replaced that. */
async function held(db: Rpc, u: string): Promise<{ held: Held[]; unknown: boolean }> {
  const raw = await flowSql(db, "flow_coach", u, "retired", {});
  const retired = await retiredGuard(async () => raw)();
  if (!retired.wordings) return { held: [], unknown: true };
  const memories = rows<Row>((await flowSql(db, "flow_self", u, "memories", {})).memories);
  const given = new Set(contextWithoutRetired({ memories }, retired).memories.map((m) => m?.id));
  const gone = rows<{ said: string; source: string | null; by: string | null }>(raw.gone);
  return {
    unknown: false,
    held: memories
      .filter((m) => !given.has(m.id))
      .map((m) => {
        const hits = (wordingsAgainst(m.id, retired) ?? []).filter((wording) => tellsRetired(m.content, [wording]));
        // The longest old wording says best which one it is.
        const why = gone
          .filter((g) => hits.includes(fold(g.said)) || (g.source !== null && hits.includes(fold(g.source))))
          .sort((a, b) => b.said.length - a.said.length);
        const best = why.find((g) => g.by) ?? why[0];
        return { id: m.id, old: best?.said ?? null, now: memories.find((other) => other.id === best?.by)?.content ?? null };
      }),
  };
}

/** Not started when no time is left, and not waited for after that. */
async function within<T>(left: number, work: () => Promise<T>): Promise<T> {
  if (left <= 0) throw new ProviderError("timeout");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new ProviderError("timeout")), left); });
  try {
    return await Promise.race([late, work()]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * One answer for the plan, or null when no whole one came in time. A cut JSON is thrown away in chatWithBudget, after the
 * help and medicine marks in it were read. A mark counts from the moment the model gave it, so no clock can take it away.
 */
async function askPlan(db: Rpc, userId: string, messages: ChatMessage[], brief: boolean, until: number): Promise<string | null> {
  const left = until - Date.now();
  if (left <= 0) return null;
  const signal = AbortSignal.timeout(brief ? left : Math.min(FIRST_MS, left));
  let marked: (error: MarkError) => void = () => {};
  const stop = new Promise<never>((_, no) => {
    marked = no;
    signal.addEventListener("abort", () => no(new ProviderError("timeout")), { once: true });
  });
  try {
    const call = chatWithBudget(
      { userId, intensity: brief ? "fast" : "think", directAnswer: true, json: true, maxTokens: PLAN_TOKENS, messages, signal },
      { feature: "self", tag: "plan-day", ledger: rpcLedger(db), deps: liveProvider(db, process.env, "plans"), marked }
    );
    return (await Promise.race([stop, call])).text;
  } catch (error) {
    if (error instanceof ProviderError && (error.code === "bad_response" || error.code === "timeout")) return null;
    throw error;
  }
}

async function planDay(all: Rpc, u: string, input: Input) {
  const start = Date.now();
  const db: Rpc = (name, args) => within(start + REQUEST_MS - Date.now(), () => all(name, args));
  const { date, browserZone } = input;
  const written = input.text ?? "";
  if (typeof written === "string") {
    const danger = findDanger(written);
    if (danger?.line) return { own: danger.line };
  }
  if (typeof date !== "string" || !validDay(date) || typeof written !== "string" || written.length > MAX_MORNING) return fail("validation");
  // The same front door as the chat: what Tempo answers itself reads nothing and asks no model.
  const { own: answer } = conversationRoute(written, []);
  if (answer !== undefined) return { own: answer };
  const args = { date, ...(typeof browserZone === "string" ? { browserZone } : {}) };
  const guard = guardOf(db, u);
  const day = (await flowSql(db, "flow_today", u, "open_day", args)) as unknown as Day;
  const now = Date.now();
  if (!freeTime(day, now).length) return { full: true };
  const retired = await guard();
  // Without the old wordings nobody can say what is still true, so nothing saved goes to the AI.
  if (!retired.wordings) return fail("unavailable");
  // A morning text can be an old note that was pasted. What repeats an old fact stays here, and the person reads that.
  const text = textWithoutRetired(written.trim(), retired);
  const tasks = medicineFree(openTasks(day, retired.wordings).filter((t) => conversationDose(t.title) !== "emergency"));
  const about = [text, ...tasks.map((t) => t.title), ...withoutRetired(day.events, retired.wordings).map((e) => e.title)].join("\n").slice(0, 8000);
  const weekday = new Date(`${date}T00:00:00Z`).toLocaleDateString("en", { weekday: "long", timeZone: "UTC" });
  const find = (what: string) => flowSql(db, "flow_coach", u, "context", { text: what });
  const [byDay, byText, own, index] = await Promise.all([
    find(`${DAY_WORDS} ${weekday}`),
    about.trim() ? find(about) : null,
    ownWords(db, u, guard),
    flowSql(db, "connect_library", u, "index", {}),
  ]);
  const known = [byText, byDay].flatMap((raw) => (raw ? medicineFree(contextWithoutRetired(raw, retired).memories) : [])) as Row[];
  if (!Array.isArray(index.items)) return fail("unavailable");
  const skills = [];
  for (const skill of fittingSkills(medicineFree(withoutRetired(rows<SkillRow>(index.items), retired.wordings)), about)) {
    const { body } = await flowSql(db, "connect_library", u, "load", { id: skill.id, description: skill.description });
    if (typeof body !== "string") return fail("unavailable");
    // A skill that repeats an old fact or names a medicine is held back whole, like a memory.
    if (medicineFree([body]).length && !tellsRetired(`${skill.name}: ${body}`, retired.wordings)) skills.push({ id: skill.id, name: skill.name, body });
  }
  const plan = await makePlan(
    { day, tasks, memories: fitting(known, about, weekday), skills, words: own, dial: dialMessage(readDial(byDay.dial)), text, now, retired: retired.wordings },
    (messages, brief) => {
      const ask = (asked: ChatMessage[]) => askPlan(db, u, asked, brief, start + PATIENCE_MS);
      return isFakeMode(process.env) ? withFakePlan(messages, ask) : ask(messages);
    }
  );
  if (!plan) return fail("unavailable");
  const { items, memories, skills: used } = plan;
  const saved = await flowSql(db, "flow_self", u, "save_plan", { ...args, items, memories, skills: used });
  return text === written.trim() ? saved : { ...saved, cut: true };
}

export const self: AreaHandler = async ({ u, op, input, db }) => {
  const run = (name: string, a: Input = {}) => flowSql(db, "flow_self", u, name, a);
  switch (op) {
    case "mine": {
      const [out, { wordings }] = await Promise.all([run(op), guardOf(db, u)()]);
      // When the old wordings can't be read, the coach gets no words at all until they can.
      return { ...out, left: wordings ? sortWords(out.words, wordings).left : null };
    }
    case "import": {
      const { last, source, memories, words, skills, seen } = input;
      return run(op, { id: id(input), last, source, memories, words, skills, seen });
    }
    case "settle":
    case "undo":
    case "remove_word":
    case "skill":
      return run(op, { id: id(input) });
    case "live":
      return run(op, { ids: ids(input) });
    case "held":
      return held(db, u);
    case "check": {
      // Before the list is shown: which lines are here, out or new, as the database compares them when it saves.
      // With the imports of this list also: which lines they have already.
      const { memories, words, skills } = input;
      return askInParts({ memories, words, skills, ids: input.ids === undefined ? undefined : ids(input) }, (part) => run(op, part as Input) as Promise<Answers>);
    }
    case "plan":
      return run(op, { date: input.date });
    case "plan_day":
      try {
        return await planDay(db, u, input);
      } catch (error) {
        if (error instanceof MarkError) return { own: markedAnswer(error.code, String(input.text ?? "")) };
        if (error instanceof KeyFailure || stopOf(error)) throw error;
        const code = reason(error);
        return fail(code === "validation" ? code : "unavailable");
      }
    default:
      return fail("validation");
  }
};
