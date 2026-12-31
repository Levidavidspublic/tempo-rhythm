import { concern, conversationRoute } from "../../ai/crisis";

export const areas = [
  "Tasks",
  "Calendar",
  "Pages",
  "Files",
  "Health data",
  "Connected apps",
] as const;
export type Area = (typeof areas)[number];
export const levels = ["read", "suggest", "change"] as const;
export type Rights = Record<(typeof levels)[number], Area[]>;
export const limits = ["job", "day", "month"] as const;
export type Limits = Record<(typeof limits)[number], number>;
export type Policy = Rights & Limits & { account: string; model: string };
export type Place = { handle: string; display_name: string; policy?: Policy; stopped?: boolean };
export type Hours = { zone: string; start: string; end: string; days: number[]; rest: boolean };
export const defaults: Policy = {
  read: ["Tasks"],
  suggest: ["Tasks"],
  change: [],
  account: "tempo",
  model: "Fast",
  job: 25,
  day: 100,
  month: 1000,
};
export const usual: Hours = { zone: "UTC", start: "22:00", end: "07:00", days: [], rest: false };
// Only fixed, reviewed errors can cross the HTTP boundary.
export class RoomNotice extends Error {}
export function check(ok: unknown, message = "That isn't available."): asserts ok {
  if (!ok) throw new RoomNotice(message);
}
export function safety(words: string[], recent: string[] = []) {
  const parts = words.length > 1 ? [...words, words.join("\n")] : words;
  if (parts.some((w) => concern(w, recent))) return "help";
  for (const w of parts) {
    const fixed = conversationRoute(w, recent).own;
    if (fixed) return fixed;
  }
}
export function policy(p: Policy, room?: Policy): Policy {
  check(
    p &&
      typeof p.model === "string" &&
      p.model.trim() &&
      p.model.length <= 80 &&
      typeof p.account === "string"
  );
  const result = { ...defaults, model: p.model, account: p.account };
  for (const k of levels) {
    check(
      Array.isArray(p[k]) && p[k].every((a) => areas.includes(a) && (!room || room[k].includes(a))),
      "Keep within the room's rights."
    );
    result[k] = [...new Set(p[k])];
  }
  for (const k of limits) {
    check(
      Number.isSafeInteger(p[k]) && p[k] >= 0 && p[k] <= (room?.[k] ?? 100000),
      "Check the limit in cents."
    );
    result[k] = p[k];
  }
  return result;
}
export function risky(p: Rights) {
  return (
    p.change.includes("Connected apps") &&
    p.read.some((a) => a === "Files" || a === "Pages" || a === "Connected apps") &&
    p.read.some((a) => a === "Health data" || a === "Calendar" || a === "Tasks")
  );
}
const clocks = new Map<string, Intl.DateTimeFormat>();
export function local(h: Hours, now: number) {
  const clock =
    clocks.get(h.zone) ??
    new Intl.DateTimeFormat("en-CA", {
      timeZone: h.zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
  if (clocks.size >= 64) clocks.clear();
  clocks.set(h.zone, clock);
  const parts = clock.formatToParts(now);
  const values = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const day = [values.year, values.month, values.day].join("-");
  const time = values.hour + ":" + values.minute;
  const quiet =
    h.days.includes(new Date(day).getUTCDay()) ||
    (h.start > h.end ? time >= h.start || time < h.end : time >= h.start && time < h.end);
  return { day, quiet };
}
export function hours(h: Hours): Hours {
  check(
    h &&
      [h.start, h.end].every((v) => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)) &&
      Array.isArray(h.days) &&
      h.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) &&
      typeof h.zone === "string"
  );
  try {
    local(h, 0);
  } catch {
    throw new RoomNotice("Check the time zone.");
  }
  return { start: h.start, end: h.end, days: h.days, zone: h.zone, rest: h.rest === true };
}

// The account port receives public labels only. No model or credential in this kit.
export type Account = {
  id: string;
  provider: string;
  name: string;
  last: string | null;
  remaining: number;
  ready: boolean;
  rooms?: string[];
};
export type Book = { plan: number; accounts: Account[] };
export const example: Book = {
  plan: 50,
  accounts: [
    {
      id: "tempo",
      provider: "Local",
      name: "Example · no charge",
      last: null,
      remaining: 1000,
      ready: true,
    },
  ],
};
export function label(a: Account) {
  return [
    a.provider,
    a.name,
    a.id === "tempo" ? null : "You pay the company by use",
    a.last,
    a.ready ? "Ready" : "Paused",
  ]
    .filter(Boolean)
    .join(" · ");
}
export function exact(book: Book, id: string, room: string) {
  const a = book.accounts.find((row) => row.id === id && (!row.rooms || row.rooms.includes(room)));
  check(a, "Choose an account for this room.");
  return a;
}
export function allowance(book: Book, room: string, p: Policy, price: number | null) {
  const a = exact(book, p.account, room);
  check(a.ready, "This account is paused.");
  check(price !== null, "Cost unknown");
  const cap = Math.min(p.job, p.day, p.month, a.remaining);
  check(
    Number.isSafeInteger(price) && price >= 0 && cap > 0 && price <= cap,
    "Limit reached. Wait or change the limit."
  );
  return { account: label(a), model: p.model, price };
}

export type Entry = {
  hop?: number;
  id: string;
  by: string;
  text: string;
  kind: "Tasks" | "Files" | "Talk";
  at: number;
  done?: boolean;
  account?: string;
  model?: string;
};
export type Space = {
  id: string;
  title: string;
  policy: Policy;
  places: Place[];
  entries: Entry[];
  archived?: boolean;
  stopped?: boolean;
  sealed?: boolean;
};
export type Identity = { person: string; room: string; handle: string };
// Agent inputs are constructed from a bound identity, never from a requested room id.
export function inputFor(person: string, r: Space, who: Identity) {
  const place = r.places.find((a) => a.handle === who.handle);
  check(
    person === who.person &&
      r.id === who.room &&
      place &&
      !place.stopped &&
      !r.stopped &&
      !r.archived
  );
  const p = policy(place.policy ?? r.policy, r.policy);
  return r.entries
    .filter((e) => e.kind === "Talk" || p.read.includes(e.kind))
    .map((e) => ({ by: e.by, text: e.text }));
}
