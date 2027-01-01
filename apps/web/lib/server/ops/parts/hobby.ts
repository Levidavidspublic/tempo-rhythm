// Operations of "Start something new". The path is a goal path of the roadmap part, so it uses its table and its function
// (insforge/migrations/20270102130600_roadmap.sql): the same owner check, and erased with the account.
//   path: a subject or a syllabus becomes a path. Nothing is saved.   next: one answer changes only the next week.
//   list, save, remove: the saved paths of this person.
import "../../../parts/hobby/fixture";
import { BudgetError, chatWithBudget, rpcLedger } from "../../../ai/budget";
import { markedAnswer, namesMedicine } from "../../../ai/dose";
import { MarkError } from "../../../ai/dose-lines";
import { findDanger } from "../../../ai/help-scan";
import { KeyFailure } from "../../../ai/job-provider";
import { ProviderError } from "../../../ai/provider";
import { stopOf } from "../../../ai/stops";
import { fail, validId } from "../../../insforge/flow/contract";
import { validDay } from "../../../insforge/flow/dates";
import {
  amounts, answers, type Ask, generalPlan, hobbies, MAX_ANSWER, MAX_SUBJECT, MAX_SYLLABUS, nextSmall, readPlan, readWeek,
  savedData, type WeekAnswer,
} from "../../../parts/hobby/model";
import { AGAIN, PATH, pathInput, WEEK, weekInput } from "../../../parts/hobby/prompt";
import { NoticeRequired } from "../../first-words";
import { liveProvider } from "../chat";
import type { Input, Rpc } from "../connect";
import { readJson } from "../flow/capture";
import type { AreaCall } from "../flow/proposals";

const ATTEMPT_MS = 22_000;

/** Only an unusable answer (null) warrants a second question. A failed send (undefined) ends the wait. */
async function think(db: Rpc, u: string, tag: "hobby-path" | "hobby-week", system: string, user: string,
  signal: AbortSignal, again = "") {
  if (signal.aborted) return undefined;
  // Bound the entire call, including the ledger. A safety mark wins as soon as it arrives.
  let marked: (error: MarkError) => void = () => {};
  const stop = new Promise<never>((_, reject) => {
    marked = reject;
    signal.addEventListener("abort", () => reject(new ProviderError("timeout")), { once: true });
  });
  try {
    const call = chatWithBudget(
      {
        userId: u, intensity: "fast", directAnswer: true, singleAttempt: true, json: true, maxTokens: 6000, signal,
        messages: [{ role: "system", content: [`[[tool:${tag}]]`, system, again].filter(Boolean).join("\n\n") }, { role: "user", content: user }],
      },
      { feature: "coach", tag, ledger: rpcLedger(db), deps: liveProvider(db, process.env), marked }
    );
    return readJson((await Promise.race([stop, call])).text);
  } catch (error) {
    if (error instanceof MarkError || error instanceof KeyFailure || stopOf(error)) throw error;
    if (error instanceof NoticeRequired) return fail("approval");
    if (error instanceof BudgetError) return fail("rate-limit");
    if (error instanceof ProviderError && error.code === "bad_response") return null;
    return undefined;
  }
}

const text = (v: unknown, max: number) =>
  v === undefined || v === null ? "" : typeof v === "string" && v.length <= max ? v.replace(/\0/g, " ").trim() : fail("validation");
const strings = (v: unknown): string[] =>
  typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(strings) : [];

/** Help stands before every refusal. A "maybe" can be closed by the person, a clear one cannot. */
function help({ subject, can, have, syllabus, content, dismissed }: Input) {
  const danger = findDanger(strings([subject, can, have, syllabus, content]).join("\n"));
  return danger && (danger.risk === "clear" || dismissed !== true) ? { help: true as const, sure: danger.risk === "clear" } : null;
}

async function path(db: Rpc, u: string, input: Input, until: number, disconnected?: AbortSignal) {
  const words = strings([input.subject, input.can, input.have, input.syllabus]).join("\n");
  if (namesMedicine(words)) return { say: markedAnswer("medicine", words) };
  const ask: Ask = {
    subject: text(input.subject, MAX_SUBJECT),
    can: text(input.can, MAX_ANSWER),
    have: text(input.have, MAX_ANSWER),
    syllabus: text(input.syllabus, MAX_SYLLABUS),
    minutes: amounts.find((n) => n === input.minutes) ?? null,
  };
  if (!ask.subject && !ask.syllabus) return fail("validation");
  const user = pathInput(ask);
  try {
    for (const again of ["", AGAIN]) {
      const left = until - Date.now();
      if (left <= 0 || disconnected?.aborted) break;
      const timer = AbortSignal.timeout(Math.min(ATTEMPT_MS, left));
      const signal = disconnected ? AbortSignal.any([timer, disconnected]) : timer;
      const answer = await think(db, u, "hobby-path", PATH, user, signal, again);
      if (answer === undefined || signal.aborted) break;
      const plan = readPlan(answer, ask);
      if (plan) return { plan, general: false };
    }
  } catch (error) {
    if (!(error instanceof MarkError)) throw error;
    if (error.code === "help") return { help: true, sure: true };
    return { say: markedAnswer(error.code, ask.subject || ask.syllabus.slice(0, 200)) };
  }
  return { plan: generalPlan(ask), general: true };
}

/** One of the roadmap's own calls. Its refusals keep their meaning. */
async function store(db: Rpc, u: string, op: "mine" | "save" | "remove", a: Input = {}) {
  const out = await db("part_roadmap_op", { u, op, a });
  if (out.error) return fail(out.error === "conflict" ? "stale" : out.error === "approval" ? "approval" : "unavailable");
  return { items: hobbies(out.items) };
}

export const hobby = async ({ u, op, input, db, request }: AreaCall, started = Date.now()) => {
  const first = help(input);
  if (first) return first;
  // A tab can outlive its sign-in. Only the session names the owner.
  if (input.account !== u) return fail("session");
  if (op === "list") return store(db, u, "mine");
  if (op === "path") return path(db, u, input, started + 2 * ATTEMPT_MS, request?.signal);

  const { id, revision } = input;
  if (typeof id !== "string" || !validId(id) || (revision !== undefined && (typeof revision !== "string" || !validId(revision))))
    return fail("validation");
  if (op === "save") {
    const content = savedData.safeParse(input.content);
    if (!content.success) return fail("validation");
    return store(db, u, "save", { id, ...(revision ? { revision } : {}), kind: "path", content: content.data });
  }
  if (!revision) return fail("validation");
  if (op === "remove") return store(db, u, "remove", { id, revision });
  if (op !== "next") return fail("validation");

  const { answer, day } = input;
  if (typeof answer !== "string" || !Object.hasOwn(answers, answer) || typeof day !== "string" || !validDay(day)) return fail("validation");
  const entry = (await store(db, u, "mine")).items.find((item) => item.id === id);
  if (!entry) return fail("missing");
  if (entry.revision !== revision) return fail("stale");
  const { content } = entry;
  const limit = content.hobby.practice.minutes;
  const own = nextSmall(content.hobby.week.items, answer as WeekAnswer, limit);
  // The plain week stands in for any answer that cannot be shown, and the question is never lost.
  const week = await think(db, u, "hobby-week", WEEK, weekInput(content, answer as WeekAnswer, limit), AbortSignal.timeout(ATTEMPT_MS))
    .then((out) => readWeek(out, limit), (error) => { if (error instanceof MarkError) return null; throw error; }) ?? own;
  return store(db, u, "save", {
    id, revision, kind: "path",
    content: { ...content, hobby: { ...content.hobby, week: { n: content.hobby.week.n + 1, start: day, items: week.map((s) => ({ ...s, done: false })) } } },
  });
};
