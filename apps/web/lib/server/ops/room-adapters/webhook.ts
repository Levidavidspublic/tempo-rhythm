// Webhook room agents (contract P13, TRD §6.2). Tempo POSTs the envelope to the agent's https URL with
// `X-Tempo-Signature: sha256=<HMAC-SHA256 of the raw body>` using a per-agent secret. Replies, in the
// response or later at POST /api/rooms/agent-reply, must carry the same header. A bad signature is refused.
// Shape borrowed from Amit's own Agent Messenger contract v0.1 (idea only, no code copied).

import { markOf } from "../../../ai/dose-lines";
import type { Reply, RoomAdapter } from "../rooms";
import type { RoomAgent } from "../rooms-db";

export const SIGNATURE_HEADER = "x-tempo-signature";
const REPLY_KINDS = ["final", "progress", "error", "needs_you"] as const;
const enc = new TextEncoder();

const hex = (buf: ArrayBuffer) =>
  [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

async function hmac(secret: string, raw: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(raw)));
}

export async function signBody(secret: string, raw: string): Promise<string> {
  return `sha256=${await hmac(secret, raw)}`;
}

/** Constant-time check of `sha256=<hex>` against the raw body. */
export async function verifySignature(
  secret: string,
  raw: string,
  header: string | null | undefined
): Promise<boolean> {
  if (!secret || typeof header !== "string" || !/^sha256=[0-9a-f]{64}$/.test(header)) return false;
  const want = await signBody(secret, raw);
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ header.charCodeAt(i);
  return diff === 0 && header.length === want.length;
}

/** A Reply from a raw JSON body, or null when it is not one. */
export function parseReply(raw: string): Reply | null {
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  if (!(REPLY_KINDS as readonly unknown[]).includes(r.kind) || typeof r.text !== "string")
    return null;
  const mark = markOf(raw);
  if (mark) return { kind: r.kind === "progress" ? "progress" : "final", text: mark };
  const out: Reply = { kind: r.kind as Reply["kind"], text: r.text.slice(0, 20000) };
  if (typeof r.messageId === "string") out.messageId = r.messageId;
  if (r.approval && typeof r.approval === "object") {
    const a = r.approval as Record<string, unknown>;
    if (typeof a.reason === "string" && typeof a.message === "string")
      out.approval = { reason: a.reason, message: a.message.slice(0, 2000) };
  }
  return out;
}

/** Verifies, then parses. Null means refused. */
export async function readSignedReply(
  secret: string,
  raw: string,
  header: string | null | undefined
): Promise<Reply | null> {
  if (!(await verifySignature(secret, raw, header))) return null;
  return parseReply(raw);
}

const PRIVATE_HOST =
  /^(localhost|.*\.local|.*\.internal|.*\.localhost|0\.0\.0\.0|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|169\.254\.\d+\.\d+|\[.*\])$/i;

/** Only public https URLs. (Names that resolve to private addresses: UNKNOWN, see the status file.) */
export function webhookUrlOk(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.username && !u.password && !PRIVATE_HOST.test(u.hostname);
  } catch {
    return false;
  }
}

export type WebhookTarget = { url: string; secret: string };

export function webhookAdapter(opts: {
  /** The agent's URL and secret. The secret is stored sealed, like BYOK keys; never in connection_ref. */
  resolve: (agent: RoomAgent) => Promise<WebhookTarget | null>;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
}): RoomAdapter {
  const doFetch = opts.fetch ?? ((url: string, init: RequestInit) => fetch(url, init));
  return {
    kind: "webhook",
    async send(env, { signal, agent }): Promise<Reply> {
      const target = await opts.resolve(agent);
      if (!target) return { kind: "error", text: `@${agent.handle} is not set up yet.` };
      if (!webhookUrlOk(target.url))
        return { kind: "error", text: `@${agent.handle} has a web address Tempo will not call.` };
      const raw = JSON.stringify(env);
      let res: Response;
      try {
        res = await doFetch(target.url, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            [SIGNATURE_HEADER]: await signBody(target.secret, raw),
          },
          body: raw,
          redirect: "error",
          signal,
        });
      } catch (e) {
        if (signal.aborted) throw e;
        return { kind: "error", text: `@${agent.handle} could not be reached.` };
      }
      if (res.status === 202)
        return { kind: "progress", text: `@${agent.handle} is working on it.` };
      if (!res.ok) return { kind: "error", text: `@${agent.handle} could not take the message.` };
      const body = (await res.text()).slice(0, 64 * 1024);
      const reply = await readSignedReply(target.secret, body, res.headers.get(SIGNATURE_HEADER));
      if (!reply)
        return {
          kind: "error",
          text: `@${agent.handle} sent a reply that failed the signature check. It was refused.`,
        };
      return reply;
    },
  };
}
