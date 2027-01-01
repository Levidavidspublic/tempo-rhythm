// Universal chat (contract P05, P06; TRD §2 "chat.ts"): the model menu, one answer, and saved chats.
// The saved job chooses the exact key. Built-in calls go through the budget guard.
// P06: every answer is saved with `chat_thread` (insforge/migrations/20261221035000_tempo-chat-history.sql).
// A saved chat's history comes from the database, not the browser. Chats are archived, never deleted.
// P09: each question searches the user's files, links and past chats (top 8). The hits go in as data,
// not instructions, and the answer carries chips only for the sources it cites.
// P11: an answer may end with one OpenUI block. It leaves the text and is saved, with the chips, on the
// answer (`chat_extras`, insforge/migrations/20261221070000_tempo-chat-extras.sql); a reopened chat
// gets both back. Tempo's own guides join the search (lib/knowledge/seed.ts).
// Coach area: every answer that a model gives sees the person's list and day (lib/ai/coach-day.ts), and what they asked Tempo to remember. A screen that sends `cards` also gets
// proposals for new facts and questions about facts to forget; nothing is saved here. "I'm stuck" gets one
// small step (lib/ai/coach-stuck.ts). Both follow the person's accountability dial (lib/ai/coach-dial.ts). A turn that a corrected or
// forgotten fact came from, or that holds its wording, stays out of the prompt. So does every file, chat, task and
// page that holds it, and every fact that quotes it, except its own replacement: lib/ai/retired-guard.ts, right before the messages are built.
// When the retired wordings cannot be read, nothing saved goes to the AI and a search shows no chats.
import type { NextRequest } from "next/server";
import type { Receipt, chatAccount } from "../../parts/accounts/chat";
import { placeOf, type Stop, stopOf } from "../../ai/stops";
import { NoticeRequired } from "../first-words";
import { BudgetError, chatWithBudget, type Ledger, rpcLedger } from "../../ai/budget";
import { ByokError, userEndpointResolver } from "../../ai/byok";
import { type AnswerContext, jobProvider, KeyFailure, sourceOf, withSource } from "../../ai/job-provider";
import { validDay } from "../../insforge/flow/dates";
import { type CalendarLine, calendarTool, factsOn } from "../../ai/day-facts";
import { daySnapshot, stepFacts } from "../../ai/coach-day";
import { COACH_DIAL_DEFAULT, dialMessage, readDial } from "../../ai/coach-dial";
import {
  askedToRemember,
  isPrivate,
  EMPTY_COACH_CONTEXT,
  type Fact,
  MEMORY_PROMPT,
  contextWithoutRetired,
  type MemoryAnswer,
  memoryMessage,
  parseCoachContext,
  splitMemory,
  statementOf,
} from "../../ai/coach-memory";
import { type StuckTask, fallbackStep, stepReply, stuckStep, stuckTurn } from "../../ai/coach-stuck";
import { didNotCome, hasWords, withoutOpenCard } from "../../ai/cut";
import { conversationDose, conversationRoute, emergencyAnswer, phoneLine } from "../../ai/crisis";
import { markedAnswer, leaveMedicine, medicineContext, medicineFree, namesMedicine, sentencesIn, talkOf, unnamedRemedy, withoutMedicine } from "../../ai/dose";
import { MarkError, onceMore } from "../../ai/dose-lines";
import { withoutRows } from "../../ai/dose-rows";
import { stuckRoute, stuckTask } from "../../ai/stuck-dose";
import { keepTaskLabel } from "../../ai/keep-task";
import { dayOfClock, nowLine, personClock, presentZone, withFreshClock, withSaveRule } from "../../ai/now";
import {
  type AnswerMeta,
  DEFAULT_MODEL_ID,
  isIntensity,
  type ModelOption,
  modelOptions,
} from "../../ai/models";
import { type ChatInput, type ChatMessage, type ProviderDeps, ProviderError, plainError } from "../../ai/provider";
import { normalizeText, onTextLimit, textAllowance } from "../../ai/text-normalization";
import { retiredGuard, taskWithoutRetired, tellsRetired, withoutRetired } from "../../ai/retired-guard";
import { searchQueryOf } from "../../coach-threads";
import type { Proposal } from "../../insforge/flow/contract";
import {
  type ChatThreadSummary,
  chatTitleFrom,
  isChatId,
  parseSavedTurns,
  parseThreadSummaries,
  type SavedTurn,
} from "../../conversationHistory";
import {
  ARTIFACT_PROMPT,
  type ChatArtifact,
  parseArtifact,
  splitArtifact,
} from "../../openui/chat-artifact";
import {
  contextMessage,
  EMPTY_CONTEXT,
  finishAnswer,
  parseChips,
  type SourceChip,
  searchContext,
} from "../../sources/search";
import { readWords, takesWords } from "../help-door";
import { findDanger } from "../../ai/help-scan";
import { owner, type Rpc, reply, rpc } from "./connect";
import { flowRoute, flowSql, propose } from "./flow/proposals";
import { askWithWords, ownWords, self } from "./flow/self";

export const MAX_TURNS = 20;
export const MAX_CHARS = 8000;

const SYSTEM =
  "You are Tempo's coach for adults with ADHD. Answer in short, plain sentences. Be practical. Never shame the person.";

export type ChatDeps = {
  db: Rpc;
  env: Record<string, string | undefined>;
  ledger?: Ledger;
  provider?: ProviderDeps;
};

/** A saved turn, with its OpenUI card and source chips when the answer has them (P11). */
export type SavedChatTurn = SavedTurn & { receipt?: Receipt; vote?: -1 | 1; key?: AnswerMeta["key"]; provider?: string; artifact?: ChatArtifact; sources?: SourceChip[] };

export type SavedChat = {
  private?: true;
  id: string;
  title: string;
  archivedAt: number | null;
  turns: SavedChatTurn[];
};

export type ChatReply =
  | { models: ModelOption[] }
  | { chats: ChatThreadSummary[] }
  /** A search that could not be checked for retired facts: no chats, and the reason. */
  | { chats: ChatThreadSummary[]; error: string; code: "unavailable" }
  | { chat: SavedChat | null }
  | { ok: boolean }
  | ({ intensityApplied: boolean } | { replayed: true }) & {
      text: string;
      meta: AnswerMeta & { receipt?: Receipt };
      calendarLine?: CalendarLine;
      modelFailed?: true;
      cut?: true;
      chatId: string | null;
      answerId?: string;
      vote?: -1 | 1;
      saved: boolean;
      sources: SourceChip[];
      artifact: ChatArtifact | null;
      /** Only for a request with `cards`. `proposals` is null when they could not be made. */
      proposals?: Proposal[] | null;
      forget?: Fact[];
    }
  | { error: string; code: "own_key" | "bad_input" | "bad_model" | "first_words" | "budget" | "provider" | "unavailable"; stop?: Omit<Stop, "text"> };

const accountsOn = () => process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS === "1";
const builtInOptions = (deps: ChatDeps) => modelOptions([deps.env.TEMPO_DEFAULT_MODEL?.trim() || DEFAULT_MODEL_ID], []);

/** Built-in model first, then the models on the user's own keys. A failed key lookup keeps the built-in. */
export async function listModels(u: string, deps: ChatDeps): Promise<ModelOption[]> {
  const builtin = [deps.env.TEMPO_DEFAULT_MODEL?.trim() || DEFAULT_MODEL_ID];
  let keys: { label: string; models: string[] }[] = [];
  try {
    const out = await deps.db("ai_key", { u, op: "list", a: {} });
    if (Array.isArray(out.keys)) {
      keys = (out.keys as Record<string, unknown>[]).map((k) => ({
        label: String(k.label ?? ""),
        models: Array.isArray(k.models) ? k.models.map(String) : [],
      }));
    }
  } catch {
    keys = [];
  }
  return modelOptions(builtin, keys);
}

/** Past turns from the browser. Only user and assistant roles, newest 20, each cut to MAX_CHARS. */
export function parseHistory(input: unknown): ChatMessage[] {
  return (checkedHistory(input, "") ?? []).map(shortened);
}

function chosenTurns(input: unknown): ChatMessage[] {
  const out: ChatMessage[] = [];
  if (!Array.isArray(input)) return out;
  for (let i = input.length - 1; i >= 0 && out.length < MAX_TURNS; i--) {
    const item = input[i];
    if (!item || typeof item !== "object") continue;
    const { role, content } = item as Record<string, unknown>;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string" || !content.trim()) continue;
    out.push({ role, content });
  }
  return out.reverse();
}

/** What a model gets of a long turn. The whole turn is screened first. */
function shortened(turn: ChatMessage): ChatMessage {
  const { content } = turn;
  if (content.length <= MAX_CHARS) return turn;
  return { ...turn, content: namesMedicine(content) ? HIDDEN_TURN : content.slice(0, MAX_CHARS) };
}

// Only the selected turns belong to this request. Charge the original text
// before screening it. The turns come back whole: words of danger can stand at
// the end of a long one. Never send a partial history on refusal.
function checkedHistory(input: unknown, current: string): ChatMessage[] | null {
  if (!Array.isArray(input) || !input.length) return [];
  return onTextLimit(() => {
    const count = textAllowance();
    count(current);
    const turns = chosenTurns(input);
    // The newest turn first, so the count ends as early as it can.
    for (const { content } of turns.toReversed()) count(content);
    return turns;
  }, null);
}

/** Chat and Coach use the same reading for both a refusal and a fixed answer. */
export function fixedAnswer(text: string, earlier: readonly string[], danger: { risk: string; line?: string } | null) {
  if (danger?.risk === "clear") return danger.line ?? markedAnswer("help", text);
  return conversationRoute(text, earlier).own;
}

/** The fixed help answer beside a request that is refused. Nothing is saved and no model is asked. */
export function helpReply(a: Record<string, unknown>, words: string, line?: string) {
  return {
    text: line ?? markedAnswer("help", words), chatId: null, saved: false, sources: [], artifact: null,
    ...(a.cards === true ? { proposals: [], forget: [] } : {}),
    meta: { model: DEFAULT_MODEL_ID, intensity: isIntensity(a.intensity) ? a.intensity : "fast" as const, byok: false },
    intensityApplied: true,
  };
}

/**
 * Words of danger in a message, whatever else is wrong with the request. `maybe` is what a writing field also asks about.
 * It reads the message and the turns before it whole, at any length.
 */
export function helpFirst(a: Record<string, unknown>) {
  if (typeof a.text !== "string") return null;
  const { words } = talkOf(chosenTurns(a.history), (turn) => turn.content, (turn) => turn.role === "user");
  const text = a.text.trim();
  const danger = findDanger(text, words);
  if (!danger) return null;
  // A follow-up that depends on a long history used to get the line beside the refusal.
  // Keep that status without cutting the history used to decide whether help is needed.
  const recent = words.slice(-3);
  const beside = recent.some(turn => turn.length > 65_536) && !findDanger(text) &&
    !recent.some(turn => emergencyAnswer(turn) || findDanger(turn)?.risk === "clear");
  // A normal turn may still answer on its own. Build the refusal only when used.
  return {
    risk: danger.risk,
    line: danger.line,
    beside,
    get reply() { return helpReply(a, danger.words, danger.line); },
  };
}

/**
 * For the help door: the chat shows a refused message as a turn, with help as its answer. A failure is no refusal: then
 * only words that are sure bring help, and the screen shows the way to help beside the others.
 */
export const chatHelp = (raw: string, status: number) => {
  try {
    const a = JSON.parse(raw);
    const help = a?.op === "ask" ? helpFirst(a) : null;
    return help && !help.beside && (help.risk === "clear" || status < 500) ? reply(help.reply) : null;
  } catch {
    return null;
  }
};

/** True when the chosen model or the old chat would be refused. It only reads, so a refused question is never stored. */
export async function refusesChoice(u: string, a: Record<string, unknown>, deps: ChatDeps): Promise<boolean> {
  const [models, chat] = await Promise.all([
    typeof a.model === "string" && a.model && a.model !== DEFAULT_MODEL_ID ? listModels(u, deps) : null,
    isChatId(a.chatId) ? openChat(u, a.chatId, deps, false).catch(() => null) : undefined,
  ]);
  return chat === null || (!!models && !models.some((m) => m.id === a.model));
}

export function liveProvider(db: Rpc, env: ChatDeps["env"], job: "chat" | "plans" = "chat", once = false): ProviderDeps {
  return jobProvider(db, env, job, once);
}

const UNAVAILABLE = {
  error: "Saved chats are not ready yet. Try again later.",
  code: "unavailable",
} as const;
const SEARCH_DOWN = {
  chats: [],
  error: "Couldn't search your chats right now. Try again in a moment.",
  code: "unavailable",
} satisfies ChatReply;
const GONE = {
  error: "That chat is not there anymore. Start a new one.",
  code: "bad_input",
} as const;

/** P11: puts each answer's saved card and chips back on its turn. No extras: the text still opens. */
const answersOn = () => process.env.NEXT_PUBLIC_TEMPO_PART_ANSWERS === "1";
async function addExtras(
  u: string,
  id: string,
  turns: SavedChatTurn[],
  deps: ChatDeps
): Promise<void> {
  if (!turns.some((turn) => turn.role === "assistant")) return;
  let rows: unknown[] = [];
  try {
    const out = await deps.db(answersOn() ? "part_answers" : "chat_extras", { u, op: "list", a: { id } });
    rows = Array.isArray(out.extras) ? out.extras : [];
  } catch {
    return;
  }
  const byId = new Map<string, Record<string, unknown>>();
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    if (typeof r.id === "string") byId.set(r.id, r);
  }
  for (const turn of turns) {
    const extra = turn.role === "assistant" ? byId.get(turn.id) : undefined;
    if (!extra) continue;
    if (answersOn() && (extra.vote === 1 || extra.vote === -1)) turn.vote = extra.vote;
    const artifact = parseArtifact(extra.artifact);
    if (artifact) turn.artifact = artifact;
    const sources = parseChips(extra.sources);
    if (sources.length) turn.sources = sources;
  }
}

/** One saved chat of this user, or null. */
async function openChat(
  u: string,
  id: string,
  deps: ChatDeps,
  withExtras = true
): Promise<SavedChat | null> {
  const out = await deps.db("chat_thread", { u, op: "open", a: { id } });
  const chat = out.chat as Record<string, unknown> | null | undefined;
  if (!chat || typeof chat !== "object") return null;
  const archived = chat.archived_at;
  const turns: SavedChatTurn[] = parseSavedTurns(chat.messages);
  if (withExtras) {
    await addExtras(u, id, turns, deps);
    if (process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS === "1" || turns.some(turn => turn.byok)) {
      const history = await deps.db("answer_settings", { u, op: "history", a: { id } })
        .catch(() => undefined);
      const providers = history?.providers as Record<string, string> | undefined;
      const sources = history?.sources as Record<string, AnswerContext["source"]> | undefined;
      for (const turn of turns) {
        const name = providers?.[turn.id];
        if (turn.byok && typeof name === "string") turn.provider = name;
        const key = sources?.[turn.id]?.key;
        if (turn.byok && key) turn.key = key;
        if (process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS === "1") {
          const source = sources?.[turn.id] as { receipt?: Receipt } | undefined;
          if (source?.receipt) turn.receipt = source.receipt;
        }
      }
    }
  }
  return {
    id,
    ...(isPrivate(chat) && { private: true as const }),
    title: typeof chat.title === "string" ? chat.title : "",
    archivedAt: archived === null || archived === undefined ? null : Number(archived),
    turns,
  };
}

type Hit = Record<string, unknown> | null;
/**
 * SQL cuts a turn of a past chat at 1,500 signs, and a chat is named after the first 60 of its first message. When one of
 * the two is cut, both are read from the chat itself. A turn that cannot be read whole is no hit.
 */
async function wholeHit(u: string, hit: Hit, deps: ChatDeps): Promise<Hit> {
  const [content, name] = [String(hit?.content ?? ""), String(hit?.name ?? "")];
  if (!hit || hit.kind !== "chat") return hit;
  const saved = await openChat(u, String(hit.id), deps, false).catch(() => null);
  if (!saved || saved.private) return null;
  if (content.length < 1500 && !name.endsWith("…")) return hit;
  const turns = saved.turns;
  const turn = turns.find((t) => t.content.startsWith(content));
  const named = turns.find((t) => t.role === "user");
  return turn ? { ...hit, content: turn.content, ...(named && namesMedicine(named.content) && { name: "Past chat" }) } : null;
}

/** List, search, open, archive and unarchive saved chats. Never deletes. */
async function historyOp(
  u: string,
  a: Record<string, unknown>,
  deps: ChatDeps
): Promise<ChatReply> {
  try {
    if (a.op === "threads") {
      const q = typeof a.q === "string" ? searchQueryOf(a.q) : null;
      const out = await deps.db("chat_thread", {
        u,
        op: q ? "search" : "list",
        a: { archived: a.archived === true, q },
      });
      const chats = parseThreadSummaries(out.chats);
      if (!q) return { chats };
      // Search results do not bring a retired fact back. The full list still shows every chat.
      const { wordings } = await retiredGuard(() => flowSql(deps.db, "flow_coach", u, "retired", {}))();
      return wordings ? { chats: withoutRetired(chats, wordings) } : SEARCH_DOWN;
    }
    if (!isChatId(a.id)) return { error: "Pick a chat first.", code: "bad_input" };
    if (a.op === "open") return { chat: await openChat(u, a.id, deps) };
    const out = await deps.db("chat_thread", { u, op: a.op as string, a: { id: a.id } });
    return { ok: out.ok === true };
  } catch {
    return UNAVAILABLE;
  }
}

const HIDDEN_TURN = "(The person changed or forgot what this message said.)";
/**
 * Hides the turns that tell a fact the person has corrected or forgotten since then. When that cannot be
 * checked, no old turn goes along: a shorter memory is better than a fact that was meant to be gone.
 * SQL knows which message a fact came from. The guard knows its wording.
 */
async function cleanHistory(
  u: string,
  history: ChatMessage[],
  ids: (string | null)[],
  deps: ChatDeps,
  guard: ReturnType<typeof retiredGuard>
): Promise<ChatMessage[]> {
  if (!history.length) return history;
  try {
    const turns = history.map(({ content }, i) => ({ content, id: ids[i] ?? null }));
    const [{ keep }, { wordings: out }] = await Promise.all([flowSql(deps.db, "flow_coach", u, "clean", { turns }), guard()]);
    if (!Array.isArray(keep) || keep.length !== history.length) return [];
    if (!out) return [];
    return history.map((turn, i) =>
      keep[i] === true && !tellsRetired(turn, out) ? turn : { ...turn, content: HIDDEN_TURN }
    );
  } catch {
    return [];
  }
}

/** One op for one signed-in user. Never returns a key value. */
export async function chatOp(
  u: string,
  a: Record<string, unknown>,
  deps: ChatDeps
): Promise<ChatReply> {
  if (a.op !== "ask") return answerOp(u, a, deps);
  const help = helpFirst(a);
  if (help?.line) return help.reply;
  // Help comes before every refusal: length, id, model, an old chat that is gone, a budget or a failure.
  // An answer has read the message itself, so only what would be refused is read here.
  try {
    const out = await answerOp(u, a, deps);
    if (!("code" in out)) return out;
    // A provider that fails is no refusal: the screen shows the way to help beside that message.
    return help && (help.risk === "clear" || out.code !== "provider") ? help.reply : out;
  } catch (e) {
    if (help?.risk === "clear") return help.reply;
    throw e;
  }
}

async function answerOp(
  u: string,
  a: Record<string, unknown>,
  deps: ChatDeps
): Promise<ChatReply> {
  if (a.op === "models") {
    if (!accountsOn()) return { models: await listModels(u, deps) };
    // Who answers is chosen in Settings. The menu names that one, so nobody pays without having saved it.
    const own = await (await import("../../parts/accounts/chat")).chatChoice(deps.db, u).catch(() => undefined);
    return { models: own ? [own] : builtInOptions(deps) };
  }
  if (a.op === "threads" || a.op === "open" || a.op === "archive" || a.op === "unarchive")
    return historyOp(u, a, deps);
  if (a.op !== "ask") return { error: "Unknown request.", code: "bad_input" };

  const text = typeof a.text === "string" ? a.text.trim() : "";
  if (!text) return { error: "Write a message first.", code: "bad_input" };
  if (text.length > MAX_CHARS)
    return { error: "That message is too long. Try a shorter one.", code: "bad_input" };
  let intensity = isIntensity(a.intensity) ? a.intensity : "fast";
  const clockNow = personClock(deps.db, u, a.timeZone);
  const savedZone = presentZone(a.timeZone) ? null : clockNow.zone();
  // A saved chat continues from what is stored, so the browser cannot rewrite its past.
  let privateTalk = isPrivate(a);
  let chatId: string | null = null;
  let prior = a.history;
  let ids: (string | null)[] = [];
  if (a.chatId !== undefined && a.chatId !== null) {
    if (!isChatId(a.chatId)) return GONE;
    let saved: SavedChat | null;
    try {
      saved = await openChat(u, a.chatId, deps, false);
    } catch {
      return UNAVAILABLE;
    }
    if (!saved) return GONE;
    privateTalk ||= !!saved.private;
    chatId = saved.id;
    prior = saved.turns;
    ids = saved.turns.slice(-MAX_TURNS).map(({ id }) => (isChatId(id) ? id : null));
  }
  // Keep the full safety context even when a client supplies history from a private thread.
  const mixed = !chatId && !privateTalk && Array.isArray(prior) &&
    prior.some(turn => turn && typeof turn === "object" && isPrivate(turn));
  const checked = checkedHistory(prior, text);
  let history = (checked ?? []).map(shortened);
  const guard = retiredGuard(() => flowSql(deps.db, "flow_coach", u, "retired", {}));
  // Only what the person wrote, also in turns that the AI no longer gets.
  const theirs = history.filter((turn) => turn.role === "user").map((turn) => turn.content);
  const isPerson = (turn: ChatMessage) => turn.role === "user";
  const talk = talkOf(checked ?? [], (turn) => turn.content, isPerson);
  const about = new Set([...talk.byTempo].map((turn) => shortened(turn).content));
  history = mixed ? [] : (await cleanHistory(u, history, ids, deps, guard)).filter((turn) => isPerson(turn) ? !about.has(turn.content) : !emergencyAnswer(turn.content));
  // Local help precedes model validation, including a stale choice in an older tab.
  const danger = findDanger(text, talk.words);
  const own = fixedAnswer(text, talk.words, danger) ?? (checked === null ? markedAnswer("help", text) : undefined);
  const builtIn = builtInOptions(deps);
  const models = own !== undefined || a.tempoOnce === true || !a.model || a.model === DEFAULT_MODEL_ID || accountsOn()
    ? builtIn : await listModels(u, deps);
  // The browser sends DEFAULT_MODEL_ID until its list of models has come: no choice was made.
  const chosen = own === undefined && a.tempoOnce !== true && typeof a.model === "string" && a.model !== DEFAULT_MODEL_ID ? a.model : "";
  // With accounts, any other model is one of a key. The saved choice below decides whether that key pays.
  const pick = !chosen ? models[0] : models.find((m) => m.id === chosen) ??
    (accountsOn() ? { id: chosen.slice(0, 200), byok: true } : undefined);
  if (!pick)
    return { error: "That model is not on your list. Pick another one.", code: "bad_model" };

  const provider = withFreshClock(deps.provider ?? liveProvider(deps.db, deps.env, "chat", a.tempoOnce === true), clockNow);

  let account: ReturnType<typeof chatAccount> | undefined;
  if (process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS === "1" && own === undefined) {
    account = (await import("../../parts/accounts/chat")).chatAccount(
      deps.db, u, provider, a.tempoOnce === true, pick.byok ? pick.id : undefined
    );
  }
  if (provider.select) {
    const select = provider.select;
    let pending: ReturnType<typeof select> | undefined;
    provider.select = async id => {
      pending ??= select(id);
      const route = await pending;
      if (route.intensity) intensity = route.intensity;
      if (!account && pick.byok && !route.endpoint && !route.intensity) {
        // An older shell can still name a key model. Never send that choice to a built-in endpoint.
        const endpoint = await userEndpointResolver(deps.db, deps.env)(id, pick.id).catch(() => null);
        if (!endpoint) throw new KeyFailure(new ByokError("missing"));
        return { endpoint, model: pick.id };
      }
      return route;
    };
  }
  const cards = a.cards === true && !privateTalk;
  // A marked reply never leaves chatWithBudget. Its usage row gives us the
  // provider to pin the single retry to, without retaining any answer text.
  let recordedProvider: string | undefined;
  const call = async (input: Omit<ChatInput, "userId" | "model" | "intensity">) => {
    const question: ChatInput = {
      userId: u,
      model: pick.id === DEFAULT_MODEL_ID ? undefined : pick.id,
      intensity,
      ...input,
      messages: withSaveRule(input.messages, cards ? keepTaskLabel(text) : null),
    };
    const controls = process.env.NEXT_PUBLIC_TEMPO_PART_CONTROLS === "1"
      ? await (await import("./parts/controls")).prepareCoach(question, deps.db)
        .catch((e) => { throw new BudgetError(true, false, stopOf(e)); })
      : undefined;
    const base = deps.ledger ?? rpcLedger(deps.db);
    async function before(maximum?: number) {
      await account?.check(maximum);
      await controls?.reserve(maximum).catch((e) => { throw new BudgetError(true, false, stopOf(e)); });
    }
    const ledger: Ledger = !account && !controls ? base : {
      ...base,
      async reserve(id, usd, site) {
        await before(site.maximum ?? usd);
        if (!base.reserve) throw new BudgetError(true);
        return base.reserve(id, usd, site);
      },
      async reserveOwn(id, app, company, model, maximum, key) {
        await before(maximum);
        if (!base.reserveOwn) throw new BudgetError(false, true);
        return base.reserveOwn(id, app, company, model, maximum, key);
      },
      async record(row, extra) {
        if (extra?.estimate !== undefined) await before(0.01);
        const result = await base.record(row, extra);
        account?.record(row);
        return result;
      },
    };
    const result = await chatWithBudget(controls?.input ?? question, {
      ownOnly: pick.byok || a.ownOnly === true, deps: provider,
      ledger: {
        ...ledger,
        record(row, extra) {
          recordedProvider = row.provider;
          return ledger.record(row, extra);
        },
      },
    });
    return account ? account.verify(result) : result;
  };
  let out: Pick<Awaited<ReturnType<typeof call>>, "text" | "model" | "provider" | "key" | "byok" | "intensityApplied" | "cut">;
  let found = EMPTY_CONTEXT;
  let memory: MemoryAnswer = { text: "", items: [], forget: [] };
  let modelFailed = false;
  let calendarLine: CalendarLine | undefined;
  /** What an answer without any words says instead. */
  let nothing = didNotCome(text);
  const tempo = { text: "", model: DEFAULT_MODEL_ID, provider: "tempo", byok: false, intensityApplied: true };
  /** The model says that this is about a medicine. Then it is as if no model had been asked. */
  let fallback = leaveMedicine(text);
  let marked = false;
  const ofMark = (e: unknown): "" => {
    if (e instanceof MarkError) {
      if (e.code === "medicine") {
        marked = true;
        console.info({ reason: "mark", rule: "MARK" });
      }
      fallback = markedAnswer(e.code, text);
      return "";
    }
    throw e;
  };
  const stuck = own === undefined ? stuckTurn(text, history) : null;
  if (own !== undefined) {
    // Tempo answers this itself: no model, no cost. "Remember that ..." still gets its card, in their own words.
    out = tempo;
    // A question behind the fact, such as "Can you remember that?", makes no question about a dose of it.
    const told = cards && !conversationDose(statementOf(text), talk.words) ? askedToRemember(text) : null;
    memory = splitMemory(own, [], told ? text : "");
  } else if (stuck) {
    out = tempo;
    const given: Record<string, unknown> = await flowSql(deps.db, "flow_coach", u, "stuck", {
      text: stuck.text.slice(0, 4000),
    }).catch(() => ({ task: null, dial: COACH_DIAL_DEFAULT }));
    const task = taskWithoutRetired(given.task as StuckTask | null, (await guard()).wordings);
    const words = stuckRoute(stuck.text, task);
    const step = words.own !== undefined ? null : await stuckStep({ ...stuck, task: stuckTask(task), dial: readDial(given.dial), now: clockNow }, async (asked) => askWithWords(await ownWords(deps.db, u, guard), asked, async (messages) => {
      const facts = await stepFacts((name, op, args) => flowSql(deps.db, name, u, op, args), (await clockNow.zone()).zone, guard, deps.env);
      out = await call({ messages: [...facts, ...messages], json: true });
      return out.text;
    })).catch(ofMark);
    if (step === "") out = tempo;
    else if (step) modelFailed = fallbackStep(step.firstStep);
    memory.text = words.own ?? (step ? stepReply(step) : fallback);
  } else {
    // P09: sources that match the question. A failed search just means no sources.
    // The rows are checked as they are saved, before they are cut and cleaned, and once more as they will be sent.
    const search: Rpc = async (name, args) => {
      const raw = await deps.db(name, args);
      const { wordings } = await guard();
      const kept = (rows: unknown) => (Array.isArray(rows) ? withoutRetired(rows.filter(row => row && !isPrivate(row)), wordings) : []);
      const hits = await Promise.all((kept(raw.hits) as Hit[]).map((hit) => wholeHit(u, hit, deps)));
      return { ...raw, hits: medicineFree(hits), failed: medicineFree(kept(raw.failed)) };
    };
    // The zone is read once for the day and the clock line. withFreshClock reads it again for every send.
    const zoned = savedZone ?? clockNow.zone();
    const [sources, { known, dial }, day, words] = await Promise.all([
      searchContext(u, text, chatId, { db: search }).catch(() => EMPTY_CONTEXT),
      flowSql(deps.db, "flow_coach", u, "context", { text }).then(
        async (raw) => {
          const { memories, tasks, notes } = contextWithoutRetired(raw, await guard());
          return { known: parseCoachContext({ memories: medicineFree(memories), tasks: medicineFree(tasks), notes: medicineFree(notes) }), dial: readDial(raw.dial) };
        },
        () => ({ known: EMPTY_COACH_CONTEXT, dial: COACH_DIAL_DEFAULT })
      ),
      daySnapshot((name, op, a) => flowSql(deps.db, name, u, op, a), { browser: presentZone(a.timeZone), own: zoned }, guard, factsOn(deps.env)),
      // Self area: the person's own words and rules go into every answer that a model gives.
      ownWords(deps.db, u, guard),
    ]);
    // Tempo's own guides too: also their text can say the same as a fact that is gone.
    const { wordings } = await guard();
    found = { items: withoutRetired(sources.items, wordings), failed: withoutRetired(sources.failed, wordings) };
    // A guide of Tempo's own is not the person's text, so it only loses the sentence with a medicine.
    found.items = found.items.map((item) => (item.kind === "knowledge" ? { ...item, text: sentencesIn(item.text).map((s) => s.text).filter((s) => !namesMedicine(s)).join(" ") } : item));
    const { zone, known: zoneKnown } = await zoned;
    const clock = nowLine(Date.now(), zone, zoneKnown);
    // A task that the day holds back is not named here either.
    known.tasks = known.tasks.filter((task) => day.mayName(task.id));
    const system = [
      SYSTEM,
      clock,
      dialMessage(dial),
      words,
      ARTIFACT_PROMPT,
      cards ? MEMORY_PROMPT : null,
      memoryMessage(known),
      dayOfClock(day.message, clock),
      day.facts ? dayOfClock(day.facts.message, clock) : null,
      contextMessage(found),
    ].filter((content) => content !== null);
    // Before anything is shown or saved: nothing the AI wrote speaks of a medicine (lib/ai/dose.ts).
    const said = [...theirs, text].join("\n");
    const send = async (more: ChatMessage[] = [], once?: ChatInput["once"]) => {
      const messages: ChatMessage[] = [
        ...system.map((content) => ({ role: "system" as const, content })),
        ...more, ...history, { role: "user", content: text, own: text },
      ];
      const facts = day.facts && dayOfClock(day.facts.message, clock) === day.facts.message ? day.facts : undefined;
      let reply = await call({ once, messages, tool: facts && !once ? calendarTool : undefined });
      const parts: string[] = [];
      let line: CalendarLine | undefined;
      // Read at most a week of individual days per round. Keep one link to the first read.
      for (let round = 0; facts && reply.toolArguments; round++) {
        if (round >= 3) throw new ProviderError("bad_response");
        for (const args of reply.toolArguments.slice(0, 7)) {
          const result = await facts.run(args);
          messages.splice(messages.length - history.length - 1, 0, { role: "system", content: result.message });
          line ??= result.line;
        }
        const skipped = reply.toolArguments.slice(7, 43).map(args => {
          // Only validated dates may enter a system message.
          let date = "unknown date";
          try {
            const value = JSON.parse(args)?.date;
            if (typeof value === "string" && validDay(value)) date = value;
          } catch { /* malformed call */ }
          return "Not read: " + date;
        });
        if (reply.toolArguments.length > 43) skipped.push("All remaining calls were also not read.");
        if (skipped.length) messages.splice(messages.length - history.length - 1, 0, { role: "system", content: skipped.join("\n") });
        if (reply.text.trim()) parts.push(reply.text);
        const prior = parts.map(content => ({ role: "assistant" as const, content }));
        reply = await call({ once: reply, messages: [...messages.slice(0, -1), ...prior, messages.at(-1)!], tool: calendarTool });
      }
      const sources = cards ? [text, ...(chatId ? history.filter(isPerson).map(t => t.content).filter(t => t !== HIDDEN_TURN) : [])] : [];
      const read = splitMemory([...parts, reply.text], known.memories, cards ? text : "", said, factsOn(deps.env), sources);
      const came = withoutOpenCard(read.text);
      const safe = withoutMedicine(came, {
        asked: text,
        onRule: rule => console.info({ reason: "word", rule }),
      });
      return { read, came, safe, out: reply, line };
    };
    let got: Awaited<ReturnType<typeof send>> | "";
    try {
      got = await send().catch(ofMark);
    } catch (e) {
      const refusal: ChatReply | null = e instanceof KeyFailure
        ? { error: account ? e.message + " Check your key or choose Tempo for this answer." : e.message, code: "own_key" }
        : e instanceof NoticeRequired ? { error: e.message, code: "first_words" }
        : e instanceof BudgetError ? { error: e.message, code: "budget", ...(e.stop && { stop: placeOf(e.stop) }) } : null;
      if (!refusal) return { error: plainError(e), code: "provider" };
      // Help instead of the refusal. It is kept like every answer, so the question does not stay alone.
      if (!danger) return refusal;
      fallback = markedAnswer("help", text);
      got = "";
    }
    const hasContext = () => medicineContext(text) || unnamedRemedy(text) || (checked ?? []).some(turn => medicineContext(turn.content));
    let twiceWithheld = false;
    if (marked && recordedProvider && !hasContext()) {
      const content = "Help still comes first. Check the message and recent conversation again. Give an ordinary answer if there is nothing medical. If this is about medicine or you are in any doubt, return the medicine mark again.";
      const once = { provider: recordedProvider, intensityApplied: false };
      const again = await send([{ role: "system", content, own: content }], once).catch(ofMark).catch(() => null);
      // A mark stands unless a complete, safe answer replaces it.
      if (again && hasWords(again.safe)) got = again;
    } else if (got && hasWords(got.came) && !got.safe) {
      const again = await send([onceMore(text)], got.out).catch(ofMark).catch(() => null);
      if (again === "") got = "";
      else if (again && hasWords(again.came)) {
        got = { ...again, safe: again.safe || withoutRows(again.came) };
        twiceWithheld = !got.safe && !hasContext();
      }
    }
    if (!got) [out, found, memory] = [tempo, EMPTY_CONTEXT, { items: [], forget: [], text: fallback }];
    else [out, memory] = [got.out, { ...got.read, text: got.safe }];
    if (got && (!hasWords(got.came) || twiceWithheld)) {
      modelFailed = true;
      found = EMPTY_CONTEXT;
      memory = { text: "", items: [], forget: [] };
    } else {
      nothing = leaveMedicine(text);
      if (got && got.safe) calendarLine = got.line;
    }
  }
  const model = !out.byok && pick.id === DEFAULT_MODEL_ID ? DEFAULT_MODEL_ID : out.model;
  // P11: the OpenUI block leaves the text; an answer that was only a block keeps its title as text.
  const split = splitArtifact(memory.text);
  const spoken = hasWords(split.text) ? split.text : split.artifact?.fallback.split("\n")[0] || nothing;
  const answer = finishAnswer(spoken, found, factsOn(deps.env));
  const answerText = answer.text || nothing;
  const receipt = account?.receipt();
  const source = receipt ? { ...sourceOf(out, intensity), receipt } : out.key ? sourceOf(out) : undefined;

  // Save both turns. A failed save keeps the answer on screen and says so (saved=false).
  let answerId: string | undefined;
  let saved = false;
  if (!privateTalk) try {
    // The coach adapter finishes a previously saved question. Preserve that boundary.
    const inline = receipt && (answersOn() || deps.provider?.resolveUserEndpoint);
    const row = await withSource(deps.db, inline ? undefined : source)(answersOn() ? "part_answers" : "chat_thread", {
      u,
      op: "save",
      a: {
        id: chatId,
        title: chatTitleFrom(text),
        user: text,
        assistant: answerText,
        ...(inline && { answer_source: source }),
        ...(answersOn() && { artifact: split.artifact ?? undefined,
          sources: await (await import("./parts/answers")).snapshots(answer.sources, found) }),
        model,
        intensity,
        provider: out.provider,
        byok: out.byok,
      },
    });
    // A competing request already saved this turn. Never attach the losing
    // generation's sources, artifact or proposals to the winning answer.
    if (row.replayed === true && isChatId(row.id) && typeof row.answer === "string") {
      return {
        text: row.answer, meta: row.meta as AnswerMeta, chatId: row.id, saved: true,
        replayed: true,
        sources: answersOn() && Array.isArray(row.sources) ? row.sources as SourceChip[] : [],
        artifact: answersOn() ? (row.artifact as ChatArtifact | null) ?? null : null,
        ...(answersOn() && isChatId(row.answerId) && { answerId: row.answerId }),
        ...(answersOn() && (row.vote === 1 || row.vote === -1) && { vote: row.vote as -1 | 1 }),
        ...(cards ? { proposals: [], forget: [] } : {}),
      };
    }
    if (isChatId(row.id)) {
      chatId = row.id;
      if (answersOn() && isChatId(row.answerId)) answerId = row.answerId;
      saved = true;
    }
  } catch {
    saved = false;
  }
  // P11: the card and chips go on the saved answer. If that fails, they still show now.
  if (!answersOn() && saved && chatId && (split.artifact || answer.sources.length > 0)) {
    try {
      await deps.db("chat_extras", {
        u,
        op: "set",
        a: {
          id: chatId,
          artifact: split.artifact,
          sources: answer.sources.length > 0 ? answer.sources : null,
        },
      });
    } catch {
      // Not migrated yet, or the database is busy: the answer text is saved either way.
    }
  }
  // The coach never saves a fact itself. The person says yes on the card.
  let proposals: Proposal[] | null = [];
  // A forget card also replaces the last open batch, even when it brings
  // no new facts. Never retire cards across unsaved conversations.
  if (cards && memory.items.length && !saved) proposals = null;
  if (cards && saved && (memory.items.length || (chatId && memory.forget.length))) {
    proposals = await propose(deps.db, u, {
      items: memory.items,
      replaceChat: !!(saved && chatId),
      from: { area: "coach", id: saved ? chatId : null },
    }).then(
      (made) => made.proposals,
      () => null
    );
  }
  return {
    text: answerText,
    ...(process.env.NEXT_PUBLIC_TEMPO_PART_NEWLOOK === "1" && out.cut && !modelFailed && { cut: true as const }),
    ...(calendarLine && !emergencyAnswer(answerText) && !answerText.split("\n").some(phoneLine)
      && !onTextLimit(() => {
        const words = normalizeText(answerText).replace(/[\p{M}\p{Cf}]/gu, "").replace(/\s+/g, " ");
        return /\b(?:101|1201|911|112|999|988|ERAN|Samaritans|116 ?123|emergency|ER|hospital|ambulance|crisis|suicide|unsafe)\b/i.test(words)
          || /חירום|חדר מיון|למיון|בית חולים|אמבולנס|מד["״]?א|ער["״]?ן|התאבד/.test(words);
      }, true)
      && { calendarLine }),
    meta: { model, intensity, byok: out.byok, ...(receipt && { receipt }), ...(out.byok && { provider: out.provider }), ...(out.key && { key: out.key }) },
    ...(modelFailed && { modelFailed: true as const }),
    intensityApplied: out.intensityApplied,
    chatId,
    saved,
    ...(answerId && {answerId}),
    sources: answer.sources,
    artifact: split.artifact,
    ...(cards ? { proposals, forget: memory.forget } : {}),
  };
}

const STATUS: Record<string, number> = {
  bad_input: 400,
  own_key: 502,
  bad_model: 400,
  first_words: 409,
  budget: 429,
  provider: 502,
  unavailable: 503,
};

/** POST /api/chat. Same guards as /api/ai-keys: Tempo session header, same site, JSON, signed in. */
async function answerChat(
  request: NextRequest,
  db: Rpc = rpc,
  identity = owner,
  deps?: Partial<ChatDeps>
) {
  // The self area ("Plan my day with me" and what the person brings in) has no address of its own yet. Same guards.
  if (new URL(request.url).searchParams.get("area") === "self") return flowRoute(request, self, db, identity);
  if (
    request.headers.get("x-tempo-session") !== "1" ||
    request.headers.get("sec-fetch-site") === "cross-site" ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return reply({}, 403);
  try {
    const u = await identity(request);
    if (!u) return reply({}, 403);
    const raw = await readWords(request, 256 * 1024);
    if (!raw) return reply({}, 413);
    const a = JSON.parse(raw);
    if (!a || typeof a !== "object" || Array.isArray(a)) return reply({}, 400);
    if (answersOn() && (a.op === "answerVote" || a.op === "answerSources"))
      return reply(await (await import("./parts/answers")).answers(u, a, db));
    const out = await chatOp(u, a, { db, env: process.env, ...deps });
    return reply(out, "code" in out ? (STATUS[out.code] ?? 400) : 200);
  } catch (error) {
    if (error instanceof KeyFailure) return reply({ code: "own_key", error: error.message }, 502);
    return reply({}, 503);
  }
}
export const chatRoute = takesWords(answerChat, chatHelp);
