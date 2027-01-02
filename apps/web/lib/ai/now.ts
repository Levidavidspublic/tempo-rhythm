// One clock line for every coach call that speaks to the person.
// Time comes from the server clock. Zone order: the zone chosen in Settings (UTC included),
// else the last real IANA name the browser sent, else UTC with a note that the zone is not known.

import type { ChatMessage, ProviderDeps } from "./provider";

type ClockDb = (name: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>;

const KNOWN =
  "Anything earlier today has passed: never propose it for today, offer the next possible moment. You do know the time. Let the day and the hour guide your choice, but name them only when the person asks or the answer needs them. You do not know what is open or closed: never say, guess or hint that a shop, an office or a service is open or shut, now or on any day, and do not warn about it. You do not know sunset either, or when a holiday or Shabbat begins or ends. Only if the person asks about one of these, say that you do not know and that they can check. Never assume that a person keeps a faith, Shabbat or a holiday.";
const UNKNOWN = "The person's own zone is not known: ask before you name a clock time.";
export const CLOCK_PREFIX = "Now for this person:";

export const SAVE_RULE = `Your answer alone saves nothing, adds nothing to a list and sets no reminder or alarm.
Never say or imply you did it or will do it. Skip “Got it” and offers to set it.
For reminders or additions, say how to keep a task for today in one line using these exact labels: {way} → Plan tasks → Accept and save.
For these requests also say: Tempo will not ring at that time. For a sound, set an alarm on your phone yourself.
A card you give is a suggestion to accept. In a room with an app, you may ask for approval of an app request.
Then help as usual.`;

/** How the message about the person's day begins (coach-day.ts), and what stands in its place when the day is not known. */
export const DAY_PREFIX = "Between the DAY markers is this person's own list and day";
export const FACTS_PREFIX = "Checked calendar facts:";
export const DAY_UNREAD =
  "This person's list and day could not be read just now. When they ask about their list, their tasks or their day, say honestly that you can't read the list right now, and that it stands on the Today screen. Never guess what is on it.";
/** The line that names the day in that message. */
export const dayLine = (ms: number, zone: string) => `# Day: ${wall(ms, zone).replace(/, [^,]*$/, "")} (${zone})`;
/** One request has one date. A day that is not the day of the clock line, or is in another zone, is not told. */
export function dayOfClock(content: string, clock: string): string {
  if (!content.startsWith(DAY_PREFIX) && !content.startsWith(FACTS_PREFIX)) return content;
  const [, date, zone] = /^Now for this person: (.+), \d\d:\d\d \(([^,()]+), /.exec(clock) ?? [];
  return content.split("\n").includes(`# Day: ${date} (${zone})`) ? content : DAY_UNREAD;
}

/** Only replies to people. Room agents have a persona but no clock. */
export function withSaveRule(messages: ChatMessage[], label: string | null = null): ChatMessage[] {
  const clock = messages.findIndex((m) => m.role === "system" && m.content.startsWith(CLOCK_PREFIX));
  const at = Math.max(0, clock) + 1;
  const way = label ? `“${label}” under your message` : "Coach → Add → Draft an action";
  const content = SAVE_RULE.replace("{way}", way);
  return [...messages.slice(0, at), { role: "system", content }, ...messages.slice(at)];
}

export type SavedZone = {
  saved?: boolean;
  timeZone?: string | null;
  chosen?: boolean;
  seenTimeZone?: string | null;
};

// Browsers still report names that the tz database has replaced: Chromium says Asia/Katmandu. Postgres may not know those.
// Present name: its old names, from the "backward" links. A place that only shares a clock with another keeps its own name.
const OLD_NAMES: Record<string, string> = {
  "Africa/Asmara": "Africa/Asmera",
  "Africa/Bamako": "Africa/Timbuktu",
  "Africa/Cairo": "Egypt",
  "Africa/Tripoli": "Libya",
  "America/Adak": "America/Atka US/Aleutian",
  "America/Anchorage": "US/Alaska",
  "America/Argentina/Buenos_Aires": "America/Buenos_Aires",
  "America/Argentina/Catamarca": "America/Argentina/ComodRivadavia America/Catamarca",
  "America/Argentina/Cordoba": "America/Cordoba America/Rosario",
  "America/Argentina/Jujuy": "America/Jujuy",
  "America/Argentina/Mendoza": "America/Mendoza",
  "America/Atikokan": "America/Coral_Harbour",
  "America/Chicago": "US/Central",
  "America/Denver": "America/Shiprock Navajo US/Mountain",
  "America/Detroit": "US/Michigan",
  "America/Edmonton": "America/Yellowknife Canada/Mountain",
  "America/Halifax": "Canada/Atlantic",
  "America/Havana": "Cuba",
  "America/Indiana/Indianapolis": "America/Fort_Wayne America/Indianapolis US/East-Indiana",
  "America/Indiana/Knox": "America/Knox_IN US/Indiana-Starke",
  "America/Iqaluit": "America/Pangnirtung",
  "America/Jamaica": "Jamaica",
  "America/Kentucky/Louisville": "America/Louisville",
  "America/Los_Angeles": "US/Pacific",
  "America/Manaus": "Brazil/West",
  "America/Mazatlan": "Mexico/BajaSur",
  "America/Mexico_City": "Mexico/General",
  "America/New_York": "US/Eastern",
  "America/Noronha": "Brazil/DeNoronha",
  "America/Nuuk": "America/Godthab",
  "America/Phoenix": "US/Arizona",
  "America/Regina": "Canada/Saskatchewan",
  "America/Rio_Branco": "America/Porto_Acre Brazil/Acre",
  "America/Santiago": "Chile/Continental",
  "America/Sao_Paulo": "Brazil/East",
  "America/St_Johns": "Canada/Newfoundland",
  "America/St_Thomas": "America/Virgin",
  "America/Tijuana": "America/Ensenada America/Santa_Isabel Mexico/BajaNorte",
  "America/Toronto": "America/Montreal America/Nipigon America/Thunder_Bay Canada/Eastern",
  "America/Vancouver": "Canada/Pacific",
  "America/Whitehorse": "Canada/Yukon",
  "America/Winnipeg": "America/Rainy_River Canada/Central",
  "Antarctica/McMurdo": "Antarctica/South_Pole",
  "Asia/Ashgabat": "Asia/Ashkhabad",
  "Asia/Dhaka": "Asia/Dacca",
  "Asia/Ho_Chi_Minh": "Asia/Saigon",
  "Asia/Hong_Kong": "Hongkong",
  "Asia/Jerusalem": "Asia/Tel_Aviv Israel",
  "Asia/Kathmandu": "Asia/Katmandu",
  "Asia/Kolkata": "Asia/Calcutta",
  "Asia/Macau": "Asia/Macao",
  "Asia/Makassar": "Asia/Ujung_Pandang",
  "Asia/Nicosia": "Europe/Nicosia",
  "Asia/Seoul": "ROK",
  "Asia/Shanghai": "Asia/Chongqing Asia/Chungking Asia/Harbin PRC",
  "Asia/Singapore": "Singapore",
  "Asia/Taipei": "ROC",
  "Asia/Tehran": "Iran",
  "Asia/Thimphu": "Asia/Thimbu",
  "Asia/Tokyo": "Japan",
  "Asia/Ulaanbaatar": "Asia/Choibalsan Asia/Ulan_Bator",
  "Asia/Urumqi": "Asia/Kashgar",
  "Asia/Yangon": "Asia/Rangoon",
  "Atlantic/Faroe": "Atlantic/Faeroe",
  "Atlantic/Reykjavik": "Iceland",
  "Australia/Adelaide": "Australia/South",
  "Australia/Brisbane": "Australia/Queensland",
  "Australia/Broken_Hill": "Australia/Yancowinna",
  "Australia/Darwin": "Australia/North",
  "Australia/Hobart": "Australia/Currie Australia/Tasmania",
  "Australia/Lord_Howe": "Australia/LHI",
  "Australia/Melbourne": "Australia/Victoria",
  "Australia/Perth": "Australia/West",
  "Australia/Sydney": "Australia/ACT Australia/Canberra Australia/NSW",
  "Europe/Chisinau": "Europe/Tiraspol",
  "Europe/Dublin": "Eire",
  "Europe/Istanbul": "Asia/Istanbul Turkey",
  "Europe/Kyiv": "Europe/Kiev Europe/Uzhgorod Europe/Zaporozhye",
  "Europe/Lisbon": "Portugal",
  "Europe/London": "Europe/Belfast GB GB-Eire",
  "Europe/Moscow": "W-SU",
  "Europe/Oslo": "Atlantic/Jan_Mayen",
  "Europe/Warsaw": "Poland",
  "Pacific/Auckland": "NZ",
  "Pacific/Chatham": "NZ-CHAT",
  "Pacific/Chuuk": "Pacific/Truk Pacific/Yap",
  "Pacific/Easter": "Chile/EasterIsland",
  "Pacific/Honolulu": "Pacific/Johnston US/Hawaii",
  "Pacific/Kanton": "Pacific/Enderbury",
  "Pacific/Kwajalein": "Kwajalein",
  "Pacific/Pago_Pago": "Pacific/Samoa US/Samoa",
  "Pacific/Pohnpei": "Pacific/Ponape",
  "UTC": "Etc/UCT Etc/UTC Etc/Universal Etc/Zulu UCT Universal Zulu",
};
const present = new Map(
  Object.entries(OLD_NAMES).flatMap(([now, old]) => old.split(" ").map((name) => [name.toLowerCase(), now] as const)),
);

/** The present IANA name of a zone, or null when it is none. A fixed offset such as +04:30 is none. */
export function presentZone(zone: unknown): string | null {
  const name = typeof zone === "string" ? zone.trim() : "";
  if (!name || name.length > 80 || /^[+-]/.test(name) || /^(?:UTC|GMT)[+-]/i.test(name)) return null;
  try {
    const known = new Intl.DateTimeFormat("en-GB", { timeZone: name }).resolvedOptions().timeZone;
    // Only the capitals may come from the runtime: it can answer with an old name or another place.
    return present.get(name.toLowerCase()) ?? (known.toLowerCase() === name.toLowerCase() ? known : name);
  } catch {
    return null;
  }
}

/** The zone of this browser. */
export const deviceZone = () => presentZone(Intl.DateTimeFormat().resolvedOptions().timeZone);

export function validZone(zone: unknown): zone is string {
  return presentZone(zone) !== null;
}

/** Chosen Settings zone wins, UTC included. Else the last browser zone. Else UTC, not known. */
export function pickZone(saved: SavedZone, browser: unknown): { zone: string; known: boolean } {
  const pref = presentZone(saved.timeZone);
  // The database always says whether the zone was chosen. Without its word only a zone other than UTC counts.
  const chosen = saved.chosen ?? (saved.saved === true && pref !== "UTC");
  const zone = (chosen ? pref : null) ?? presentZone(browser) ?? presentZone(saved.seenTimeZone);
  return zone ? { zone, known: true } : { zone: "UTC", known: false };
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

/** The offset is always named: a clock hour, or half of one, can come twice. */
export function nowLine(ms: number, zone: string, known = true): string {
  const name = known ? presentZone(zone) : null;
  const use = name ?? "UTC";
  const head = `${CLOCK_PREFIX} ${wall(ms, use)} (${use}, ${offsetLabel(offsetMinutes(ms, use))}).`;
  return name ? `${head} ${KNOWN}` : `${head} ${UNKNOWN} ${KNOWN}`;
}

function rowOf(out: Record<string, unknown>): SavedZone {
  return {
    saved: out.saved === true,
    timeZone: typeof out.timeZone === "string" ? out.timeZone : null,
    chosen: typeof out.chosen === "boolean" ? out.chosen : undefined,
    seenTimeZone: typeof out.seenTimeZone === "string" ? out.seenTimeZone : null,
  };
}

/**
 * The clock of one thing a person started. The browser's zone is saved once, at the first line, so a late retry
 * never writes over what another tab said since. The time is read again for every line.
 */
export function personClock(db: ClockDb, u: string, browser: unknown): (() => Promise<string>) & { zone: () => Promise<{ zone: string; known: boolean }> } {
  let sent = presentZone(browser);
  let kept: Promise<unknown> | undefined;
  const keep = async () => {
    if (!sent) return;
    try {
      const out = await db("flow_reach", { u, op: "seen", a: { timeZone: sent } });
      // The database does not know this name, so later work could not use it. Then this call does not either.
      if (out.accepted === false) sent = null;
    } catch {
      // The zone row is still read below.
    }
  };
  const read = async () => {
    kept ??= keep();
    await kept;
    const row = await db("flow_reach", { u, op: "zone", a: {} }).then(rowOf, () => null);
    return row === null ? { zone: "UTC", known: false } : pickZone(row, sent);
  };
  const line = async () => {
    const { zone, known } = await read();
    return nowLine(Date.now(), zone, known);
  };
  /** The zone of the line, for what else is told about this person's day. */
  return Object.assign(line, { zone: read });
}

/** Jobs with no browser. The claim says which zone, and whether it is known. */
export function workClock(timeZone: unknown, known?: boolean): string {
  const zone = presentZone(timeZone);
  return nowLine(Date.now(), zone ?? "UTC", zone !== null && (known ?? zone !== "UTC"));
}

export function stampClock(messages: ChatMessage[], line: string): ChatMessage[] {
  const rest = messages
    .filter((m) => !(m.role === "system" && m.content.startsWith(CLOCK_PREFIX)))
    .map((m) => (m.role === "system" ? { ...m, content: dayOfClock(m.content, line) } : m));
  const first = rest.findIndex((m) => m.role === "system");
  if (first < 0) return [{ role: "system", content: line }, ...rest];
  return [...rest.slice(0, first + 1), { role: "system", content: line }, ...rest.slice(first + 1)];
}

/** Rewrites the clock on the body that is about to be sent, including a 429 retry. */
export function withFreshClock(
  provider: ProviderDeps,
  line: () => string | Promise<string>,
): ProviderDeps {
  const stamp = (send: ProviderDeps["fetch"]): ProviderDeps["fetch"] => async (url, init) => {
    if (!init?.body) return send(url, init);
    try {
      const body = JSON.parse(String(init.body)) as { messages?: ChatMessage[] };
      if (Array.isArray(body.messages)) {
        body.messages = stampClock(body.messages, await line());
        init = { ...init, body: JSON.stringify(body) };
      }
    } catch {
      // A body that is not JSON is sent as it is.
    }
    return send(url, init);
  };
  return {
    ...provider,
    fetch: stamp(provider.fetch),
    async resolveUserEndpoint(userId, model) {
      const endpoint = await provider.resolveUserEndpoint?.(userId, model);
      return endpoint?.send ? { ...endpoint, send: stamp(endpoint.send) } : endpoint ?? null;
    },
  };
}
