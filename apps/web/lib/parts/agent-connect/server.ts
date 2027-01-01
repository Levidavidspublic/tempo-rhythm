import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { generateToken, isTokenShaped } from "@/convex/lib/mcp/token";
import { helpFor, readWords } from "../../server/help-door";
import type { Input, Rpc } from "../../server/ops/connect";
import { type Local, target } from "../ways/agentBridge";

const id = z.uuid();
const commands = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("list"), link: id }),
  z.strictObject({ op: z.literal("make"), link: id, name: z.string().trim().min(1).max(80),
    address: z.string().trim().min(1).max(300).optional(),
    rights: z.array(z.enum(["read", "change", "propose", "read_pages", "add_page"])).max(5) }),
  z.strictObject({ op: z.literal("withdraw"), link: id, key: id }),
  z.strictObject({ op: z.literal("notify"), link: id, key: id, event: id }),
]);
const json = (status: number, data: Input = {}) => Response.json(data, {
  status, headers: { "cache-control": "private, no-store" },
});
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const sign = (hash: string, direction: string, time: string, raw: string) =>
  createHmac("sha256", Buffer.from(hash, "hex")).update(direction + "." + time + "." + raw).digest();

async function notify(store: (op: string) => Promise<Input>, event: string, local?: Local) {
  const row = await store("claim");
  if (row.status) return json(Number(row.status));
  if (typeof row.address !== "string" || typeof row.digest !== "string") return json(503);
  const { url, ip, send } = await target(row.address, local);
  const raw = JSON.stringify({ event, type: "inbox" });
  for (let attempt = 0; attempt < 2; attempt++) {
    if ((await store("active")).address !== row.address) return json(410);
    const time = String(Date.now());
    const signature = sign(row.digest, "out", time, raw).toString("hex");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), local?.timeout ?? 4000);
    // Recheck the grant while the peer is still answering, including across workers.
    let checking = false;
    const watch = setInterval(async () => {
      if (checking) return;
      checking = true;
      try {
        if ((await store("active")).address !== row.address) controller.abort();
      } catch { controller.abort(); }
      checking = false;
    }, 250);
    let status: number;
    try {
      status = await new Promise<number>(resolve => {
        const req = send({
          host: ip, port: url.port || 443, servername: url.hostname.replace(/\.+$/, ""),
          path: url.pathname, method: "POST", agent: false, signal: controller.signal,
          headers: { host: url.host, "content-type": "application/json", "content-length": Buffer.byteLength(raw),
            "idempotency-key": event, "x-agent-time": time, "x-agent-signature": signature },
        }, res => { resolve(res.statusCode ?? 0); res.destroy(); });
        req.once("error", () => resolve(0));
        req.end(raw);
      });
    } finally {
      clearTimeout(timeout);
      clearInterval(watch);
    }
    if (status >= 200 && status < 300) {
      const result = await store("finish");
      return json(result.status ? 410 : 200);
    }
    if (status && status < 500) break;
  }
  return json(502);
}

type Answer = (req: Request, protocol: string, db: Rpc, identify: () => Promise<string | null>) => Promise<Response>;

export async function connectKey(req: Request, protocol: string, db: Rpc, identify: () => Promise<string | null>,
  answer: Answer, local?: Local) {
  try {
    const raw = await readWords(req, 32768);
    if (raw === null) return json(413);
    if (protocol === "owner") {
      if (req.headers.get("x-tempo-session") !== "1" || req.headers.has("authorization") ||
        req.headers.get("sec-fetch-site") === "cross-site") return json(403);
      const u = await identify();
      if (!u || req.headers.get("x-tempo-owner") !== u) return json(403);
      if (helpFor(raw)) return json(422);
      const a = commands.parse(JSON.parse(raw));
      const store = (op: string, args: Input = a) => db("agent_connect", { u, h: null, op, a: args });
      if (a.op === "notify") return await notify(store, a.event, local);
      if (a.op === "make" && a.address) await target(a.address, local);
      const token = a.op === "make" ? "ak_" + generateToken() : null;
      const result = await store(a.op, token ? { ...a, digest: digest(token) } : a);
      if (result.status) return json(Number(result.status));
      return json(200, token ? { id: result.id, token } : result);
    }
    const token = req.headers.get("authorization")?.match(/^Bearer (ak_\S+)$/i)?.[1];
    if (!token || !isTokenShaped(token.slice(3)) || req.headers.has("cookie") || req.headers.has("origin"))
      return json(401);
    const h = digest(token);
    let event: string | undefined;
    if (protocol === "message:send") {
      const time = req.headers.get("x-agent-time") ?? "";
      const sig = req.headers.get("x-agent-signature") ?? "";
      if (!/^\d{13}$/.test(time) || Math.abs(Date.now() - Number(time)) > 300000 ||
        !/^[a-f0-9]{64}$/.test(sig) || !timingSafeEqual(Buffer.from(sig, "hex"), sign(h, "in", time, raw)))
        return json(401);
      event = id.parse(JSON.parse(raw)?.message?.messageId);
    } else if (protocol !== "mcp") return json(404);
    // Reuse the normal protocol parser and tool schemas. Only the scoped RPC can run.
    const headers = new Headers(req.headers);
    headers.set("authorization", "Bearer " + token.slice(3));
    const scoped: Rpc = (_, { op, a }) => db("agent_connect", {
      u: null, h, op, a: event && op !== "auth" ? { ...(a as Input), event } : a,
    });
    const result = await answer(new Request(req.url, { method: "POST", headers, body: raw }),
      protocol, scoped, async () => null);
    if (result.ok && (await scoped("", { op: "auth", a: {} })).status) return json(401);
    return result;
  } catch (error) {
    return json(error instanceof SyntaxError || error instanceof z.ZodError ? 400 : 503);
  }
}
