import type { Saved } from "./model";

export type Command = { op: "read" } | { op: "later" | "seen" | "undo"; key: string } | { op: "day"; cut: number };

/** "closed": nobody, or someone else, is signed in here now. "gone": it was answered somewhere else. */
export class NextError extends Error {
  constructor(readonly code: "closed" | "gone" | "unavailable") {
    super(code);
  }
}

export async function ask(uid: string, command: Command, send: typeof fetch = fetch): Promise<Saved> {
  const response = await send("/api/flow/agentnext", {
    method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify(command),
  }).catch(() => null);
  if (response?.status === 401 || response?.status === 403) throw new NextError("closed");
  const saved = await response?.json().catch(() => null);
  if (saved?.error === "missing") throw new NextError("gone");
  if (!response?.ok || !Array.isArray(saved?.items)) throw new NextError("unavailable");
  // Another tab can have signed in someone else. Their agents never land on this screen.
  if (saved.owner !== uid) throw new NextError("closed");
  return saved;
}
