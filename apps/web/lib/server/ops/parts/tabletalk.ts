import type { NextRequest } from "next/server";
import { isAgent } from "../../../access/session";
import { BudgetError, chatWithBudget, rpcLedger } from "../../../ai/budget";
import { priceFor } from "../../../ai/prices";
import {
  builtinEndpoints,
  isFakeMode,
  type ProviderDeps,
  ProviderError,
} from "../../../ai/provider";
import { VERSION } from "../../../first-words";
import { betaAccess } from "../../../insforge/beta-admission";
import { readInsforgeEntryIdentity } from "../../../insforge/server-session";
import {
  command,
  type Directory,
  outside,
  type Port,
  run,
  type Snapshot,
  start,
  view,
} from "../../../parts/tabletalk/talk";
import { readBodyLimited } from "../../read-body";
import { type Rpc, reply, rpc } from "../connect";

export function talkStore(
  u: string,
  db: Rpc,
  action: string,
  proof?: { grantId: string; member: string },
  deps?: Omit<ProviderDeps, "resolveUserEndpoint">
) {
  const env = deps?.env ?? process.env;
  async function call(a: object) {
    const result = await db("table_talk", { u, a: { ...a, ...proof, action } });
    if (result.missing || result.error) throw Error();
    return result;
  }
  const port: Port = {
    model: isFakeMode(env) ? "fake" : env.TEMPO_DEFAULT_MODEL || "",
    read: async (id) => (await call({ id })) as Snapshot,
    save: async (talk, revision, proposal) => {
      const result = await call({ id: talk.id, talk, revision, proposal });
      return result.conflict ? null : (result as Snapshot);
    },
    async speak(input, ceiling, settle) {
      settle?.(0);
      if (
        !isFakeMode(env) &&
        (!input.model || input.model === "fake" || !priceFor(input.model).known)
      )
        throw new BudgetError();
      const ledger = rpcLedger(db);
      let sent = false;
      let cost = ceiling;
      const endpoint = builtinEndpoints(env)[0];
      const once = endpoint ? { provider: endpoint.provider, intensityApplied: true } : undefined;
      const out = await chatWithBudget(
        { ...input, once },
        {
          deps,
          ledger: {
            ...ledger,
            readReceipt: (person) => db("first_words", { u: person, op: "read", v: VERSION }),
            async reserve(person, usd, site) {
              input.signal?.throwIfAborted();
              // One claim covers one provider attempt, including on retry paths.
              if (sent) throw new ProviderError("unavailable");
              if (Math.ceil(usd * 1e6) > ceiling) throw new BudgetError();
              sent = true;
              const hold = await ledger.reserve!(person, usd, site);
              if (hold.ok) settle?.(Math.ceil(usd * 1e6));
              return hold;
            },
            async release(hold) {
              await ledger.release!(hold);
              settle?.(0);
            },
            async record(row, extra) {
              const result = await ledger.record(row, extra);
              cost = Math.ceil(row.costUsd * 1e6);
              settle?.(cost);
              return result;
            },
          },
        }
      );
      return {
        cost,
        text:
          out.provider === "fake" ? JSON.stringify({ kind: "speak", text: out.text }) : out.text,
      };
    },
  };
  return { port, list: async () => (await call({})) as Directory };
}

export async function tableTalk(
  request: NextRequest,
  db: Rpc = rpc,
  identity = readInsforgeEntryIdentity
) {
  const missing = () => new Response(null, { status: 404 });
  const h = request.headers;
  if (
    process.env.NEXT_PUBLIC_TEMPO_PART_TABLETALK !== "1" ||
    h.has("authorization") ||
    h.get("x-tempo-session") !== "1" ||
    h.get("sec-fetch-site") === "cross-site" ||
    h.get("content-type")?.split(";")[0] !== "application/json"
  )
    return missing();
  try {
    const who = await identity(request);
    if (!who || isAgent(who) || betaAccess(who) !== "approved") return missing();
    const c = command.parse(JSON.parse((await readBodyLimited(request, 16000)) ?? ""));
    const u = who.user.id;
    const { port, list } = talkStore(u, db, c.op);
    if (c.op === "list") return reply(await list());
    if (c.op === "open") {
      const t = start(c, await list());
      return reply(view((await port.save(t, 0)) ?? (await port.read(t.id))));
    }
    return reply(view(await run(port, u, c)));
  } catch {
    return missing();
  }
}

// The caller supplies the person, room and member from a verified grant.
export async function outsideWord(
  grant: { person: string; room: string; member: string; grantId: string },
  word: { id: string; revision: number; text: string },
  db: Rpc = rpc
) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_TABLETALK !== "1") return false;
  try {
    const c = outside.parse({ ...word, room: grant.room, member: grant.member });
    await run(
      talkStore(grant.person, db, "outside", { grantId: grant.grantId, member: grant.member }).port,
      grant.person,
      { ...c, op: "outside" }
    );
    return true;
  } catch {
    return false;
  }
}

// Called after the A2A transport and credential checks, before dashboard parsing.
export async function guestMessage(h: string, value: unknown, db: Rpc = rpc) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_TABLETALK !== "1") return null;
  const { z } = await import("zod");
  const parsed = z
    .object({
      message: z
        .object({
          role: z.literal("ROLE_USER"),
          messageId: z.string().min(1).max(128),
          contextId: z.uuid(),
          metadata: z.strictObject({ revision: z.int().positive() }),
          parts: z.tuple([z.strictObject({ text: z.string().trim().min(1).max(1200) })]),
        })
        .strict(),
    })
    .strict()
    .safeParse(value);
  if (!parsed.success) return null;
  const { contextId: id, metadata, parts } = parsed.data.message;
  const missing = () => new Response(null, { status: 404 });
  try {
    const grant = await db("table_talk_guest", { h, k: id });
    const checked = z
      .strictObject({ person: z.uuid(), member: z.uuid(), room: z.uuid(), grantId: z.uuid() })
      .parse(grant);
    if (!(await outsideWord(checked, { id, revision: metadata.revision, text: parts[0].text }, db)))
      return missing();
    return Response.json(
      {
        message: {
          messageId: crypto.randomUUID(),
          contextId: id,
          role: "ROLE_AGENT",
          parts: [{ text: "Received." }],
        },
      },
      {
        headers: {
          "cache-control": "private, no-store",
          "A2A-Version": "1.0",
          "content-type": "application/a2a+json",
        },
      }
    );
  } catch {
    return missing();
  }
}
