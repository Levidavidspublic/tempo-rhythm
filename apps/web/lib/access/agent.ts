// Server only: makes the agent account, and signs it in with its password.
//
// The password is Tempo's own: a scrypt hash in agent_accounts. InsForge never sees it. InsForge gets a second secret,
// worked out from the server's key and the email, so nobody can sign in at InsForge directly and pass by the limit,
// the alert and the switch. When INSFORGE_API_KEY changes, that secret changes too: then make a new agent account.
import { randomBytes } from "node:crypto";
import { type CookieStore, createAuthActions } from "@insforge/sdk/ssr";
import { normalizeSignInEmail } from "../email-link-sign-in";
import { fail } from "../insforge/flow/contract";
import type { Rpc } from "../server/ops/connect";
import { allowed } from "./attempts";
import { accessRpc, keyed, serverWork } from "./db";
import { PASSWORD_MAX, samePassword } from "./password";
import { AGENT_COOKIE, sessionHash, tellAdmins } from "./session";

const secretFor = (email: string) => keyed("agent-session", email, "base64url");
const secure = { accessToken: { secure: true }, refreshToken: { secure: true } };

/** One call to InsForge's own sign-in service. It throws when there is no answer. */
export async function insforge(
  path: string,
  key: string | undefined,
  body?: Record<string, unknown>,
  method: "POST" | "DELETE" = "POST"
) {
  const base = process.env.NEXT_PUBLIC_INSFORGE_URL?.trim();
  if (!base || !key || new URL(base).protocol !== "https:") return fail("unavailable");
  const response = await fetch(new URL(method === "POST" ? `${path}?client_type=mobile` : path, base), {
    method,
    headers: { "content-type": "application/json", authorization: `Bearer ${key.trim()}` },
    body: JSON.stringify(body ?? {}),
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  }).catch(() => fail("unavailable"));
  return { ok: response.ok, status: response.status, data: await response.json().catch(() => null) };
}

/**
 * A new InsForge account with a verified email, and its id. `conflict` when someone already has this email.
 * If an earlier try stopped halfway, the account is found again: only the server knows its secret.
 */
export async function makeAgentUser(email: string): Promise<string> {
  const password = secretFor(email);
  const made = await insforge("/api/auth/users", process.env.INSFORGE_API_KEY, { email, password, autoConfirm: true });
  const { ok, data } = await insforge("/api/auth/sessions", process.env.NEXT_PUBLIC_INSFORGE_ANON_KEY, {
    method: "password",
    email,
    password,
  });
  if (!ok) return fail(!made.ok && made.status < 500 ? "conflict" : "unavailable");
  // That was only to see that the account works.
  if (typeof data?.accessToken === "string") await insforge("/api/auth/logout", data.accessToken).catch(() => {});
  if (typeof data?.user?.id !== "string" || data.user.emailVerified !== true) return fail("unavailable");
  return data.user.id;
}

export type AgentSignIn = { status: "signed-in" | "invalid" | "limited" | "unavailable" };
type Visitor = { address: string; device: string; cookies: CookieStore };

/** One answer for a wrong email, a wrong password, a person's own account and an account that is switched off. */
export async function signInAgentAccount(
  rawEmail: unknown,
  password: unknown,
  { address, device, cookies }: Visitor,
  db: Rpc = accessRpc,
  create = createAuthActions,
  tell: typeof tellAdmins = tellAdmins
): Promise<AgentSignIn> {
  const email = typeof rawEmail === "string" ? normalizeSignInEmail(rawEmail) : null;
  if (!email || typeof password !== "string" || !password || password.length > PASSWORD_MAX)
    return { status: "invalid" };
  try {
    if (!(await allowed("password", email, address, db))) return { status: "limited" };
    const { id, hash } = await serverWork(db, "agent_login", { email });
    const stored = typeof id === "string" && typeof hash === "string" ? hash : null;
    if (!(await samePassword(password, stored))) return { status: "invalid" };

    const auth = create({
      baseUrl: process.env.NEXT_PUBLIC_INSFORGE_URL ?? "",
      anonKey: process.env.NEXT_PUBLIC_INSFORGE_ANON_KEY ?? "",
      cookies,
      retryCount: 0,
      timeout: 8000,
      options: secure,
    });
    const { data, error } = await auth.signInWithPassword({ email, password: secretFor(email) });
    const session = randomBytes(32).toString("base64url");
    const opened =
      !error && data?.user?.id === id
        ? await serverWork(db, "agent_open", { id, hash, session: sessionHash(session), device }).catch(() => null)
        : null;
    if (opened?.ok !== true) {
      await auth.signOut();
      return { status: "unavailable" };
    }
    (cookies.set as (name: string, value: string, options: object) => unknown)(AGENT_COOKIE, session, {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: 30 * 86400,
    });
    await tell(opened.visit as Parameters<typeof tellAdmins>[0], db);
    return { status: "signed-in" };
  } catch {
    return { status: "unavailable" };
  }
}
