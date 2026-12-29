// Server only: who is at the door. The proxy reads every request through here.
import { getAccessTokenCookieName } from "@insforge/sdk/ssr";
import type { NextRequest } from "next/server";
import type { BetaIdentity } from "../insforge/beta-admission";
import { readInsforgeEntryIdentity } from "../insforge/server-session";
import type { PushTarget } from "../reach/types";
import type { Rpc } from "../server/ops/connect";
import { accessRpc, SERVER, serverWork } from "./db";
import { AGENT_COOKIE, sessionHash } from "./visit";

export { AGENT_COOKIE, sessionHash };

/**
 * SQL marks an agent account when it is made, and refuses to change the mark. So other people's requests need no
 * extra question to the database.
 */
export const isAgent = (identity: BetaIdentity) =>
  typeof identity?.gate?.legacy_convex_id === "string" && identity.gate.legacy_convex_id.startsWith("agent:");

/** "Chrome on Linux". Short words for the admin, never the whole header. */
export function deviceName(agent: string | null): string {
  if (!agent) return "Unknown device";
  const app = (
    [
      [/Cursor\//, "Cursor"],
      [/Edg(?:e|A|iOS)?\//, "Edge"],
      [/OPR\//, "Opera"],
      [/Firefox\/|FxiOS\//, "Firefox"],
      [/Chrome\/|CriOS\//, "Chrome"],
      [/Safari\//, "Safari"],
    ] as const
  ).find(([pattern]) => pattern.test(agent))?.[1];
  const system = (
    [
      [/iPhone/, "iPhone"],
      [/iPad/, "iPad"],
      [/Android/, "Android"],
      [/Windows/, "Windows"],
      [/Mac OS X|Macintosh/, "Mac"],
      [/CrOS/, "ChromeOS"],
      [/Linux/, "Linux"],
    ] as const
  ).find(([pattern]) => pattern.test(agent))?.[1];
  const name = app ?? /^[A-Za-z][\w.-]{0,30}/.exec(agent)?.[0] ?? "Unknown program";
  return system ? `${name} on ${system}` : name;
}

/**
 * The token's own id, and when it ends. SQL lets no token without an id read an agent account's data.
 * InsForge has just accepted the token, so its words can be read here. The token itself goes nowhere.
 */
function tokenClaims(token: string | undefined) {
  try {
    const { exp, jti } = JSON.parse(Buffer.from(token?.split(".")[1] ?? "", "base64url").toString());
    return { exp, jti };
  } catch {
    return null;
  }
}

type Visit = { id: string; targets: PushTarget[] };
/**
 * Tells the admins' browsers about a visit. The line itself is already saved. It waits 3 seconds at most and never
 * throws: a slow message service must not hold the door.
 */
export async function tellAdmins(visit: Visit, db: Rpc = accessRpc, push?: typeof import("../reach/push").pushTo) {
  if (!visit.targets.length) return;
  const work = (async () => {
    const send = push ?? (await import("../reach/push")).pushTo;
    const gone: string[] = [];
    await Promise.all(
      visit.targets.map(async (target) => {
        if ((await send(target, { id: visit.id, kind: "job" })) === "gone") gone.push(target.id);
      })
    );
    if (gone.length) await db("flow_reach", { u: SERVER, op: "gone", a: { ids: gone } });
  })().catch(() => {});
  await Promise.race([work, new Promise((done) => setTimeout(done, 3000))]);
}

// Only an explicit database refusal ends an agent visit. A failed RPC still
// denies this request, without telling the browser that the owner revoked it.
const refused = new WeakSet<NextRequest>();
export const visitRefused = (request: NextRequest) => refused.has(request);

/**
 * The session, and for an agent account also: did it come through the password, and is it still open? If not, or if
 * the database cannot say, nobody is signed in.
 */
export async function readBetaIdentity(
  request: NextRequest,
  read: (request: NextRequest) => Promise<BetaIdentity> = readInsforgeEntryIdentity,
  db: Rpc = accessRpc,
  tell: typeof tellAdmins = tellAdmins
): Promise<BetaIdentity> {
  const identity = await read(request);
  if (!identity || !isAgent(identity)) return identity;
  const cookie = request.cookies.get(AGENT_COOKIE)?.value;
  if (!cookie) return null;
  try {
    const out = await serverWork(db, "agent_seen", {
      id: identity.user.id,
      session: sessionHash(cookie),
      device: deviceName(request.headers.get("user-agent")),
      // Row security lets this token read the account's data from now on, until the session ends.
      token: tokenClaims(request.cookies.get(getAccessTokenCookieName())?.value),
    });
    if (out.ok === false) refused.add(request);
    if (out.ok !== true) return null;
    if (out.visit) await tell(out.visit as Visit, db);
    return identity;
  } catch {
    return null;
  }
}

/** True only when the database says so, now. */
export async function isAccessAdmin(identity: BetaIdentity, db: Rpc = accessRpc): Promise<boolean> {
  if (!identity || isAgent(identity)) return false;
  try {
    return (await db("flow_access", { u: identity.user.id, op: "me", a: {} })).admin === true;
  } catch {
    return false;
  }
}
