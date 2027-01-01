import { request as https } from "node:https";
import { Readable } from "node:stream";
import { z } from "zod";
import { MCP_CLIENT_LIMITS, openMcpSession } from "@/convex/lib/connections/mcpClient";
import { type FetchLike, readCappedText } from "@/convex/lib/connections/oauth";
import { checkAddress, checkBaseUrl } from "../../ai/byok";
import type { Input, Rpc } from "../../server/ops/connect";
import type { Resolver } from "../../sources/fetch-link";
import { concern, crisis } from "../../ai/crisis";
import { line } from "../../ai/dose";
import { fieldWords } from "./fields";
import { localAnswer } from "./permissions";

const id = z.uuid();
const command = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("connections") }),
  z.strictObject({ op: z.literal("connect"), protocol: z.enum(["mcp", "a2a"]),
    address: z.string().max(300), expires: z.iso.datetime() }),
  z.strictObject({ op: z.literal(["disconnect", "tools"]), id }),
  z.strictObject({ op: z.literal("call"), id, name: z.string().min(1).max(128),
    arguments: z.record(z.string(), z.unknown()) }),
  z.strictObject({ op: z.literal("ask"), id, requestId: id, acknowledged: z.literal(true).optional(),
    words: z.string().max(4000).refine(s => !!s.trim()) }),
]);
const invalid = { message: "Check the connection and try again." };
const ended = { message: "This connection has ended. Connect again to continue." };
const failed = { message: "No answer came back. Check the agent before trying again." };
const textPart = z.object({ text: z.string() });
const message = z.object({ message: z.object({
  role: z.literal("ROLE_AGENT"), messageId: z.string().min(1), parts: z.array(textPart).min(1),
}) });

// Only the local walk supplies a loopback transport. The application ships HTTPS only.
export type Local = { origin: string; timeout: number; request: typeof import("node:http").request };
export async function target(address: string, local?: Local, resolve?: Resolver) {
  const url = new URL(address);
  if (local && url.origin === local.origin &&
      url.protocol === "http:" && url.hostname === "127.0.0.1" && url.port &&
      !url.username && !url.password && !url.search && !url.hash) return { url, ip: url.hostname, send: local.request };
  checkBaseUrl(address);
  if (url.port || /[\s\\]/.test(address)) throw Error("address");
  const ip = await checkAddress(address, resolve);
  if (!ip) throw Error("address");
  return { url, ip, send: https };
}

// Connect to the checked address while keeping the original TLS name. Unlike
// model requests, MCP also needs the session id from the initialize response.
function transport({ ip, url, send }: Awaited<ReturnType<typeof target>>, signal: AbortSignal,
  active: () => Promise<boolean>): FetchLike {
  return async (_, init) => {
    const body = String(init?.body);
    const provided = new Headers(init?.headers);
    const headers = new Headers({ "content-type": "application/json", host: url.host,
      "content-length": String(Buffer.byteLength(body)) });
    for (const key of ["accept", "mcp-session-id", "mcp-protocol-version", "a2a-version", "idempotency-key"]) {
      const value = provided.get(key);
      if (value) headers.set(key, value);
    }
    if (!await active() || signal.aborted) throw Error("stopped");
    return new Promise<Response>((resolve, reject) => {
      const options = {
        host: ip, port: url.port || 443, servername: url.hostname.replace(/\.+$/, ""),
        method: "POST", path: url.pathname, headers: Object.fromEntries(headers),
        signal, agent: false,
      };
      const req = send(options, res => {
        const status = res.statusCode ?? 0;
        if (status < 200 || status >= 300 || Number(res.headers["content-length"]) > MCP_CLIENT_LIMITS.maxResponseBytes) {
          res.destroy();
          reject(Error("response"));
          return;
        }
        const out = new Headers({ "content-type": res.headers["content-type"] ?? "" });
        const session = res.headers["mcp-session-id"];
        if (typeof session === "string") out.set("mcp-session-id", session);
        const empty = status === 204 || status === 205;
        if (empty) res.destroy();
        resolve(new Response(empty ? null : Readable.toWeb(res) as unknown as ReadableStream<Uint8Array>, { status, headers: out }));
      });
      const stop = () => req.destroy(Error("deadline"));
      signal.addEventListener("abort", stop, { once: true });
      req.once("close", () => signal.removeEventListener("abort", stop));
      req.on("error", reject);
      req.end(body);
    });
  };
}

// A response stream can stay open even after its socket has been aborted.
async function bounded<T>(signal: AbortSignal, work: Promise<T>) {
  signal.throwIfAborted();
  let stop: () => void;
  const limit = new Promise<never>((_, reject) => {
    stop = () => reject(Error("deadline"));
    signal.addEventListener("abort", stop, { once: true });
  });
  try {
    return await Promise.race([work, limit]);
  } finally {
    signal.removeEventListener("abort", stop!);
  }
}

function content(parts: { text: string }[]) {
  const text = parts.map(part => part.text).join("\n");
  if (!text.trim()) throw Error("empty");
  return localAnswer(text) ?? text;
}

/** Tempo's own answer to what somebody wrote for an outside agent or tool. It comes before form, id and size. */
function ownAnswer(input: Input) {
  const { op, words, acknowledged } = input ?? {};
  if (op !== "ask" && op !== "call") return null;
  const texts = op === "call" ? fieldWords(input.arguments) : typeof words === "string" ? [words] : fieldWords(words);
  for (const text of texts) {
    const answer = localAnswer(text, op === "ask" && acknowledged === true);
    if (answer) return { message: answer };
  }
  return null;
}

/**
 * What is not sent can still hold words of danger, for example in the address, the name or a field nobody knows.
 * A warning that the person closed counts for the words of the question only.
 */
function dangerAnswer(input: Input) {
  const closed = input?.op === "ask" && input.acknowledged === true;
  const text = closed
    ? fieldWords(input).find(words => concern(words) === "clear") ?? fieldWords({ ...input, words: undefined }).find(words => crisis(words))
    : fieldWords(input).find(words => crisis(words));
  return text ? { message: line("emergency", text) } : null;
}

/** Every answer with a message is Tempo's own and not what was asked for. Help comes before all of them. */
export async function bridge(u: string, input: Input, db: Rpc, local?: Local): Promise<Input> {
  if (input?.op === "call") return dangerAnswer(input) ?? ownAnswer(input) ?? carry(u, input, db, local);
  const answer = ownAnswer(input) ?? await carry(u, input, db, local);
  return answer.message ? dangerAnswer(input) ?? answer : answer;
}

async function carry(u: string, input: Input, db: Rpc, local?: Local): Promise<Input> {
  const parsed = command.safeParse(input);
  if (!parsed.success) return invalid;
  const a = parsed.data;
  const store = (op: string, args: Input) => db("ways_remote", { u, op, a: args });
  try {
    if (a.op === "connect") await target(a.address, local);
    if (a.op === "connect" || a.op === "connections" || a.op === "disconnect") {
      const row = await store(a.op, a);
      return row.status ? invalid : row;
    }
    const lookup = () => store("lookup", { id: a.id });
    const row = await lookup();
    if (row.status || typeof row.address !== "string") return ended;
    if (row.protocol !== (a.op === "ask" ? "a2a" : "mcp")) return invalid;
    const address = row.address;
    const pinned = await target(address, local);
    const limit = local?.timeout ?? 6000;
    const signal = AbortSignal.timeout(limit);
    const send = transport(pinned, signal, async () => (await lookup()).address === address);
    if (a.op === "ask") {
      const claim = await store("ask", a);
      if (claim.status) return { message: "Check the previous request before sending again." };
      if (typeof claim.answer === "string") return { requestId: a.requestId, answer: claim.answer };
      if (claim.address !== address) return ended;
      const response = await bounded(signal, send(address, {
        headers: { "A2A-Version": "1.0", "idempotency-key": a.requestId, accept: "application/json" },
        body: JSON.stringify({ message: { role: "ROLE_USER", messageId: a.requestId, parts: [{ text: a.words }] } }),
      }));
      const raw = await bounded(signal, readCappedText(response, MCP_CLIENT_LIMITS.maxResponseBytes));
      const reply = message.parse(JSON.parse(raw ?? ""));
      const result = await store("finish", { id: a.id, requestId: a.requestId, answer: content(reply.message.parts) });
      return typeof result.answer === "string" ? { requestId: a.requestId, answer: result.answer } : ended;
    }
    // This connection is unauthenticated. No incoming headers or access tokens are forwarded.
    const client = openMcpSession(send, { url: address, accessToken: "", timeoutMs: limit });
    try {
      const tools = await bounded(signal, client.listTools());
      if (a.op === "tools") return { tools };
      if (a.op !== "call" || !tools.some(t => t.name === a.name)) return invalid;
      const reply = await bounded(signal, client.callTool(a.name, a.arguments));
      if (reply.isError) return failed;
      const parts = z.array(textPart.extend({ type: z.literal("text") })).parse(reply.result.content);
      return { answer: content(parts) };
    } finally {
      client.close();
    }
  } catch {
    return a.op === "connect" ? { message: "Use a public HTTPS address and a future end date." } : failed;
  }
}
