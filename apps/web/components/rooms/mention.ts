// Room screens (contract P14): pure helpers for the @ list, agent status words and new-room picks.
// No React and no network here, so the render tests can check them directly.
import type { MessageKey } from "@/lib/i18n";
import type { AgentStatus, RoomAgent } from "@/lib/server/ops/rooms-db";

export const ROOM_HANDLE = /^[a-z][a-z0-9-]{1,30}$/;
export const RESERVED: ReadonlySet<string> = new Set([
  "all",
  "everyone",
  "here",
  "you",
  "me",
  "human",
  "system",
]);
export const isHandle = (v: string) => ROOM_HANDLE.test(v) && !RESERVED.has(v);

/** connection_ref of the test agent. Only an e2e server answers it with the fake adapter. */
export const FAKE_REF = "fake";
export const MAX_MENTION_OPTIONS = 8;

export type MentionAgent = Pick<RoomAgent, "handle" | "display_name">;
export type MentionQuery = { start: number; query: string };

/** The `@word` being typed just before the caret, or null. `start` is the index of the `@`. */
export function activeMention(text: string, caret: number): MentionQuery | null {
  const before = text.slice(0, Math.max(0, Math.min(caret, text.length)));
  const m = /(^|[^A-Za-z0-9_@.-])@([a-z0-9-]{0,31})$/.exec(before);
  if (!m) return null;
  return { start: before.length - m[2].length - 1, query: m[2] };
}

/** Agents whose handle starts with the query, then those whose name contains it. */
export function matchAgents<T extends MentionAgent>(agents: readonly T[], query: string): T[] {
  const q = query.toLowerCase();
  const first = agents.filter((a) => a.handle.startsWith(q));
  const rest = agents.filter(
    (a) => !a.handle.startsWith(q) && q.length > 0 && a.display_name.toLowerCase().includes(q)
  );
  return [...first, ...rest].slice(0, MAX_MENTION_OPTIONS);
}

/** Replaces the `@word` at the caret with `@handle ` and returns the new text and caret. */
export function insertMention(
  text: string,
  mention: MentionQuery,
  caret: number,
  handle: string
): { text: string; caret: number } {
  const after = text.slice(caret).replace(/^[a-z0-9-]*/, "").replace(/^ /, "");
  const ins = `@${handle} `;
  return { text: text.slice(0, mention.start) + ins + after, caret: mention.start + ins.length };
}

export type ComposerAction =
  | { action: "move"; active: number }
  | { action: "pick"; index: number }
  | { action: "close" }
  | { action: "send" }
  | { action: "none" };

/** What a key does in the message box. With the @ list open, arrows move and Enter or Tab picks. */
export function composerKey(
  key: string,
  opts: { open: boolean; count: number; active: number; shift?: boolean; keyCode?: number }
): ComposerAction {
  // Safari ends an IME composition with an Enter that only its key code 229 gives away.
  if (opts.keyCode === 229) return { action: "none" };
  // Shift+Enter is always a new line, also while the @ list is open.
  if (key === "Enter" && opts.shift) return { action: "none" };
  const { open, count, active } = opts;
  if (open && count > 0) {
    if (key === "ArrowDown") return { action: "move", active: (active + 1) % count };
    if (key === "ArrowUp") return { action: "move", active: (active - 1 + count) % count };
    if (key === "Enter" || key === "Tab") return { action: "pick", index: active };
  }
  if (open && key === "Escape") return { action: "close" };
  if (key === "Enter") return { action: "send" };
  return { action: "none" };
}

export const STATUS_WORD: Record<AgentStatus, MessageKey> = {
  idle: "rooms.status.idle",
  working: "rooms.status.working",
  waiting: "rooms.status.waiting",
  failed: "rooms.status.failed",
  offline: "rooms.status.offline",
};

/** Dot class per status. The dot only adds colour; the word always says the status. */
export const STATUS_DOT: Record<AgentStatus, string> = {
  idle: "tp-dot tp-dot--done",
  working: "tp-dot tp-dot--fixed",
  waiting: "tp-dot tp-dot--flex",
  failed: "tp-dot tp-dot--flex",
  offline: "tp-dot tp-dot--habit",
};

export const statusOf = (v: unknown): AgentStatus =>
  typeof v === "string" && v in STATUS_WORD ? (v as AgentStatus) : "idle";

/** A room handle from an Executor tool path: `tools.github.issues.create` → `github-issues-create`. */
export function handleFromPath(path: string, taken: ReadonlySet<string> = new Set()): string {
  let base = path
    .replace(/^tools\./, "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  if (!/^[a-z]/.test(base)) base = `x-${base}`;
  base = base.slice(0, 31).replace(/-$/, "");
  if (base.length < 2) base = "tool";
  let handle = base;
  for (let n = 2; taken.has(handle) || RESERVED.has(handle); n++) {
    const tail = `-${n}`;
    handle = base.slice(0, 31 - tail.length).replace(/-$/, "") + tail;
  }
  return handle;
}

export type AgentPick = {
  handle: string;
  display_name: string;
  kind: "builtin" | "executor" | "webhook";
  connection_ref: string | null;
};

/** Checks the picks before any call: names, handles, no two alike. Null when fine, else a message key. */
export function checkPicks(title: string, picks: readonly AgentPick[]): MessageKey | null {
  if (!title.trim()) return "rooms.form.needName";
  const seen = new Set<string>();
  for (const p of picks) {
    if (!isHandle(p.handle) || !p.display_name.trim()) return "rooms.form.badHandle";
    if (seen.has(p.handle)) return "rooms.form.takenHandle";
    seen.add(p.handle);
  }
  return null;
}
