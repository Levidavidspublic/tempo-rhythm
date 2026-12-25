// Server only: takes an account away for good, and says so only after the database was asked whether it is gone.
// Who may do it is decided before, in SQL: insforge/migrations/20261227150000_access-delete.sql.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { clearAuthCookies, getAccessTokenCookieName } from "@insforge/sdk/ssr";
import { validId } from "../insforge/flow/contract";
import { type Rpc, reply } from "../server/ops/connect";
import { insforge } from "./agent";
import { accessRpc, keyed, serverWork } from "./db";
import { GONE_HEADER } from "./client";

const TICKET_MS = 86_400_000;
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** `busy`: someone holds the row right now, as a deletion does until it is through. Throws without a clear answer. */
async function lookFor(id: string, db: Rpc): Promise<"deleted" | "here" | "busy"> {
  const { here, busy } = await serverWork(db, "person_here", { id });
  if (typeof here !== "boolean") throw Error("Unavailable");
  return here ? (busy === true ? "busy" : "here") : "deleted";
}

/**
 * InsForge deletes the row of auth.users, and the database takes everything that hangs on it along.
 * Whatever InsForge says, or does not say, only a look decides: the row gone is `deleted`. A row that is still there
 * proves nothing once InsForge was asked, because the deletion can be on its way. That is `unsure`.
 */
export async function removeUser(id: string, db: Rpc = accessRpc, wait = sleep): Promise<"deleted" | "unsure"> {
  await insforge("/api/auth/users", process.env.INSFORGE_API_KEY, { userIds: [id] }, "DELETE").catch(() => null);
  for (const ms of [0, 500, 1500]) {
    if (ms) await wait(ms);
    if ((await lookFor(id, db).catch(() => null)) === "deleted") {
      await dropSession(id);
      return "deleted";
    }
  }
  return "unsure";
}

/** Takes the sign-in cookies out of this browser when they are that person's. Without the account they open nothing. */
async function dropSession(id: string) {
  try {
    const { cookies } = await import("next/headers");
    const store = await cookies();
    const token = store.get(getAccessTokenCookieName())?.value;
    if (JSON.parse(Buffer.from(token?.split(".")[1] ?? "", "base64url").toString()).sub !== id) return;
    clearAuthCookies(store, { options: { accessToken: { secure: true }, refreshToken: { secure: true } } });
  } catch {
    // An admin's own cookies stay, and so do cookies that cannot be read.
  }
}

const ticketKey = () => Buffer.from(keyed("gone-ticket", "v2"), "hex");

/**
 * Lets a browser ask for a day whether this one account is gone, also when its session went with it. It is sealed: the
 * browser keeps it for a while, and it must not say whose it is.
 */
export function goneTicket(id: string, now = Date.now()) {
  const iv = randomBytes(12);
  const seal = createCipheriv("aes-256-gcm", ticketKey(), iv);
  const words = Buffer.concat([seal.update(`${id}.${now + TICKET_MS}`), seal.final()]);
  return Buffer.concat([iv, seal.getAuthTag(), words]).toString("base64url");
}

/** The account in it, or null when it was not made here or ran out. */
function readTicket(ticket: string | null, now = Date.now()): string | null {
  const bytes = Buffer.from(ticket ?? "", "base64url");
  // Only one spelling of a ticket counts.
  if (bytes.length < 29 || bytes.toString("base64url") !== ticket) return null;
  try {
    const open = createDecipheriv("aes-256-gcm", ticketKey(), bytes.subarray(0, 12), { authTagLength: 16 });
    open.setAuthTag(bytes.subarray(12, 28));
    const [id, until] = Buffer.concat([open.update(bytes.subarray(28)), open.final()]).toString().split(".");
    return validId(id) && Number(until) >= now ? id : null;
  } catch {
    return null;
  }
}

/** It only looks. It tells whoever holds a ticket about the account in it, and nobody about any other. */
export async function goneRoute(request: Request, db: Rpc = accessRpc) {
  if (request.headers.get("x-tempo-session") !== "1" || request.headers.get("sec-fetch-site") === "cross-site")
    return reply({ error: "forbidden" }, 403);
  try {
    const id = readTicket(request.headers.get(GONE_HEADER));
    if (!id) return reply({ error: "forbidden" }, 403);
    const state = await lookFor(id, db);
    if (state === "deleted") await dropSession(id);
    return reply({ state });
  } catch {
    return reply({ error: "unavailable" }, 503);
  }
}
