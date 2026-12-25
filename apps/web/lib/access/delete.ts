// Server only: takes an account away for good, and says so only after the database was asked whether it is gone.
// Who may do it is decided before, in SQL: insforge/migrations/20261227150000_access-delete.sql.
import { timingSafeEqual } from "node:crypto";
import { clearAuthCookies, getAccessTokenCookieName } from "@insforge/sdk/ssr";
import { validId } from "../insforge/flow/contract";
import { type Rpc, reply } from "../server/ops/connect";
import { insforge } from "./agent";
import { accessRpc, keyed, serverWork } from "./db";
import { GONE_HEADER, type Gone } from "./client";

const TICKET_MS = 3_600_000;
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** Throws when the database gives no clear yes or no. */
async function isHere(id: string, db: Rpc): Promise<boolean> {
  const { here } = await serverWork(db, "person_here", { id });
  if (typeof here !== "boolean") throw Error("Unavailable");
  return here;
}

/**
 * InsForge deletes the row of auth.users, and the database takes everything that hangs on it along.
 * `deleted`: read back, it is gone. `here`: InsForge answered, and the account is still there. `unsure`: anything else.
 * What InsForge says is never enough by itself.
 */
export async function removeUser(id: string, db: Rpc = accessRpc, wait = sleep): Promise<Gone> {
  const answer = await insforge("/api/auth/users", process.env.INSFORGE_API_KEY, { userIds: [id] }, "DELETE").catch(
    () => null
  );
  let here: boolean | null = null;
  // Without an answer it may still be busy, so look again a little later.
  for (const ms of answer ? [0] : [0, 500, 1500]) {
    if (ms) await wait(ms);
    here = await isHere(id, db).catch(() => null);
    if (here === false) {
      await dropSession(id);
      return "deleted";
    }
  }
  return here && answer ? "here" : "unsure";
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

const sign = (id: string, until: number) => keyed("gone-ticket", `${id}.${until}`);

/** Lets a browser ask for an hour whether this one account is gone, also when its session went with it. */
export function goneTicket(id: string, now = Date.now()) {
  const until = now + TICKET_MS;
  return `${id}.${until}.${sign(id, until)}`;
}

function readTicket(ticket: string | null, now = Date.now()): string | null {
  const [id, until, mark, more] = ticket?.split(".") ?? [];
  if (more !== undefined || !validId(id ?? "") || !/^\d{13}$/.test(until ?? "") || Number(until) < now) return null;
  const right = Buffer.from(sign(id, Number(until)));
  const given = Buffer.from(mark ?? "");
  return given.length === right.length && timingSafeEqual(given, right) ? id : null;
}

/** It only looks. It tells whoever holds a ticket about the account in it, and nobody about any other. */
export async function goneRoute(request: Request, db: Rpc = accessRpc) {
  if (request.headers.get("x-tempo-session") !== "1" || request.headers.get("sec-fetch-site") === "cross-site")
    return reply({ error: "forbidden" }, 403);
  try {
    const id = readTicket(request.headers.get(GONE_HEADER));
    if (!id) return reply({ error: "forbidden" }, 403);
    if (await isHere(id, db)) return reply({ state: "here" });
    await dropSession(id);
    return reply({ state: "deleted" });
  } catch {
    return reply({ error: "unavailable" }, 503);
  }
}
