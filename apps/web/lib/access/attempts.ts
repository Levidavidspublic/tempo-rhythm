// Limits on tries, for each pair, address and email. The same answer for a known and an unknown email.
import type { Rpc } from "../server/ops/connect";
import { accessRpc, keyed, serverWork } from "./db";

const HOUR = 3_600_000;
/** `code`: asking for a sign-in code. `check`: typing one. `password`: the agent account. */
export const limits = {
  code: { email: 6, address: 40, windowMs: HOUR },
  check: { email: 12, address: 80, windowMs: HOUR },
  password: { email: 10, address: 40, windowMs: HOUR / 4 },
} as const;
export type Attempt = keyof typeof limits;

/**
 * The address our own front server saw. It adds the visitor at the end of the list. What comes before that was
 * written by the visitor, so it is not used.
 */
export function visitorAddress(headers: Pick<Headers, "get">): string {
  const last = headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return (last || headers.get("x-real-ip")?.trim() || "unknown").toLowerCase().slice(0, 100);
}

/** Counts this try. False when there were too many. Throws when it cannot be counted. */
export async function allowed(
  attempt: Attempt,
  email: string,
  address: string,
  db: Rpc = accessRpc,
  digest: (purpose: string, value: string) => string = keyed
): Promise<boolean> {
  const { windowMs, ...limit } = limits[attempt];
  const normalized = email.trim().toLowerCase();
  const out = await serverWork(db, "attempt", {
    bucket: attempt,
    windowMs,
    keys: [
      { key: digest("attempt-email", normalized), limit: 60, windowMs: HOUR },
      { key: digest("attempt-address", address), limit: limit.address },
      { key: digest("attempt-pair", JSON.stringify([normalized, address])), limit: limit.email },
    ],
  });
  if (typeof out.ok !== "boolean") throw Error("Unavailable");
  return out.ok;
}
