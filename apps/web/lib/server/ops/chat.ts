// Universal chat (contract P05, P06; TRD §2 "chat.ts"): the model menu, one answer, and saved chats.
// Built-in calls go through the budget guard (P03). The user's own key answers when it lists the model (P04).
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
import { NoticeRequired } from "../first-words";
import { BudgetError, chatWithBudget, type Ledger, rpcLedger } from "../../ai/budget";
import { userEndpointResolver } from "../../ai/byok";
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
import { type StuckTask, fallbackStep, stepReply, stuckAsksAi, stuckStep, stuckTurn } from "../../ai/coach-stuck";
import { didNotCome, hasWords, withoutOpenCard } from "../../ai/cut";
import { concern, conversationDose, conversationRoute, emergencyAnswer, phoneLine } from "../../ai/crisis";
import { markedAnswer, leaveMedicine, medicineFree, MEDICINE_HISTORY, namesMedicine, sentencesIn, talkOf, withoutMedicine } from "../../ai/dose";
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
  searchNotice,
} from "../../sources/search";
import { findDanger } from "../../ai/help-scan";
import { readBodyLimited } from "../read-body";
import { owner, type Rpc, reply, rpc } from "./connect";
import { flowRoute, flowSql, propose } from "./flow/proposals";
import { askWithWords, ownWords, self, wordsUnavailable } from "./flow/self";

export const MAX_TURNS = 20;
export const MAX_CHARS = 8000;

const SYSTEM =
  "You are Tempo's coach for adults with ADHD. Answer in short, plain sentences. Be practical. Never shame the person.";

export type ChatDeps = {
  db: Rpc;
  env: Record<string, string | undefined>;
  ledger?: Ledger;
  holdPreviews?: () => void;
  provider?: ProviderDeps;
};

/** A saved turn, with its OpenUI card and source chips when the answer has them (P11). */
export type SavedChatTurn = SavedTurn & { artifact?: ChatArtifact; sources?: SourceChip[] };

export type SavedChat = {
  /** The text opened, but cards and sources need a retry. */
  extrasUnavailable?: true;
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
      meta: AnswerMeta;
      calendarLine?: CalendarLine;
      modelFailed?: true;
      chatId: string | null;
      saved: boolean;
      sources: SourceChip[];
      artifact: ChatArtifact | null;
      /** Only for a request with `cards`. `proposals` is null when they could not be made. */
      proposals?: Proposal[] | null;
      forget?: Fact[];
    }
  | { error: string; code: "bad_input" | "bad_model" | "first_words" | "budget" | "provider" | "unavailable" };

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

/** The fixed help answer beside a request that is refused. Nothing is saved and no model is asked. */
export function helpReply(a: Record<string, unknown>, words: string) {
  return {
    text: markedAnswer("help", words), chatId: null, saved: false, sources: [], artifact: null,
    ...(a.cards === true ? { proposals: [], forget: [] } : {}),
    meta: { model: DEFAULT_MODEL_ID, intensity: isIntensity(a.intensity) ? a.intensity : "fast" as const, byok: false },
    intensityApplied: true,
  };
}

/**
 * Words of danger in a message, whatever else is wrong with the request. `maybe` is what a writing field also asks about.
 * It reads the message and the turns before it whole, at any length.
 */
export function helpFirst(a: Record<string, unknown>, saved?: SavedChat | null) {
  if (typeof a.text !== "string") return null;
  const text = a.text.trim();
  const read = (history: unknown) => {
    const { words } = talkOf(chosenTurns(history), (turn) => turn.content, (turn) => turn.role === "user");
    return findDanger(text, words);
  };
  // An earlier refusal may have left the help exchange only in the browser.
  // Read each history separately so neither can crowd out the other's turns.
  const danger = (saved && read(saved.turns)) ?? read(a.history);
  return danger && { risk: danger.risk, reply: helpReply(a, danger.words) };
}

/** A refused model choice must not cause a question with fixed help to be saved. */
export async function refusesChoice(u: string, a: Record<string, unknown>, deps: ChatDeps): Promise<boolean> {
  if (typeof a.model !== "string" || !a.model || a.model === DEFAULT_MODEL_ID) return false;
  return !(await listModels(u, deps)).some((m) => m.id === a.model);
}

export function liveProvider(db: Rpc, env: ChatDeps["env"]): ProviderDeps {
  return {
    env,
    fetch: (url, init) => fetch(url, init),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    resolveUserEndpoint: userEndpointResolver(db, env),
  };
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

type ExtraTurn = Pick<SavedChatTurn, "id" | "role" | "artifact" | "sources">;

/** P11: puts each answer's saved card and chips back on its turn. No extras: the text still opens. */
async function addExtras(
  u: string,
  id: string,
  turns: ExtraTurn[],
  deps: ChatDeps
): Promise<boolean> {
  if (!turns.some((turn) => turn.role === "assistant")) return true;
  const out = await deps.db("chat_extras", { u, op: "list", a: { id } });
  if (!Array.isArray(out.extras)) return false;
  const rows: unknown[] = out.extras;
  const byId = new Map<string, Record<string, unknown>>();
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    if (typeof r.id === "string") byId.set(r.id, r);
  }
  for (const turn of turns) {
    const extra = turn.role === "assistant" ? byId.get(turn.id) : undefined;
    if (!extra) continue;
    const artifact = parseArtifact(extra.artifact);
    if (artifact) turn.artifact = artifact;
    const sources = parseChips(extra.sources);
    if (sources.length) turn.sources = sources;
  }
  return true;
}

/** Only the stored assistant message can supply a replay's card and citations. */
export async function replayExtras(u: string, id: string, messageId: unknown, deps: ChatDeps) {
  const turn: ExtraTurn = { id: isChatId(messageId) ? messageId : "", role: "assistant" };
  const saved = !turn.id || await addExtras(u, id, [turn], deps).catch(() => false);
  return { replayed: true as const, saved, sources: turn.sources ?? [], artifact: turn.artifact ?? null };
}

/** One saved chat of this user, or null. */
export async function openChat(
  u: string,
  id: string,
  deps: ChatDeps,
  withExtras = true
): Promise<SavedChat | null> {
  const out = await deps.db("chat_thread", { u, op: "open", a: { id } });
  const chat = out.chat as Record<string, unknown> | null | undefined;
  if (!chat || typeof chat !== "object" || Array.isArray(chat)) return null;
  const archived = chat.archived_at;
  const turns: SavedChatTurn[] = parseSavedTurns(chat.messages);
  const complete = !withExtras || await addExtras(u, id, turns, deps).catch(() => false);
  return {
    id,
    ...(!complete && { extrasUnavailable: true as const }),
    ...(isPrivate(chat) && { private: true as const }),
    title: typeof chat.title === "string" ? chat.title : "",
    archivedAt: archived === null || archived === undefined ? null : Number(archived),
    turns,
  };
}

type Hit = Record<string, unknown> | null;
/**
 * SQL cuts a turn of a past chat at 1,500 signs, and a chat is named after the first 60 of its first message. When one of
 * the two is cut, both are read from the chat itself. An unreadable match (undefined) makes the search incomplete. A private chat (null) is simply omitted.
 */
async function wholeHit(u: string, hit: Hit, deps: ChatDeps): Promise<Hit | undefined> {
  const [content, name] = [String(hit?.content ?? ""), String(hit?.name ?? "")];
  if (!hit || hit.kind !== "chat") return hit;
  const saved = await openChat(u, String(hit.id), deps, false).catch(() => null);
  if (!saved) return undefined;
  if (saved.private) return null;
  if (content.length < 1500 && !name.endsWith("…")) return hit;
  const turns = saved.turns;
  const turn = turns.find((t) => t.content.startsWith(content));
  const named = turns.find((t) => t.role === "user");
  return turn ? { ...hit, content: turn.content, ...(named && namesMedicine(named.content) && { name: "Past chat" }) } : undefined;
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
  // Help comes before every refusal: length, id, model, an old chat that is gone, a budget or a failure.
  // An answer has read the message itself, so only what would be refused is read here.
  let saved: SavedChat | null = null;
  try {
    if (isChatId(a.chatId)) {
      const opened = await openChat(u, a.chatId, deps, false).catch(() => undefined);
      if (!opened) return helpFirst(a)?.reply ?? (opened === null ? GONE : UNAVAILABLE);
      saved = opened;
    }
    const out = await answerOp(u, a, deps, saved);
    if (!("code" in out)) return out;
    const help = helpFirst(a, saved);
    // A provider that fails is no refusal: the screen shows the way to help beside that message.
    return help && (help.risk === "clear" || out.code !== "provider") ? help.reply : out;
  } catch (e) {
    const help = helpFirst(a, saved);
    if (help?.risk === "clear") return help.reply;
    throw e;
  }
}

async function answerOp(
  u: string,
  a: Record<string, unknown>,
  deps: ChatDeps,
  savedChat: SavedChat | null = null
): Promise<ChatReply> {
  if (a.op === "models") return { models: await listModels(u, deps) };
  if (a.op === "threads" || a.op === "open" || a.op === "archive" || a.op === "unarchive")
    return historyOp(u, a, deps);
  if (a.op !== "ask") return { error: "Unknown request.", code: "bad_input" };

  const text = typeof a.text === "string" ? a.text.trim() : "";
  if (!text) return { error: "Write a message first.", code: "bad_input" };
  if (text.length > MAX_CHARS)
    return { error: "That message is too long. Try a shorter one.", code: "bad_input" };
  const intensity = isIntensity(a.intensity) ? a.intensity : "fast";
  const clockNow = personClock(deps.db, u, a.timeZone);
  // Without a browser zone this is a read only. Start it beside model selection so
  // the calendar can use the saved zone immediately. Every send still refreshes it.
  const savedZone = presentZone(a.timeZone) ? null : clockNow.zone();
  const models = await listModels(u, deps);
  // The browser sends DEFAULT_MODEL_ID until its list of models has come: no choice was made.
  const chosen = typeof a.model === "string" && a.model !== DEFAULT_MODEL_ID ? a.model : "";
  const pick = chosen ? models.find((m) => m.id === chosen) : models[0];
  if (!pick)
    return { error: "That model is not on your list. Pick another one.", code: "bad_model" };

  // A saved chat continues from what is stored, so the browser cannot rewrite its past.
  if (a.chatId != null && !savedChat) return GONE;
  const privateTalk = isPrivate(a) || !!savedChat?.private;
  let chatId = savedChat?.id ?? null;
  const prior = savedChat?.turns ?? a.history;
  const ids = savedChat?.turns.slice(-MAX_TURNS).map(({ id }) => (isChatId(id) ? id : null)) ?? [];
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
  const provider = withFreshClock(deps.provider ?? liveProvider(deps.db, deps.env), clockNow);

  const cards = a.cards === true && !privateTalk;
  const call = (input: Omit<ChatInput, "userId" | "model" | "intensity">) =>
    chatWithBudget(
      {
        userId: u,
        model: pick.id === DEFAULT_MODEL_ID ? undefined : pick.id,
        intensity,
        ...input,
        messages: withSaveRule(input.messages, cards ? keepTaskLabel(text) : null),
      },
      {
        ledger: deps.ledger ?? rpcLedger(deps.db),
        deps: provider,
      }
    );
  let out: Pick<Awaited<ReturnType<typeof call>>, "text" | "model" | "provider" | "byok" | "intensityApplied">;
  let found = EMPTY_CONTEXT;
  let memory: MemoryAnswer = { text: "", items: [], forget: [] };
  let modelFailed = false;
  let calendarLine: CalendarLine | undefined;
  /** What an answer without any words says instead. */
  let nothing = didNotCome(text);
  const tempo = { text: "", model: DEFAULT_MODEL_ID, provider: "tempo", byok: false, intensityApplied: true };
  // Always read the current message. If its context could not be checked,
  // keep the answer local even when the message alone would go to a model.
  const own = conversationRoute(text, talk.words).own ?? (checked === null ? markedAnswer("help", text) : undefined);
  /** The model says that this is about a medicine. Then it is as if no model had been asked. */
  let fallback = leaveMedicine(text);
  const ofMark = (e: unknown): "" => {
    if (e instanceof MarkError) {
      fallback = markedAnswer(e.code, text);
      return "";
    }
    throw e;
  };
  // Chat can still answer without personal rules. Keep this failure distinct from an empty list.
  let wordsNotice = "";
  const chatWords = () => ownWords(deps.db, u, guard).catch(() => {
    wordsNotice = wordsUnavailable(text);
    return null;
  });
  const helpIfUnavailable = () => {
    const danger = wordsNotice && findDanger(text, talk.words);
    return danger && markedAnswer("help", danger.words);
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
    const subject = stuckTask(task);
    const rules = words.own === undefined && stuckAsksAi(subject, stuck.text) ? await chatWords() : null;
    const help = helpIfUnavailable();
    const step = words.own !== undefined || help ? null : await stuckStep({ ...stuck, task: subject, dial: readDial(given.dial), now: clockNow }, async (asked) => askWithWords(rules, asked, async (messages) => {
      const facts = await stepFacts((name, op, args) => flowSql(deps.db, name, u, op, args), (await clockNow.zone()).zone, guard, deps.env);
      out = await call({ messages: [...facts, ...messages], json: true });
      return out.text;
    })).catch(ofMark);
    if (step === "") out = tempo;
    else if (step) modelFailed = fallbackStep(step.firstStep);
    memory.text = words.own ?? (help || (step ? stepReply(step) : fallback));
  } else {
    // Check the same medicine history as conversationRoute, before model filtering.
    const earlier = talk.words.slice(-MEDICINE_HISTORY).join("\n\n");
    if (namesMedicine(earlier)) deps.holdPreviews?.();
    // P09: sources that match the question. Keep the failure notice even if a guide matches.
    // The rows are checked as they are saved, before they are cut and cleaned, and once more as they will be sent.
    let incomplete = false;
    const search: Rpc = async (name, args) => {
      const raw = await deps.db(name, args);
      const { wordings } = await guard();
      const kept = (rows: unknown) => (Array.isArray(rows) ? withoutRetired(rows.filter(row => row && !isPrivate(row)), wordings) : []);
      const hits = await Promise.all((kept(raw.hits) as Hit[]).map((hit) => wholeHit(u, hit, deps)));
      incomplete ||= hits.includes(undefined);
      return { ...raw, hits: medicineFree(hits.filter(hit => hit != null)), failed: medicineFree(kept(raw.failed)) };
    };
    // The zone is read once for the day and the clock line. withFreshClock reads it again for every send.
    const zoned = savedZone ?? clockNow.zone();
    const [sources, { known, dial }, day, words] = await Promise.all([
      searchContext(u, text, chatId, { db: search }).catch(() => ({ ...EMPTY_CONTEXT, unavailable: true as const })),
      flowSql(deps.db, "flow_coach", u, "context", { text }).then(
        async (raw) => {
          const { memories, tasks, notes } = contextWithoutRetired(raw, await guard());
          return { known: parseCoachContext({ memories: medicineFree(memories), tasks: medicineFree(tasks), notes: medicineFree(notes) }), dial: readDial(raw.dial) };
        },
        () => ({ known: EMPTY_COACH_CONTEXT, dial: COACH_DIAL_DEFAULT })
      ),
      daySnapshot((name, op, a) => flowSql(deps.db, name, u, op, a), { browser: presentZone(a.timeZone), own: zoned }, guard, factsOn(deps.env)),
      // Self area: the person's own words and rules go into every answer that a model gives.
      chatWords(),
    ]);
    const help = helpIfUnavailable();
    if (help) fallback = help;
    // Tempo's own guides too: also their text can say the same as a fact that is gone.
    const { wordings } = await guard();
    found = { ...sources, items: withoutRetired(sources.items, wordings), failed: withoutRetired(sources.failed, wordings) };
    if (incomplete) found.unavailable = true;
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
      const safe = withoutMedicine(came, { asked: text, said: earlier });
      return { read, came, safe, out: reply, line };
    };
    let got: Awaited<ReturnType<typeof send>> | "";
    try {
      // Local help follows the same save and privacy rules as other replies.
      got = help ? "" : await send().catch(ofMark);
    } catch (e) {
      const refused = e instanceof NoticeRequired ? "first_words" as const : e instanceof BudgetError ? "budget" as const : null;
      if (!refused) return { error: plainError(e), code: "provider" };
      // Help instead of the refusal. It is kept like every answer, so the question does not stay alone.
      if (!concern(text, talk.words)) return { error: (e as Error).message, code: refused };
      fallback = markedAnswer("help", text);
      got = "";
    }
    // The person named no medicine, but the answer did. So the AI gets one more try, in one request.
    if (got && hasWords(got.came) && !got.safe) {
      const again = await send([onceMore(text)], got.out).catch(ofMark).catch(() => null);
      // Bare rows of a list, such as "personal medication", are taken out of the second one.
      if (again === "") got = "";
      else if (again && hasWords(again.came)) got = { ...again, safe: again.safe || withoutMedicine(withoutRows(again.came), { said: earlier, asked: text }) };
    }
    if (!got) [out, found, memory] = [tempo, EMPTY_CONTEXT, { items: [], forget: [], text: fallback }];
    else [out, memory] = [got.out, { ...got.read, text: got.safe }];
    if (got && !hasWords(got.came)) {
      modelFailed = true;
      memory = { text: "", items: [], forget: [] };
    } else {
      nothing = leaveMedicine(text);
      if (got && got.safe) calendarLine = got.line;
    }
  }
  const model = pick.id === DEFAULT_MODEL_ID ? DEFAULT_MODEL_ID : out.model;
  // P11: the OpenUI block leaves the text; an answer that was only a block keeps its title as text.
  const split = splitArtifact(memory.text);
  const spoken = hasWords(split.text) ? split.text : split.artifact?.fallback.split("\n")[0] || nothing;
  const answer = finishAnswer(spoken, found, factsOn(deps.env));
  let answerText = answer.text || nothing;
  if (out !== tempo && spoken !== nothing) {
    for (const notice of [found.unavailable && searchNotice(text), wordsNotice]) {
      if (notice && !answerText.includes(notice)) answerText += "\n\n" + notice;
    }
  }

  // Save both turns. A failed save keeps the answer on screen and says so (saved=false).
  let saved = false;
  let messageId: string | undefined;
  if (!privateTalk) try {
    const row = await deps.db("chat_thread", {
      u,
      op: "save",
      a: {
        id: chatId,
        title: chatTitleFrom(text),
        user: text,
        assistant: answerText,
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
        text: row.answer, meta: row.meta as AnswerMeta, chatId: row.id,
        ...await replayExtras(u, row.id, row.message_id, deps), ...(cards ? { proposals: [], forget: [] } : {}),
      };
    }
    if (isChatId(row.id)) {
      chatId = row.id;
      if (isChatId(row.message_id)) messageId = row.message_id;
      saved = true;
    }
  } catch {
    saved = false;
  }
  // saved covers the complete answer. A failed card or source write keeps it visible with a warning.
  if (saved && chatId && (split.artifact || answer.sources.length > 0)) {
    try {
      if (!messageId) throw Error("Missing answer id");
      const extras = await deps.db("chat_extras", {
        u,
        op: "set",
        a: {
          id: chatId,
          message_id: messageId,
          artifact: split.artifact,
          sources: answer.sources.length > 0 ? answer.sources : null,
        },
      });
      saved = extras.ok === true && extras.message_id === messageId;
    } catch {
      saved = false;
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
    ...(calendarLine && !emergencyAnswer(answerText) && !answerText.split("\n").some(phoneLine)
      && !onTextLimit(() => {
        const words = normalizeText(answerText).replace(/[\p{M}\p{Cf}]/gu, "").replace(/\s+/g, " ");
        return /\b(?:101|1201|911|112|999|988|ERAN|Samaritans|116 ?123|emergency|ER|hospital|ambulance|crisis|suicide|unsafe)\b/i.test(words)
          || /חירום|חדר מיון|למיון|בית חולים|אמבולנס|מד["״]?א|ער["״]?ן|התאבד/.test(words);
      }, true)
      && { calendarLine }),
    meta: { model, intensity, byok: out.byok },
    ...(modelFailed && { modelFailed: true as const }),
    intensityApplied: out.intensityApplied,
    chatId,
    saved,
    sources: answer.sources,
    artifact: split.artifact,
    ...(cards ? { proposals, forget: memory.forget } : {}),
  };
}

const STATUS: Record<string, number> = {
  bad_input: 400,
  bad_model: 400,
  first_words: 409,
  budget: 429,
  provider: 502,
  unavailable: 503,
};

/** POST /api/chat. Same guards as /api/ai-keys: Tempo session header, same site, JSON, signed in. */
export async function chatRoute(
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
    const raw = await readBodyLimited(request, 256 * 1024);
    if (!raw) return reply({}, 413);
    const a = JSON.parse(raw);
    if (!a || typeof a !== "object" || Array.isArray(a)) return reply({}, 400);
    const out = await chatOp(u, a, { db, env: process.env, ...deps });
    return reply(out, "code" in out ? (STATUS[out.code] ?? 400) : 200);
  } catch {
    return reply({}, 503);
  }
}
