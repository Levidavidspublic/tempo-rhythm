import type { NextRequest } from "next/server";
import { wholeSentences } from "../ai/cut";
import { talkOf, withoutMedicine } from "../ai/dose";
import { emergencyAnswer } from "../ai/crisis";
import { LINES } from "../ai/dose-lines";
import { DEFAULT_MODEL_ID, isIntensity } from "../ai/models";
import { INTENSITY_SETTINGS, plainError, ProviderError, type ProviderDeps } from "../ai/provider";
import { chatTitleFrom, isChatId } from "../conversationHistory";
import { chatOp, chatRoute, chatHelp, fixedAnswer, helpFirst, helpReply, liveProvider, MAX_CHARS, parseHistory, refusesChoice, type ChatDeps } from "./ops/chat";
import { owner, reply, rpc, type Input, type Rpc } from "./ops/connect";
import { holdWords, takesWords } from "./help-door";
import { readTurn } from "./help-scan";

const MAX_BODY = 256 * 1024;
/** A larger message is refused, but still read for words of danger: whole with its history up to here... */
const MAX_KEEP = 2 * 1024 * 1024;
/** ...and piece by piece, without keeping it, up to here. Beyond that nobody reads it, and the refusal always carries the help line. */
const MAX_READ = { person: 8 * 1024 * 1024, nobody: 1024 * 1024 };
/** A request that dies keeps its turn this much longer than an answer may take. */
const LEASE_MORE_MS = 30_000;

const reasons = ["timeout", "rate_limited", "auth", "bad_request", "bad_response", "no_provider", "unavailable"] as const;

// Adapt OpenAI-compatible SSE to the existing completion parser so usage, cutoffs,
// final safety checks and storage still run through the same provider pipeline.
async function completion(response: Response, asked: string, preview?: (text: string) => void) {
  if (!response.ok || !response.body || !response.headers.get("content-type")?.includes("text/event-stream"))
    return response;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let buffer = "";
  let content = "";
  const calls = new Map<number, { name: string; arguments: string }>();
  let reason: string | null = null;
  let usage: unknown;
  let shown = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 5 * 1024 * 1024) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") {
          if (!reason) return Response.json({});
          const tool_calls = [...calls].sort(([a], [b]) => a - b).map(([, fn]) => ({ function: fn }));
          return Response.json({ choices: [{ message: { content, tool_calls }, finish_reason: reason }], usage });
        }
        const event = JSON.parse(data);
        if (event.error) return Response.json({});
        if (event.usage) usage = event.usage;
        const choice = event.choices?.[0];
        if (choice?.finish_reason) reason = choice.finish_reason;
        // Parallel calls can interleave. Only text deltas belong in previews.
        for (const part of choice?.delta?.tool_calls ?? []) {
          const { index, function: fragment } = part;
          if (!Number.isSafeInteger(index) || index < 0) return Response.json({});
          const call = calls.get(index) ?? { name: "", arguments: "" };
          if (typeof fragment?.name === "string") call.name += fragment.name;
          if (typeof fragment?.arguments === "string") call.arguments += fragment.arguments;
          calls.set(index, call);
        }
        const delta = choice?.delta?.content;
        if (typeof delta !== "string" || !delta) continue;
        content += delta;
        // Only plain, complete sentences. Hold markup, citations, markers,
        // structured output and long answers for the full parser.
        if (!preview || content.length > 2000 || /[\[\]{}<>`~]/.test(content) || !/[.!?…\n]/.test(delta)) continue;
        const words = wholeSentences(content);
        if (words && words !== shown && withoutMedicine(content, { asked }) && withoutMedicine(words, { asked })) {
          shown = words;
          preview(words);
        }
      }
    }
  } catch {
    // Invalid or interrupted streams are never saved as partial answers.
  } finally {
    void reader.cancel().catch(() => {});
  }
  return Response.json({});
}

function interruptible(provider: ProviderDeps, stop: AbortSignal, asked: string, preview?: (text: string) => void): ProviderDeps {
  function cancel(send: ProviderDeps["fetch"]): ProviderDeps["fetch"] {
    return async (url, init) => {
      stop.throwIfAborted();
      const signal = init.signal ? AbortSignal.any([stop, init.signal]) : stop;
      if (!preview || !url.endsWith("/chat/completions") || typeof init.body !== "string")
        return send(url, { ...init, signal });
      const body = JSON.parse(init.body);
      if (body.response_format) return send(url, { ...init, signal });
      const response = await send(url, { ...init, signal,
        body: JSON.stringify({ ...body, stream: true, stream_options: { include_usage: true } }),
      });
      return completion(response, asked, process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS === "1" ? undefined : preview);
    };
  }
  return {
    ...provider,
    fetch: cancel(provider.fetch),
    async resolveUserEndpoint(u, model) {
      const endpoint = await provider.resolveUserEndpoint?.(u, model);
      return endpoint?.send ? { ...endpoint, send: cancel(endpoint.send) } : endpoint ?? null;
    },
  };
}

/** Asks for the old chat and the list of models once, so what was found readable cannot fail a moment later. */
function readOnce(db: Rpc): Rpc {
  const kept = new Map<string, Awaited<ReturnType<Rpc>>>();
  return async (name, args) => {
    if (!(name === "chat_thread" && args.op === "open") && !(name === "ai_key" && args.op === "list")) return db(name, args);
    const key = JSON.stringify([name, args]);
    const out = kept.get(key) ?? await db(name, args);
    kept.set(key, out);
    return out;
  };
}

async function answerCoach(request: NextRequest, deps: ChatDeps & { deadlineMs?: number } = { db: rpc, env: process.env }, identity = owner) {
  if (new URL(request.url).searchParams.get("area") === "self") return chatRoute(request, deps.db, identity, deps);
  const started = Date.now();
  let model = "unselected";
  const log = (place: string, code: string) =>
    console.warn(JSON.stringify({ place, code, model, elapsedMs: Date.now() - started }));
  let beside: { help?: string } = {};
  const fail = (status: number, place: string, code: string, error: string) => {
    log(place, code);
    return reply({ code, error, ...beside }, status);
  };
  if (request.headers.get("x-tempo-session") !== "1" || request.headers.get("sec-fetch-site") === "cross-site" ||
    !request.headers.get("content-type")?.startsWith("application/json"))
    return fail(403, "access", "request", "Reload this page before sending.");
  const u = await identity(request).catch(() => null);
  // Without a session the body is read only for words of danger.
  const { raw, danger, unread } = u
    ? await readTurn(request, MAX_KEEP, MAX_READ.person)
    : await readTurn(request, MAX_READ.nobody, MAX_READ.nobody, MAX_BODY);
  // A refusal and no answer: the line stands in its own field, so a screen does not take it for an alarm.
  if (unread) beside = { help: LINES.emergency[/^he\b/i.test(request.headers.get("accept-language") ?? "") ? 1 : 0] };
  // The door behind this function puts help before the refusals further down.
  holdWords(request, raw);
  let a: Input = {};
  let readable = false;
  try {
    const body = JSON.parse(raw ?? "");
    if (body && typeof body === "object" && !Array.isArray(body)) {
      a = body;
      readable = true;
    }
  } catch {
    // Refused below.
  }
  const answersOn = process.env.NEXT_PUBLIC_TEMPO_PART_ANSWERS === "1";
  // Help comes before every refusal, and then nothing is saved.
  const found = a.op === "ask" ? helpFirst(a) : null;
  const help = found?.reply ?? (!unread && danger && helpReply(a, danger.words, danger.line));
  const refuse = (status: number, place: string, code: string, error: string) => {
    if (!help) return fail(status, place, code, error);
    if (!found?.beside) return reply(help);
    // The full request has already supplied the line. Do not read it again at the door.
    holdWords(request, null);
    return reply({ code, error, help: help.text }, status);
  };
  if (found?.line) return reply(found.reply);
  if (!u) return refuse(403, "access", "session", "Sign in again to send your message.");
  if (!raw || Buffer.byteLength(raw) > MAX_BODY || Number(request.headers.get("content-length")) > MAX_BODY)
    return refuse(413, "input", "bad_input", "Send a shorter message.");
  if (!readable) return fail(400, "input", "bad_input", "Reload this page and send again.");
  if (a.op !== "ask") {
    try {
      if (answersOn && (a.op === "answerVote" || a.op === "answerSources")) {
        const result = await (await import("./ops/parts/answers")).answers(u, a, deps.db);
        return reply(result);
      }
      const result = await chatOp(u, a, deps);
      return reply(result, "code" in result ? result.code === "unavailable" ? 503 : 400 : 200);
    } catch {
      return fail(503, "history", "unavailable", "Could not load chats. Try again later.");
    }
  }
  const text = typeof a.text === "string" ? a.text.trim() : "";
  if (!text || text.length > MAX_CHARS || (a.chatId != null && !isChatId(a.chatId)))
    return refuse(400, "input", "bad_input", "Write a message of up to 8,000 characters in an open chat.");
  if (help) {
    deps = { ...deps, db: readOnce(deps.db) };
    if (await refusesChoice(u, a, deps)) return reply(help);
  }
  const talk = talkOf(parseHistory(a.history), turn => turn.content, turn => turn.role === "user");
  const own = fixedAnswer(text, talk.words, found);
  if (own !== undefined) {
    const emptyCards = a.cards === true ? { proposals: [], forget: [] } : {};
    try {
      const out = await chatOp(u, a, deps);
      if (!("code" in out)) return reply(out);
    } catch {
      // Fixed help still answers when storage is down.
    }
    return reply({
      text: own, chatId: null, saved: false, sources: [], artifact: null, ...emptyCards,
      meta: { model: DEFAULT_MODEL_ID, intensity: isIntensity(a.intensity) ? a.intensity : "fast", byok: false },
    });
  }
  // Never log a model string supplied in the body, even for an invalid selection.
  model = a.model && a.model !== DEFAULT_MODEL_ID && a.model !== deps.env.TEMPO_DEFAULT_MODEL
    ? "personal" : deps.env.TEMPO_DEFAULT_MODEL || "unset";
  const turn = isChatId(a.turn) ? a.turn : crypto.randomUUID();
  const accounts = process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS === "1";
  const intensity = isIntensity(a.intensity) ? a.intensity : "fast";
  const limitMs = deps.deadlineMs ?? INTENSITY_SETTINGS[intensity].timeoutMs;
  // One number for this request. It holds the turn, and gives it back when nothing was saved.
  const claim = crypto.randomUUID();
  const beginArgs = {
    id: a.chatId, user: text, title: chatTitleFrom(text), turn, claim, lease: limitMs + LEASE_MORE_MS,
    ...(accounts && { receipts: true }), ...(answersOn && { answers: true }),
  };
  /** Every way out that saved nothing opens the turn again, before the person hears of it. */
  async function giveBack() {
    for (let tries = 0; tries < 2; tries++) {
      try {
        await deps.db("chat_thread", { u, op: "release", a: { turn, claim } });
        return;
      } catch {
        // Once more. After that the turn opens by itself when its time is over.
      }
    }
    log("question", "release");
  }
  const begun = await deps.db("chat_thread", { u, op: "begin", a: beginArgs }).catch(() => null);
  const emptyCards = a.cards === true ? { proposals: [], forget: [] } : {};
  if (!begun || !isChatId(begun.id) || !isChatId(begun.question)) {
    // The question may be stored although its reply was lost.
    if (!begun) await giveBack();
    if (help) return reply(help);
    // Use browser context only for fixed help when storage is unavailable.
    const talk = talkOf(parseHistory(a.history), turn => turn.content, turn => turn.role === "user");
    const fixed = fixedAnswer(text, talk.words, found);
    if (fixed !== undefined) {
      log("question", "save");
      return reply({
        text: fixed, chatId: null, saved: false, sources: [], artifact: null, ...emptyCards,
        meta: { model: DEFAULT_MODEL_ID, intensity: isIntensity(a.intensity) ? a.intensity : "fast", byok: false },
      });
    }
  }
  if (!begun) return fail(503, "question", "save", "Could not save your question. Check your connection and try again.");
  if (!isChatId(begun.id) || !isChatId(begun.question))
    return fail(400, "question", "bad_input", "This chat is unavailable. Start a new chat.");
  let saved: Input = begun;
  // Another request answers this same turn. Wait for it, but not longer than an answer may take or the browser stays.
  if (typeof saved.answer !== "string" && saved.claimed === false) {
    const over = AbortSignal.any([request.signal, AbortSignal.timeout(limitMs)]);
    const place = { turn, claim };
    for (let pause = 250; typeof saved.answer !== "string" && saved.claimed === false; pause = Math.min(pause * 2, 1000)) {
      await new Promise<void>((resolve) => {
        const done = () => { clearTimeout(timer); over.removeEventListener("abort", done); resolve(); };
        const timer = setTimeout(done, pause);
        over.addEventListener("abort", done);
        if (over.aborted) done();
      });
      if (over.aborted) {
        // It holds nothing, unless the reply to its last try was lost.
        await giveBack();
        return request.signal.aborted
          ? fail(503, "question", "stopped", "Answer stopped. Try again when ready.")
          : fail(504, "question", "timeout", "This question is still being answered. Try again in a moment.");
      }
      // Asking writes nothing. Only a turn that is free or answered is begun again.
      const still = await deps.db("chat_thread", { u, op: "waiting", a: place }).catch(() => null);
      if (!still || still.waiting === true) continue;
      const next: Input | null = await deps.db("chat_thread", { u, op: "begin", a: { ...beginArgs, id: saved.id } }).catch(() => null);
      if (!next) continue;
      if (!isChatId(next.id) || !isChatId(next.question))
        return fail(400, "question", "bad_input", "This chat is unavailable. Start a new chat.");
      saved = next;
    }
  }
  if (typeof saved.answer === "string") return reply({
    text: saved.answer, chatId: saved.id, saved: true,
    sources: answersOn && Array.isArray(saved.sources) ? saved.sources : [],
    artifact: answersOn ? saved.artifact ?? null : null, ...emptyCards,
    ...(answersOn && typeof saved.answerId === "string" && { answerId: saved.answerId }),
    ...(answersOn && (saved.vote === 1 || saved.vote === -1) && { vote: saved.vote }),
    meta: saved.meta,
  });

  const deadline = AbortSignal.timeout(limitMs);
  const stop = AbortSignal.any([request.signal, deadline]);
  const user = u;
  const chatId = saved.id;
  const questionId = saved.question;
  async function answer(progress?: (text: string) => void) {
    let kept = false;
    try {
      const out = await attempt(progress);
      kept = "saved" in out.body && out.body.saved === true;
      return out;
    } finally {
      if (!kept) await giveBack();
    }
  }
  async function attempt(progress?: (text: string) => void) {
    // Reuse chatOp's context, safety and proposal pipeline. Only the storage boundary changes.
    const db: Rpc = async (name, args) => {
      const extras = answersOn && name === "part_answers";
      if ((name === "chat_thread" || extras) && args.op === "save") {
        const data = args.a as Input;
        stop.throwIfAborted();
        if (!accounts) progress?.(String(data.assistant));
        return deps.db("chat_thread", { u, op: "finish", a: {
          ...data, id: chatId, turn, ...(accounts && { receipts: true }),
          ...(answersOn && { answers: true }), ...(extras && { extras: true }),
        } });
      }
      // New chats have no prior history to open, but already have a searchable question.
      if (name === "source_context")
        return deps.db(name, { ...args, a: { ...(args.a as Input), conversation_id: chatId } });
      const result = await deps.db(name, args);
      if (name === "chat_thread" && args.op === "open" && result.chat) {
        const chat = result.chat as Input;
        if (Array.isArray(chat.messages)) return { chat: { ...chat,
          messages: chat.messages.filter(m => m.id !== questionId) } };
      }
      return result;
    };
    try {
      stop.throwIfAborted();
      const out = await chatOp(user, a, { ...deps, db,
        provider: interruptible(deps.provider ?? liveProvider(db, deps.env), stop, text, progress) });
      stop.throwIfAborted();
      if ("code" in out) {
        const code = out.code === "provider" ? reasons.find(r => plainError(new ProviderError(r)) === out.error) ?? "provider" : out.code;
        log(out.code === "provider" ? "provider" : "gate", code);
        let error = out.error;
        if (code === "no_provider") error = !deps.env.TEMPO_DEFAULT_MODEL
          ? "A coach setting is missing. Ask an admin to set the default model."
          : "The coach is switched off. Ask an admin to check the provider settings.";
        if (code === "bad_request") error = "The service could not use this model. Choose another model and try again.";
        const status = out.code === "budget" ? 429 : out.code === "first_words" ? 409 :
          out.code === "provider" ? 502 : out.code === "unavailable" ? 503 : 400;
        return { status, body: { ...out, error, chatId, ...(code === "no_provider" && { retryable: false }) } };
      }
      if ("text" in out) {
        if (!out.saved && !emergencyAnswer(out.text)) log("answer", "save");
        if (out.modelFailed) log("provider", "empty");
      }
      return { status: 200, body: out };
    } catch {
      if (help && found?.risk === "clear" && !request.signal.aborted) return { status: 200, body: help };
      if (deadline.aborted && !request.signal.aborted) {
        log("answer", "timeout");
        return { status: 504, body: { code: "timeout", chatId, error: "The coach took too long. Try a shorter question or choose Fast." } };
      }
      const stopped = request.signal.aborted;
      log("answer", stopped ? "stopped" : "unavailable");
      return { status: 503, body: { code: "unavailable", chatId,
        error: stopped ? "Answer stopped. Try again when ready." : "Could not finish the answer. Try again shortly." } };
    }
  }
  if (request.headers.get("accept") !== "application/x-ndjson") {
    const { body, status } = await answer();
    return reply(body, status);
  }
  const encoder = new TextEncoder();
  return new Response(new ReadableStream({
    async start(controller) {
      const emit = (data: unknown) => controller.enqueue(encoder.encode(JSON.stringify(data) + "\n"));
      emit({ chatId: saved.id });
      const result = await answer(text => emit({ preview: text }));
      if (!request.signal.aborted) emit({ result: result.body });
      controller.close();
    },
  }), { headers: { "content-type": "application/x-ndjson", "cache-control": "private, no-store, no-transform",
    "x-accel-buffering": "no" } });
}
export const coachRoute = takesWords(answerCoach, chatHelp);
