import { calendar, shift, validDay } from "../../insforge/flow/dates";

export type Entry = {
  title: string;
  start: number;
  end: number;
  allDay: boolean;
};
type Property = { value: string; zone?: string };
type RecordSet = Map<string, Property[]>;
const days = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const bad = (): never => {
  throw Error("Unreadable calendar");
};
const number = (value: string | undefined, fallback: number) => {
  if (value === undefined) return fallback;
  if (!/^[1-9]\d{0,6}$/.test(value)) bad();
  return Number(value);
};

function records(input: string) {
  const events: RecordSet[] = [];
  let row: RecordSet | undefined;
  let zone: string | undefined;
  let cancel = false;
  const lines = input
    .trim()
    .replace(/\r?\n[ \t]/g, "")
    .split(/\r?\n/);
  if (lines[0] !== "BEGIN:VCALENDAR" || lines.at(-1) !== "END:VCALENDAR") bad();
  let alarm = false;
  for (const line of lines) {
    if (line === "BEGIN:VEVENT") {
      row = new Map();
      continue;
    }
    if (line === "END:VEVENT") {
      events.push(row ?? bad());
      row = undefined;
      continue;
    }
    if (line === "BEGIN:VALARM") alarm = true;
    if (line === "END:VALARM") alarm = false;
    if (alarm) continue;
    const i = line.indexOf(":");
    if (i < 1) continue;
    const [key, ...params] = line.slice(0, i).split(";");
    const value = line.slice(i + 1);
    if (!row) {
      if (key === "X-WR-TIMEZONE") zone = value;
      if (line === "METHOD:CANCEL") cancel = true;
      continue;
    }
    const list = row.get(key) ?? [];
    list.push({
      value,
      zone: params
        .find((p) => p.startsWith("TZID="))
        ?.slice(5)
        .replaceAll('"', ""),
    });
    row.set(key, list);
  }
  if (row || alarm || events.length > 3000) bad();
  return { events, zone, cancel };
}

// Windows names denote a region, including its daylight-saving transitions.
const windowsZones = new Map([
  ["Eastern Standard Time", "America/New_York"],
  ["Central Standard Time", "America/Chicago"],
  ["Mountain Standard Time", "America/Denver"],
  ["Pacific Standard Time", "America/Los_Angeles"],
  ["US Mountain Standard Time", "America/Phoenix"],
  ["Alaskan Standard Time", "America/Anchorage"],
  ["Hawaiian Standard Time", "Pacific/Honolulu"],
  ["Atlantic Standard Time", "America/Halifax"],
  ["GMT Standard Time", "Europe/London"],
  ["W. Europe Standard Time", "Europe/Berlin"],
  ["Romance Standard Time", "Europe/Paris"],
  ["Central Europe Standard Time", "Europe/Budapest"],
  ["Central European Standard Time", "Europe/Warsaw"],
  ["FLE Standard Time", "Europe/Kyiv"],
  ["Israel Standard Time", "Asia/Jerusalem"],
  ["India Standard Time", "Asia/Kolkata"],
  ["China Standard Time", "Asia/Shanghai"],
  ["Tokyo Standard Time", "Asia/Tokyo"],
  ["AUS Eastern Standard Time", "Australia/Sydney"],
  ["New Zealand Standard Time", "Pacific/Auckland"],
]);

export function readCalendar(input: string, local: string, now: number): Entry[] {
  return importCalendar(input, local, now).entries;
}

/** Expand in local civil time. A bad event must never imply a free slot. */
export function importCalendar(input: string, local: string, now: number) {
  let partial = false;
  const { events, zone, cancel } = records(input);
  const clocks = new Map<string, ReturnType<typeof calendar>>();
  function clock(name: string) {
    name = windowsZones.get(name) ?? name;
    if (!clocks.has(name)) {
      if (clocks.size >= 40) bad();
      clocks.set(name, calendar(name));
    }
    return clocks.get(name)!;
  }
  const viewer = clock(local);
  const first = shift(viewer.date(now), -31),
    last = shift(viewer.date(now), 366);
  const from = viewer.startOfDay(first),
    through = viewer.startOfDay(last);
  function stamp(p: Property, fallback = zone ?? local) {
    const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)(Z)?)?$/.exec(p.value) ?? bad();
    const day = m[1] + "-" + m[2] + "-" + m[3];
    if (!validDay(day) || Number(m[6]) > 59) bad();
    const tz = !m[4] ? local : m[7] ? "UTC" : (p.zone ?? fallback);
    const c = clock(tz);
    const at = (d: string) =>
      m[4] ? c.at(d, m[4] + ":" + m[5]) + Number(m[6]) * 1000 : c.startOfDay(d);
    return { day, tz, at, ms: at(day), allDay: !m[4] };
  }
  const eventsWithBadIds = new Set<RecordSet>();
  const removed = new Set<string>(),
    overrides = new Set<string>();
  for (const r of events) {
    const uid = r.get("UID")?.[0].value;
    const id = r.get("RECURRENCE-ID")?.[0];
    if (uid && uid.length > 1024) {
      partial = true;
      continue;
    }
    if (id && uid) {
      try {
        overrides.add(uid + "|" + stamp(id).ms);
      } catch {
        partial = true;
        eventsWithBadIds.add(r);
      }
    } else if (uid && r.get("STATUS")?.[0].value === "CANCELLED") removed.add(uid);
  }
  const out: Entry[] = [];
  let budget = 250000;
  let exceptions = 10000;
  function expand(r: RecordSet) {
    const get = (k: string) => r.get(k)?.[0];
    const uid = get("UID")?.value;
    if (cancel || get("STATUS")?.value === "CANCELLED" || (uid && removed.has(uid))) return;
    if (eventsWithBadIds.has(r) || (uid && uid.length > 1024)) return;
    const start = stamp(get("DTSTART") ?? bad());
    const end = get("DTEND");
    const stop = end && stamp(end, start.tz);
    let length = stop ? stop.ms - start.ms : 1800000;
    let span = stop ? (Date.parse(stop.day) - Date.parse(start.day)) / 86400000 : 1;
    const duration = get("DURATION");
    if (duration) {
      if (duration.value === "P" || duration.value.endsWith("T")) bad();
      const d =
        /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(duration.value) ??
        bad();
      span = Number(d[1] || 0) * 7 + Number(d[2] || 0);
      length =
        span * 86400000 +
        Number(d[3] || 0) * 3600000 +
        Number(d[4] || 0) * 60000 +
        Number(d[5] || 0) * 1000;
    }
    if (!Number.isSafeInteger(length) || length < 0 || length > 366 * 86400000) bad();
    if (start.allDay && !length) span = 1;
    const title = (get("SUMMARY")?.value || "Busy").replace(/\\([nN,;\\])/g, (_, s) =>
      /n/i.test(s) ? "\n" : s
    );
    if (title.length > 1000) bad();
    const dates = (key: string) =>
      (r.get(key) ?? []).flatMap((p) =>
        p.value.split(",").map((value) => {
          if (--exceptions < 0) bad();
          return stamp({ ...p, value }, start.tz);
        })
      );
    const skip = new Set(dates("EXDATE").map((d) => d.ms));
    function emit(ms: number, day: string) {
      if (skip.has(ms) || (!get("RECURRENCE-ID") && overrides.has(uid + "|" + ms))) return;
      skip.add(ms);
      const finish = start.allDay ? viewer.startOfDay(shift(day, span)) : ms + length;
      if (ms < through && finish > from) {
        if (out.length >= 2000) bad();
        out.push({ title, start: ms, end: finish, allDay: start.allDay });
      }
    }
    for (const d of dates("RDATE")) emit(d.ms, d.day);
    const rule = get("RRULE");
    if (!rule) {
      emit(start.ms, start.day);
      return;
    }
    if (rule.value.length > 1024 || r.get("RRULE")!.length !== 1) bad();
    const opts = Object.fromEntries(rule.value.split(";").map((s) => s.split("=")));
    const { FREQ: f, BYDAY: by, UNTIL } = opts;
    if (
      !["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(f) ||
      Object.keys(opts).some(
        (k) =>
          ![
            "FREQ",
            "INTERVAL",
            "COUNT",
            "UNTIL",
            "BYDAY",
            "BYSETPOS",
            "BYMONTHDAY",
            "BYMONTH",
            "WKST",
          ].includes(k)
      )
    )
      bad();
    const every = number(opts.INTERVAL, 1),
      count = number(opts.COUNT, Infinity);
    const limit = UNTIL ? stamp({ value: UNTIL }, start.tz) : undefined;
    const until = limit && !limit.allDay ? limit.ms : Infinity;
    const positions: number[] | undefined = opts.BYSETPOS?.split(",").map(Number);
    if (
      positions &&
      (f !== "MONTHLY" ||
        !by ||
        positions.some((p) => !Number.isInteger(p) || !p || Math.abs(p) > 31))
    )
      bad();
    const weekdays: string[] | undefined = by?.split(",");
    if (weekdays?.some((w) => !/^(-?[1-5])?(SU|MO|TU|WE|TH|FR|SA)$/.test(w))) bad();
    const origin = new Date(start.day),
      wd = origin.getUTCDay();
    const weekStart = days.indexOf(opts.WKST ?? "MO");
    const monthDays = opts.BYMONTHDAY?.split(",").map(Number);
    const months = opts.BYMONTH?.split(",").map(Number);
    if (
      weekStart < 0 ||
      monthDays?.some((d: number) => !Number.isInteger(d) || d === 0 || Math.abs(d) > 31) ||
      months?.some((m: number) => !Number.isInteger(m) || m < 1 || m > 12) ||
      weekdays?.length === 0 ||
      (weekdays?.length ?? 0) > 35 ||
      ((f === "DAILY" || f === "WEEKLY") && weekdays?.some((k) => k.length !== 2))
    )
      bad();
    let n = 0;
    // Keep COUNT anchored at DTSTART. Without COUNT, jump over years outside
    // the window, allowing for events spanning the lower boundary.
    const earliest = Math.floor((from - length - 2 * 86400000 - +origin) / 86400000);
    const offset = count === Infinity ? Math.max(0, earliest) : 0;
    const anniversary = f === "YEARLY" && !months && !monthDays && !weekdays;
    function weekdayMatches(d: number, back: number, w: number) {
      return weekdays?.some(
        (k) =>
          k === days[w] || k === Math.ceil(d / 7) + days[w] || k === Math.floor(back / 7) + days[w]
      );
    }
    let selected = new Set<number>();
    let selectedMonth = "";
    const firstYear = new Date(+origin + offset * 86400000).getUTCFullYear();
    const firstIndex = anniversary
      ? Math.floor((firstYear - origin.getUTCFullYear()) / every)
      : offset;
    for (let i = firstIndex; n < count; i++) {
      if (--budget < 0) bad();
      const date = new Date(+origin + (anniversary ? 0 : i) * 86400000);
      if (anniversary) {
        const year = origin.getUTCFullYear() + i * every;
        if (year > Number(last.slice(0, 4))) break;
        date.setUTCFullYear(year);
        if (date.getUTCMonth() !== origin.getUTCMonth()) continue;
      }
      const day = date.toISOString().slice(0, 10);
      if (day > last || (limit?.allDay && day > limit.day)) break;
      const years = date.getUTCFullYear() - origin.getUTCFullYear();
      const m = date.getUTCMonth(),
        d = date.getUTCDate(),
        w = date.getUTCDay();
      const period =
        f === "DAILY"
          ? i
          : f === "WEEKLY"
            ? Math.floor((i + ((wd - weekStart + 7) % 7)) / 7)
            : f === "MONTHLY"
              ? years * 12 + m - origin.getUTCMonth()
              : years;
      if (
        period % every ||
        (months ? !months.includes(m + 1) : f === "YEARLY" && m !== origin.getUTCMonth())
      )
        continue;
      const back = d - new Date(Date.UTC(date.getUTCFullYear(), m + 1, 0)).getUTCDate() - 1;
      if (monthDays && !monthDays.includes(d) && !monthDays.includes(back)) continue;
      if (
        weekdays
          ? !weekdayMatches(d, back, w)
          : f === "WEEKLY"
            ? w !== wd
            : !monthDays && ["MONTHLY", "YEARLY"].includes(f) && d !== origin.getUTCDate()
      )
        continue;
      if (positions) {
        if (selectedMonth !== day.slice(0, 7)) {
          selectedMonth = day.slice(0, 7);
          const matches: number[] = [];
          for (let k = 1; k < d - back; k++) {
            const reverse = k - d + back;
            if (monthDays && !monthDays.includes(k) && !monthDays.includes(reverse)) continue;
            if (weekdayMatches(k, reverse, (w + k - d + 35) % 7)) matches.push(k);
          }
          selected = new Set(positions.map((p) => matches.at(p > 0 ? p - 1 : p) ?? 0));
        }
        if (!selected.has(d)) continue;
      }
      n++;
      if (+date + length < from - 86400000) continue;
      const ms = start.at(day);
      if (ms > until) break;
      emit(ms, day);
    }
  }
  for (const event of events) {
    const before = out.length;
    try {
      expand(event);
    } catch {
      out.length = before;
      partial = true;
    }
  }
  return { entries: out.sort((a, b) => a.start - b.start), partial };
}

type Own = {
  id: string;
  title: string;
  start: number | null;
  end: number | null;
  from: string;
  until: string;
  updated: number;
};
const utc = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
function fold(line: string) {
  let bytes = 0,
    result = "";
  for (const char of line) {
    const size = Buffer.byteLength(char);
    if (bytes + size > 75) {
      result += "\r\n ";
      bytes = 1;
    }
    result += char;
    bytes += size;
  }
  return result;
}
export function publish(events: Own[]) {
  const rows = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Tempo//Calendar//EN"];
  for (const e of events) {
    const title = e.title.replace(/([\\;,])/g, "\\$1").replace(/\r\n?|\n/g, "\\n");
    rows.push(
      "BEGIN:VEVENT",
      "UID:" + e.id + "@tempo",
      "DTSTAMP:" + utc(e.updated),
      "SUMMARY:" + title
    );
    if (e.start == null)
      rows.push(
        "DTSTART;VALUE=DATE:" + e.from.replaceAll("-", ""),
        "DTEND;VALUE=DATE:" + e.until.replaceAll("-", "")
      );
    else rows.push("DTSTART:" + utc(e.start), "DTEND:" + utc(e.end ?? e.start + 1800000));
    rows.push("END:VEVENT");
  }
  return [...rows, "END:VCALENDAR", ""].map(fold).join("\r\n");
}
