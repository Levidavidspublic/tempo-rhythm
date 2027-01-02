import type { NextRequest } from "next/server";
import { isPrivate } from "../ai/coach-memory";
import { wholeSentences } from "../ai/cut";
import { talkOf, withoutMedicine } from "../ai/dose";
import { conversationRoute, emergencyAnswer } from "../ai/crisis";
import { LINES } from "../ai/dose-lines";
import { DEFAULT_MODEL_ID, isIntensity } from "../ai/models";
import { INTENSITY_SETTINGS, plainError, ProviderError, type ProviderDeps } from "../ai/provider";
import { chatTitleFrom, isChatId } from "../conversationHistory";
import { chatOp, chatRoute, helpFirst, helpReply, liveProvider, MAX_CHARS, openChat, parseHistory, refusesChoice, type ChatDeps } from "./ops/chat";
import { owner, reply, rpc, type Input, type Rpc } from "./ops/connect";
import { readTurn } from "./help-scan";

const MAX_BODY = 256 * 1024;
/** A larger message is refused, but still read for words of danger: whole with its history up to here... */
const MAX_KEEP = 2 * 1024 * 1024;
/** ...and piece by piece, without keeping it, up to here. Beyond that nobody reads it, and the refusal always carries the help line. */
const MAX_READ = { person: 8 * 1024 * 1024, nobody: 1024 * 1024 };

const reasons = ["timeout", "rate_limited", "auth", "bad_request", "bad_response", "no_provider", "unavailable"] as const;

// Adapt OpenAI-compatible SSE to the existing completion parser so usage, cutoffs,
// final safety checks and storage still run through the same provider pipeline.
async function completion(response: Response, asked: string, preview: (text: string) => void) {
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
        if (content.length > 2000 || /[\[\]{}<>`~]/.test(content) || !/[.!?…\n]/.test(delta)) continue;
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
      return completion(response, asked, preview);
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

export async function coachRoute(request: NextRequest, deps: ChatDeps & { deadlineMs?: number } = { db: rpc, env: process.env }, identity = owner) {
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
  const { raw, danger, unread } = await readTurn(request, u ? MAX_KEEP : MAX_BODY, u ? MAX_READ.person : MAX_READ.nobody);
  // A refusal and no answer: the line stands in its own field, so a screen does not take it for an alarm.
  if (unread) beside = { help: LINES.emergency[/^he\b/i.test(request.headers.get("accept-language") ?? "") ? 1 : 0] };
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
  // Use the same owner-scoped snapshot for refusals and for the answer.
  // Browser history is the fallback when the saved turns cannot be read.
  const chat = a.op === "ask" && u && isChatId(a.chatId) ? a.chatId : null;
  if (chat) deps = { ...deps, db: readOnce(deps.db) };
  const opened = chat && u ? await openChat(u, chat, deps, false).catch(() => undefined) : null;
  if (opened) a = { ...a, history: opened.turns };
  // Help comes before every refusal, and then nothing is saved.
  const found = a.op === "ask" ? helpFirst(a) : null;
  const help = found?.reply ?? (danger && helpReply(a, danger.words));
  const refuse = (status: number, place: string, code: string, error: string) =>
    help ? reply(help) : fail(status, place, code, error);
  if (!u) return refuse(403, "access", "session", "Sign in again to send your message.");
  if (!raw || Buffer.byteLength(raw) > MAX_BODY || Number(request.headers.get("content-length")) > MAX_BODY)
    return refuse(413, "input", "bad_input", "Send a shorter message.");
  if (!readable) return fail(400, "input", "bad_input", "Reload this page and send again.");
  if (a.op !== "ask") {
    try {
      const result = await chatOp(u, a, deps);
      return reply(result, "code" in result ? result.code === "unavailable" ? 503 : 400 : 200);
    } catch {
      return fail(503, "history", "unavailable", "Could not load chats. Try again later.");
    }
  }
  const text = typeof a.text === "string" ? a.text.trim() : "";
  if (!text || text.length > MAX_CHARS || (a.chatId != null && !isChatId(a.chatId)))
    return refuse(400, "input", "bad_input", "Write a message of up to 8,000 characters in an open chat.");
  if (help && !chat) deps = { ...deps, db: readOnce(deps.db) };
  // Never log a model string supplied in the body, even for an invalid selection.
  model = a.model && a.model !== DEFAULT_MODEL_ID && a.model !== deps.env.TEMPO_DEFAULT_MODEL
    ? "personal" : deps.env.TEMPO_DEFAULT_MODEL || "unset";
  const turn = isChatId(a.turn) ? a.turn : crypto.randomUUID();
  const emptyCards = a.cards === true ? { proposals: [], forget: [] } : {};
  // A failed save can still return a fixed answer from the same history.
  const unsavedReply = () => {
    if (help) return reply(help);
    const talk = talkOf(parseHistory(a.history), turn => turn.content, turn => turn.role === "user");
    const fixed = conversationRoute(text, talk.words).own;
    if (fixed === undefined) return null;
    log("question", "save");
    return reply({
      text: fixed, chatId: null, saved: false, sources: [], artifact: null, ...emptyCards,
      meta: { model: DEFAULT_MODEL_ID, intensity: isIntensity(a.intensity) ? a.intensity : "fast", byok: false },
    });
  };
  let chatId = chat;
  const privateTalk = isPrivate(a) || !!opened?.private;
  if (chat && !opened) {
    if (opened === undefined) return unsavedReply() ?? fail(503, "history", "unavailable", "Could not load chats. Try again later.");
    return unsavedReply() ?? fail(400, "history", "bad_input", "This chat is unavailable. Start a new chat.");
  }
  if (help && await refusesChoice(u, a, deps)) return reply(help);
  // Private retries run afresh. Only saved conversations have a replay record.
  let questionId: string | null = null;
  if (!privateTalk) {
    const saved = await deps.db("chat_thread", { u, op: "begin", a: {
      id: a.chatId, user: text, title: chatTitleFrom(text), turn,
    } }).catch(() => null);
    if (!saved || !isChatId(saved.id) || !isChatId(saved.question)) {
      const fixed = unsavedReply();
      if (fixed) return fixed;
    }
    if (!saved) return fail(503, "question", "save", "Could not save your question. Check your connection and try again.");
    if (!isChatId(saved.id) || !isChatId(saved.question))
      return fail(400, "question", "bad_input", "This chat is unavailable. Start a new chat.");
    if (typeof saved.answer === "string") return reply({
      text: saved.answer, chatId: saved.id, saved: true, sources: [], artifact: null, ...emptyCards,
      meta: saved.meta,
    });
    chatId = saved.id;
    questionId = saved.question;
  }

  const intensity = isIntensity(a.intensity) ? a.intensity : "fast";
  const deadline = AbortSignal.timeout(deps.deadlineMs ?? INTENSITY_SETTINGS[intensity].timeoutMs);
  const stop = AbortSignal.any([request.signal, deadline]);
  const user = u;
  async function answer(progress?: (text: string) => void) {
    // Reuse chatOp's context, safety and proposal pipeline. Only the storage boundary changes.
    const db: Rpc = async (name, args) => {
      if (name === "chat_thread" && args.op === "save") {
        if (privateTalk) throw Error("Private conversation");
        const data = args.a as Input;
        stop.throwIfAborted();
        progress?.(String(data.assistant));
        return deps.db("chat_thread", { u, op: "finish", a: { ...data, id: chatId, turn } });
      }
      // New chats have no prior history to open, but already have a searchable question.
      if (chatId && name === "source_context")
        return deps.db(name, { ...args, a: { ...(args.a as Input), conversation_id: chatId } });
      const result = await deps.db(name, args);
      if (questionId && name === "chat_thread" && args.op === "open" && result.chat) {
        const chat = result.chat as Input;
        if (Array.isArray(chat.messages)) return { chat: { ...chat,
          messages: chat.messages.filter(m => m.id !== questionId) } };
      }
      return result;
    };
    try {
      stop.throwIfAborted();
      // Partial sentences cannot be checked against a complete medicine reply.
      let preview = progress;
      const out = await chatOp(user, a, { ...deps, db,
        holdPreviews: () => { preview = undefined; },
        provider: interruptible(deps.provider ?? liveProvider(db, deps.env), stop, text, progress && (words => preview?.(words))) });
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
        if (!privateTalk && !out.saved && !emergencyAnswer(out.text)) log("answer", "save");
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
      if (chatId) emit({ chatId });
      const result = await answer(text => emit({ preview: text }));
      if (!request.signal.aborted) emit({ result: result.body });
      controller.close();
    },
  }), { headers: { "content-type": "application/x-ndjson", "cache-control": "private, no-store, no-transform",
    "x-accel-buffering": "no" } });
}
