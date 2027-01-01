import { checkAddress, checkBaseUrl, open, type Send, sendTo, serverKey } from "../../ai/byok";
import { signBody, SIGNATURE_HEADER } from "../../server/ops/room-adapters/webhook";
import type { Wake } from "./rules";

export const notice = JSON.stringify({ text: "There is work. Look in your Tempo inbox." });
type Call = { owner: string; link: string; sealed: string; wake: Wake; job: string; attempt: number };
export function destination(wake: Wake, address: string) {
  const url = checkBaseUrl(address);
  const target = new URL(url);
  if (target.port || address.trim() !== url || /[\s\\]/.test(url)) throw Error("address");
  if (wake === "claude") {
    if (!/^https:\/\/api\.anthropic\.com\/v1\/claude_code\/routines\/trig_[a-zA-Z0-9_-]+\/fire$/.test(url))
      throw Error("address");
  } else if (wake !== "webhook" || /(^|\.)anthropic\.com\.?$/i.test(target.hostname)) throw Error("address");
  return url;
}
export const binding = (link: string, wake: Wake) => "ways/" + link + "/" + wake;
async function pinned(url: string) {
  const address = await checkAddress(url);
  if (!address) throw Error("address");
  return sendTo(address);
}

export async function deliver(call: Call, env: NodeJS.ProcessEnv, transport: (url: string) => Promise<Send> = pinned) {
  if (call.wake === "none" || (call.wake === "claude" && env.TEMPO_WAYS_CLAUDE !== "1")) return false;
  const raw = await open(await serverKey(env), call.owner, binding(call.link, call.wake), call.sealed);
  const { address, secret } = JSON.parse(raw);
  const url = destination(call.wake, address);
  const send = await transport(url);
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (call.wake === "claude") {
    headers.authorization = "Bearer " + secret;
    headers["anthropic-beta"] = "experimental-cc-routine-2026-04-01";
    headers["anthropic-version"] = "2023-06-01";
  } else {
    headers[SIGNATURE_HEADER] = await signBody(secret, notice);
    headers["idempotency-key"] = call.job;
  }
  const response = await send(url, {
    method: "POST", headers, body: notice, redirect: "error", signal: AbortSignal.timeout(8000),
  });
  await response.body?.cancel().catch(() => {});
  return response.ok;
}
