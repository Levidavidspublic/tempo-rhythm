// One clock line for every coach call that speaks to the person.
// Time comes from the server clock. Zone: a saved IANA name that is not the table default,
// else the browser's IANA name, else UTC with a note that the person's zone is not known.

type ClockDb = (name: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>;

const KNOWN =
  "Anything earlier today has passed: never propose it for today, offer the next possible moment. You do know the time. You do not know a shop's or an office's opening hours: say so, and say what is usual if that helps.";
const UNKNOWN = "The person's own zone is not known: ask before you name a clock time.";

export function validZone(zone: unknown): zone is string {
  if (typeof zone !== "string" || !zone || zone.length > 80) return false;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: zone }).format(0);
    return true;
  } catch {
    return false;
  }
}

/** Saved non-UTC wins. A row that only holds the default UTC is not a choice when the browser says otherwise. */
export function pickZone(
  saved: { saved?: boolean; timeZone?: string | null },
  browser: unknown,
): { zone: string; known: boolean } {
  const pref = typeof saved.timeZone === "string" ? saved.timeZone : null;
  const sent = validZone(browser) ? browser : null;
  if (saved.saved === true && pref && validZone(pref) && pref !== "UTC") return { zone: pref, known: true };
  if (sent) return { zone: sent, known: true };
  return { zone: "UTC", known: false };
}

function wall(ms: number, zone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(ms));
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("weekday")}, ${get("day")} ${get("month")} ${get("year")}, ${get("hour")}:${get("minute")}`;
}

export function nowLine(ms: number, zone: string, known = true): string {
  const z = validZone(zone) ? zone : "UTC";
  const sure = known && validZone(zone);
  const head = `Now for this person: ${wall(ms, sure ? z : "UTC")} (${sure ? z : "UTC"}).`;
  return sure ? `${head} ${KNOWN}` : `${head} ${UNKNOWN} ${KNOWN}`;
}

export async function readClock(db: ClockDb, u: string, browser: unknown): Promise<string> {
  let row: { saved?: boolean; timeZone?: string | null } = { saved: false, timeZone: null };
  try {
    const out = await db("flow_reach", { u, op: "zone", a: {} });
    row = {
      saved: out.saved === true,
      timeZone: typeof out.timeZone === "string" ? out.timeZone : null,
    };
  } catch {
    row = { saved: false, timeZone: null };
  }
  const pick = pickZone(row, browser);
  return nowLine(Date.now(), pick.zone, pick.known);
}

/** Jobs have no browser. A saved zone other than the default is known; UTC or none is not. */
export function workClock(timeZone: unknown): string {
  if (typeof timeZone === "string" && validZone(timeZone) && timeZone !== "UTC")
    return nowLine(Date.now(), timeZone, true);
  return nowLine(Date.now(), "UTC", false);
}
