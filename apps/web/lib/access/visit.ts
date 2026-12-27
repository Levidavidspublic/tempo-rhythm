// Server only: which password session of an agent account this request belongs to.
import { createHash } from "node:crypto";

export const AGENT_COOKIE = "tempo_agent_session";
export const sessionHash = (value: string) => createHash("sha256").update(value).digest("hex");

/** Null for everyone else, and for work that no request asked for, like a job in the background. */
export async function agentSession(): Promise<string | null> {
  try {
    const { cookies } = await import("next/headers");
    const value = (await cookies()).get(AGENT_COOKIE)?.value;
    return value ? sessionHash(value) : null;
  } catch {
    return null;
  }
}
