import type { View } from "./model";

/** "closed": nobody, or someone else, is signed in here now. "unavailable": this time it did not work. */
export class RoomError extends Error {
  constructor(readonly code: "closed" | "unavailable") {
    super(code);
  }
}

async function ask(send: typeof fetch, url: string, body: unknown): Promise<unknown> {
  const response = await send(url, {
    method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify(body),
  }).catch(() => null);
  if (response?.status === 401 || response?.status === 403) throw new RoomError("closed");
  if (!response?.ok) throw new RoomError("unavailable");
  return response.json().catch(() => null);
}

export async function readRoom(uid: string, send: typeof fetch = fetch): Promise<View> {
  const view = (await ask(send, "/api/flow/agentroom", { op: "read" })) as View | null;
  if (!Array.isArray(view?.cards) || !Array.isArray(view.missing)) throw new RoomError("unavailable");
  // Another tab can have signed in someone else. Their agents never land on this screen.
  if (view.owner !== uid) throw new RoomError("closed");
  return view;
}

/** The Stop all of the Agents page. What it stopped comes back in words, and without them nothing is confirmed. */
export async function stopAll(send: typeof fetch = fetch) {
  const reply = (await ask(send, "/api/flow/jobs", { op: "stopAll" })) as { message?: unknown } | null;
  if (typeof reply?.message !== "string" || !reply.message) throw new RoomError("unavailable");
  return reply.message;
}
