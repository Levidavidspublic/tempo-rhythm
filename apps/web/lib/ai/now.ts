// One clock line for every coach call that speaks to the person.
// Time comes from the server clock. Zone order: the zone chosen in Settings (UTC included),
// else the last real IANA name the browser sent, else UTC with a note that the zone is not known.

import type { ChatMessage, ProviderDeps } from "./provider";

type ClockDb = (name: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>;

const KNOWN =
  "Anything earlier today has passed: never propose it for today, offer the next possible moment. You do know the time. You do not know a shop's or an office's opening hours: say so, and say what is usual if that helps.";
const UNKNOWN = "The person's own zone is not known: ask before you name a clock time.";
export const CLOCK_PREFIX = "Now for this person:";

export type SavedZone = {
  saved?: boolean;
  timeZone?: string | null;
  chosen?: boolean;
  seenTimeZone?: string | null;
};

export function validZone(zone: unknown): zone is string {
  if (typeof zone !== "string" || !zone || zone.length > 80) return false;
  if (/^[+-]/.test(zone) || /^(?:UTC|GMT)[+-]/i.test(zone)) return false;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: zone }).format(0);
    return true;
  } catch {
    return false;
  }
}

/** Chosen Settings zone wins, UTC included. Else the last browser zone. Else UTC, not known. */
export function pickZone(saved: SavedZone, browser: unknown): { zone: string; known: boolean } {
  const pref = typeof saved.timeZone === "string" ? saved.timeZone : null;
  const sent = validZone(browser) ? browser : null;
  const seen = validZone(saved.seenTimeZone) ? saved.seenTimeZone : null;
  const chosen =
    saved.chosen === true || (saved.saved === true && !!pref && validZone(pref) && pref !== "UTC");
  if (chosen && pref && validZone(pref)) return { zone: pref, known: true };
  if (sent) return { zone: sent, known: true };
  if (seen) return { zone: seen, known: true };
  return { zone: "UTC", known: false };
}

function partsOf(ms: number, zone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(ms));
}

function wall(ms: number, zone: string): string {
  const parts = partsOf(ms, zone);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("weekday")}, ${get("day")} ${get("month")} ${get("year")}, ${get("hour")}:${get("minute")}`;
}

function hourMinute(ms: number, zone: string): string {
  const parts = partsOf(ms, zone);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("hour")}:${get("minute")}`;
}

function offsetMinutes(ms: number, zone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(ms));
  const n = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second"));
  return Math.round((asUtc - ms) / 60000);
}

function offsetLabel(minutes: number): string {
  const sign = minutes >= 0 ? "+" : "-";
  const abs = Math.abs(minutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m ? `UTC${sign}${h}:${String(m).padStart(2, "0")}` : `UTC${sign}${h}`;
}

function hourCameTwice(ms: number, zone: string): boolean {
  const wallNow = hourMinute(ms, zone);
  const off = offsetMinutes(ms, zone);
  return [-2, -1, 1, 2].some((h) => {
    const t = ms + h * 3600_000;
    return hourMinute(t, zone) === wallNow && offsetMinutes(t, zone) !== off;
  });
}

export function nowLine(ms: number, zone: string, known = true): string {
  const z = validZone(zone) ? zone : "UTC";
  const sure = known && validZone(zone);
  const use = sure ? z : "UTC";
  const clock = hourCameTwice(ms, use) ? `${wall(ms, use)}, ${offsetLabel(offsetMinutes(ms, use))}` : wall(ms, use);
  const head = `Now for this person: ${clock} (${use}).`;
  return sure ? `${head} ${KNOWN}` : `${head} ${UNKNOWN} ${KNOWN}`;
}

function rowOf(out: Record<string, unknown>): SavedZone {
  return {
    saved: out.saved === true,
    timeZone: typeof out.timeZone === "string" ? out.timeZone : null,
    chosen: out.chosen === true,
    seenTimeZone: typeof out.seenTimeZone === "string" ? out.seenTimeZone : null,
  };
}

export async function readClock(db: ClockDb, u: string, browser: unknown): Promise<string> {
  if (validZone(browser)) {
    try {
      await db("flow_reach", { u, op: "seen", a: { timeZone: browser } });
    } catch {
      // The zone row is still read below.
    }
  }
  let row: SavedZone = { saved: false, timeZone: null };
  try {
    row = rowOf(await db("flow_reach", { u, op: "zone", a: {} }));
  } catch {
    row = { saved: false, timeZone: null };
  }
  const pick = pickZone(row, browser);
  return nowLine(Date.now(), pick.zone, pick.known);
}

/** Jobs with no browser. Chosen UTC is known; a default UTC with no seen zone is not. */
export function workClock(timeZone: unknown, known?: boolean): string {
  if (known === true && typeof timeZone === "string" && validZone(timeZone))
    return nowLine(Date.now(), timeZone, true);
  if (typeof timeZone === "string" && validZone(timeZone) && timeZone !== "UTC")
    return nowLine(Date.now(), timeZone, true);
  return nowLine(Date.now(), "UTC", false);
}

export function stampClock(messages: ChatMessage[], line: string): ChatMessage[] {
  const rest = messages.filter((m) => !(m.role === "system" && m.content.startsWith(CLOCK_PREFIX)));
  const first = rest.findIndex((m) => m.role === "system");
  if (first < 0) return [{ role: "system", content: line }, ...rest];
  return [...rest.slice(0, first + 1), { role: "system", content: line }, ...rest.slice(first + 1)];
}

/** Rewrites the clock on the body that is about to be sent, including a 429 retry. */
export function withFreshClock(
  provider: ProviderDeps,
  line: () => string | Promise<string>,
): ProviderDeps {
  const send = provider.fetch;
  return {
    ...provider,
    fetch: async (url, init) => {
      if (!init?.body) return send(url, init);
      try {
        const body = JSON.parse(String(init.body)) as { messages?: ChatMessage[] };
        if (Array.isArray(body.messages)) {
          body.messages = stampClock(body.messages, await line());
          return send(url, { ...init, body: JSON.stringify(body) });
        }
      } catch {
        // A body that is not JSON is sent as it is.
      }
      return send(url, init);
    },
  };
}
