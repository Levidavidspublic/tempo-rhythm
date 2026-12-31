import type { NextRequest } from "next/server";
import { wholeSentences } from "../ai/cut";
import { talkOf, withoutMedicine } from "../ai/dose";
import { conversationRoute } from "../ai/crisis";
import { DEFAULT_MODEL_ID, isIntensity } from "../ai/models";
import { INTENSITY_SETTINGS, plainError, ProviderError, type ProviderDeps } from "../ai/provider";
import { chatTitleFrom, isChatId } from "../conversationHistory";
import { chatOp, chatRoute, helpFirst, liveProvider, MAX_CHARS, parseHistory, refusesChoice, type ChatDeps } from "./ops/chat";
import { owner, reply, rpc, type Input, type Rpc } from "./ops/connect";
import { readBodyLimited } from "./read-body";

const MAX_BODY = 256 * 1024;
/** A larger message is refused, but still read for words of danger up to here. */
const MAX_READ = 2 * 1024 * 1024;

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

export async function coachRoute(request: NextRequest, deps: ChatDeps & { deadlineMs?: number } = { db: rpc, env: process.env }, identity = owner) {
  if (new URL(request.url).searchParams.get("area") === "self") return chatRoute(request, deps.db, identity, deps);
  const started = Date.now();
  let model = "unselected";
  const log = (place: string, code: string) =>
    console.warn(JSON.stringify({ place, code, model, elapsedMs: Date.now() - started }));
  const fail = (status: number, place: string, code: string, error: string) => {
    log(place, code);
    return reply({ code, error }, status);
  };
  if (request.headers.get("x-tempo-session") !== "1" || request.headers.get("sec-fetch-site") === "cross-site" ||
    !request.headers.get("content-type")?.startsWith("application/json"))
    return fail(403, "access", "request", "Reload this page before sending.");
  const u = await identity(request).catch(() => null);
  // Without a session only a body of the usual size is read, and only for words of danger.
  const raw = await readBodyLimited(request, u ? MAX_READ : MAX_BODY).catch(() => null);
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
  const help = a.op === "ask" ? helpFirst(a) : null;
  const refuse = (status: number, place: string, code: string, error: string) =>
    help ? reply(help) : fail(status, place, code, error);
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
  if (help && await refusesChoice(u, a, deps)) return reply(help);
  const talk = talkOf(parseHistory(a.history), turn => turn.content, turn => turn.role === "user");
  const own = conversationRoute(text, talk.words).own;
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
  const beginArgs = {
    id: a.chatId, user: text, title: chatTitleFrom(text), turn,
    ...(accounts && { receipts: true }), ...(answersOn && { answers: true }),
  };
  let saved = await deps.db("chat_thread", { u, op: "begin", a: beginArgs }).catch(() => null);
  const emptyCards = a.cards === true ? { proposals: [], forget: [] } : {};
  if (!saved || !isChatId(saved.id) || !isChatId(saved.question)) {
    // Use browser context only for fixed help when storage is unavailable.
    const talk = talkOf(parseHistory(a.history), turn => turn.content, turn => turn.role === "user");
    const fixed = conversationRoute(text, talk.words).own;
    if (fixed !== undefined) {
      log("question", "save");
      return reply({
        text: fixed, chatId: null, saved: false, sources: [], artifact: null, ...emptyCards,
        meta: { model: DEFAULT_MODEL_ID, intensity: isIntensity(a.intensity) ? a.intensity : "fast", byok: false },
      });
    }
  }
  if (!saved) return fail(503, "question", "save", "Could not save your question. Check your connection and try again.");
  if (!isChatId(saved.id) || !isChatId(saved.question))
    return fail(400, "question", "bad_input", "This chat is unavailable. Start a new chat.");
  for (let waited = 0; typeof saved.answer !== "string" && saved.claimed === false && waited < 13200; waited++) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    saved = await deps.db("chat_thread", { u, op: "begin", a: { ...beginArgs, id: saved.id } }).catch(() => saved);
    if (!saved || !isChatId(saved.id) || !isChatId(saved.question))
      return fail(503, "question", "save", "Could not save your question. Check your connection and try again.");
  }
  if (typeof saved.answer !== "string" && saved.claimed === false)
    return fail(503, "question", "save", "Could not save your question. Check your connection and try again.");
  if (typeof saved.answer === "string") return reply({
    text: saved.answer, chatId: saved.id, saved: true,
    sources: answersOn && Array.isArray(saved.sources) ? saved.sources : [],
    artifact: answersOn ? saved.artifact ?? null : null, ...emptyCards,
    ...(answersOn && typeof saved.answerId === "string" && { answerId: saved.answerId }),
    ...(answersOn && (saved.vote === 1 || saved.vote === -1) && { vote: saved.vote }),
    meta: saved.meta,
  });

  const intensity = isIntensity(a.intensity) ? a.intensity : "fast";
  const deadline = AbortSignal.timeout(deps.deadlineMs ?? INTENSITY_SETTINGS[intensity].timeoutMs);
  const stop = AbortSignal.any([request.signal, deadline]);
  const user = u;
  const chatId = saved.id;
  const questionId = saved.question;
  async function answer(progress?: (text: string) => void) {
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
        if (!out.saved) log("answer", "save");
        if (out.modelFailed) log("provider", "empty");
      }
      return { status: 200, body: out };
    } catch {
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
