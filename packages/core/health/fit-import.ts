import { healthDay, MAX_DAYS, type HealthDay, type ParseResult } from "./health-import";

// Garmin .FIT import. Browser-safe: files are read on the device, nothing goes to the network.
// Reads only four things: daily steps (monitoring), resting heart rate (monitoring_hr_data),
// weight (weight_scale) and sleep (sleep_level). Everything else in the file is skipped.

export const FIT_EPOCH_OFFSET = 631065600; // seconds from 1970-01-01 to 1989-12-31 UTC

export const FIT_MSG = {
  activity: 34,
  monitoringInfo: 103,
  monitoring: 55,
  monitoringHr: 211,
  weightScale: 30,
  sleepLevel: 275,
} as const;
const WALKING = 6,
  RUNNING = 1;
const ASLEEP = new Set([2, 3, 4]); // light, deep, rem
const SLEEP_SEGMENT_MAX_S = 6 * 3600;

type Field = { num: number; size: number; base: number };
type Def = { global: number; little: boolean; fields: Field[]; devBytes: number };
type Values = Map<number, number | null>;

export type FitEvents = {
  offsets: number[]; // local time minus UTC, in seconds
  steps: { ts: number; type: number; cycles: number }[];
  restingHr: { ts: number; bpm: number }[];
  weight: { ts: number; kg: number }[];
  sleep: { ts: number; level: number }[];
};
export const emptyFitEvents = (): FitEvents => ({
  offsets: [],
  steps: [],
  restingHr: [],
  weight: [],
  sleep: [],
});

// Base types by number (low 5 bits): byte size and "invalid" marker. Strings, floats and arrays are not needed.
const BASE: Record<number, { size: number; invalid: number }> = {
  0: { size: 1, invalid: 0xff },
  1: { size: 1, invalid: 0x7f },
  2: { size: 1, invalid: 0xff },
  3: { size: 2, invalid: 0x7fff },
  4: { size: 2, invalid: 0xffff },
  5: { size: 4, invalid: 0x7fffffff },
  6: { size: 4, invalid: 0xffffffff },
  10: { size: 1, invalid: 0 },
  11: { size: 2, invalid: 0 },
  12: { size: 4, invalid: 0 },
  13: { size: 1, invalid: 0xff },
};

function readValue(view: DataView, at: number, field: Field, little: boolean): number | null {
  const kind = field.base & 0x1f;
  const info = BASE[kind];
  if (!info || info.size !== field.size) return null;
  let value: number;
  switch (kind) {
    case 1:
      value = view.getInt8(at);
      break;
    case 3:
      value = view.getInt16(at, little);
      break;
    case 5:
      value = view.getInt32(at, little);
      break;
    case 4:
    case 11:
      value = view.getUint16(at, little);
      break;
    case 6:
    case 12:
      value = view.getUint32(at, little);
      break;
    default:
      value = view.getUint8(at);
  }
  return value === info.invalid ? null : value;
}

function handle(events: FitEvents, global: number, values: Values, ts: number) {
  const v = (n: number) => values.get(n) ?? null;
  switch (global) {
    case FIT_MSG.monitoringInfo: {
      const local = v(0);
      if (local !== null) events.offsets.push(local - ts);
      break;
    }
    case FIT_MSG.activity: {
      const local = v(5);
      if (local !== null) events.offsets.push(local - ts);
      break;
    }
    case FIT_MSG.monitoring: {
      const local = v(11);
      if (local !== null) events.offsets.push(local - ts);
      const type = v(5),
        cycles = v(3);
      if ((type === WALKING || type === RUNNING) && cycles !== null)
        events.steps.push({ ts, type, cycles });
      break;
    }
    case FIT_MSG.monitoringHr: {
      const bpm = v(1) ?? v(0);
      if (bpm !== null) events.restingHr.push({ ts, bpm });
      break;
    }
    case FIT_MSG.weightScale: {
      const w = v(0);
      if (w !== null && w !== 0xfffe) events.weight.push({ ts, kg: w / 100 });
      break;
    }
    case FIT_MSG.sleepLevel: {
      const level = v(0);
      if (level !== null) events.sleep.push({ ts, level });
      break;
    }
  }
}

// Reads one .FIT file into events. Returns an error text, or null when the whole file was read.
// A cut-off file keeps the events read before the cut.
export function readFitEvents(bytes: Uint8Array, events: FitEvents): string | null {
  if (bytes.length < 12) return "too short";
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u8 = (at: number) => view.getUint8(at);
  const headerSize = u8(0);
  if ((headerSize !== 12 && headerSize !== 14) || bytes.length < headerSize) return "bad header";
  if (String.fromCharCode(u8(8), u8(9), u8(10), u8(11)) !== ".FIT") return "not a .FIT file";
  const end = Math.min(bytes.length, headerSize + view.getUint32(4, true));
  const defs = new Map<number, Def>();
  let pos = headerSize,
    last = 0;
  const fits = (n: number) => pos + n <= end;
  const readData = (def: Def): Values | null => {
    const total = def.fields.reduce((sum, f) => sum + f.size, 0) + def.devBytes;
    if (!fits(total)) return null;
    const values: Values = new Map();
    for (const f of def.fields) {
      values.set(f.num, readValue(view, pos, f, def.little));
      pos += f.size;
    }
    pos += def.devBytes;
    return values;
  };
  while (pos < end) {
    const header = u8(pos++);
    if (header & 0x80) {
      // compressed timestamp header: 5-bit offset from the last full timestamp
      const def = defs.get((header >> 5) & 3);
      if (!def) return "corrupt";
      const offset = header & 0x1f;
      let ts = last - (last % 32) + offset;
      if (offset < last % 32) ts += 32;
      const values = readData(def);
      if (!values) return "cut off";
      last = ts;
      handle(events, def.global, values, ts);
      continue;
    }
    if (header & 0x40) {
      // definition message
      if (!fits(5)) return "cut off";
      const little = u8(pos + 1) === 0;
      const global = view.getUint16(pos + 2, little);
      const count = u8(pos + 4);
      pos += 5;
      if (!fits(count * 3)) return "cut off";
      const fields: Field[] = [];
      for (let i = 0; i < count; i++)
        fields.push({ num: u8(pos + i * 3), size: u8(pos + i * 3 + 1), base: u8(pos + i * 3 + 2) });
      pos += count * 3;
      let devBytes = 0;
      if (header & 0x20) {
        if (!fits(1)) return "cut off";
        const devCount = u8(pos++);
        if (!fits(devCount * 3)) return "cut off";
        for (let i = 0; i < devCount; i++) devBytes += u8(pos + i * 3 + 1);
        pos += devCount * 3;
      }
      defs.set(header & 0x0f, { global, little, fields, devBytes });
      continue;
    }
    const def = defs.get(header & 0x0f);
    if (!def) return "corrupt";
    const values = readData(def);
    if (!values) return "cut off";
    let ts = values.get(253) ?? null;
    const t16 = def.global === FIT_MSG.monitoring ? (values.get(26) ?? null) : null;
    if (ts === null && t16 !== null && last > 0) ts = last + ((t16 - (last & 0xffff)) & 0xffff);
    if (ts === null) ts = last > 0 ? last : null;
    if (ts === null) continue;
    last = ts;
    handle(events, def.global, values, ts);
  }
  return null;
}

// Events -> one summary line per local day.
export function fitEventsToDays(events: FitEvents, fallbackOffsetSeconds = 0): HealthDay[] {
  const offset = events.offsets[0] ?? fallbackOffsetSeconds;
  const dayOf = (ts: number) =>
    new Date((ts + FIT_EPOCH_OFFSET + offset) * 1000).toISOString().slice(0, 10);
  const byDay = new Map<string, HealthDay>();
  const day = (date: string) => {
    const d = byDay.get(date) ?? {
      date,
      steps: null,
      sleepMinutes: null,
      restingHr: null,
      weightKg: null,
    };
    byDay.set(date, d);
    return d;
  };

  // Step counters are cumulative per activity type and reset each day: keep the highest per type, then add types.
  const steps = new Map<string, Map<number, number>>();
  for (const s of events.steps) {
    const date = dayOf(s.ts);
    const types = steps.get(date) ?? new Map<number, number>();
    types.set(s.type, Math.max(types.get(s.type) ?? 0, s.cycles));
    steps.set(date, types);
  }
  for (const [date, types] of steps)
    day(date).steps = [...types.values()].reduce((a, b) => a + b, 0);

  const latest = <T extends { ts: number }>(list: T[], set: (d: HealthDay, item: T) => void) => {
    const keep = new Map<string, T>();
    for (const item of list) {
      const date = dayOf(item.ts);
      const old = keep.get(date);
      if (!old || item.ts >= old.ts) keep.set(date, item);
    }
    for (const [date, item] of keep) set(day(date), item);
  };
  latest(events.restingHr, (d, h) => {
    d.restingHr = h.bpm;
  });
  latest(events.weight, (d, w) => {
    d.weightKg = Math.round(w.kg * 10) / 10;
  });

  // Sleep: each asleep level lasts until the next level change. Counted on the day you wake up.
  const sleep = [...events.sleep].sort((a, b) => a.ts - b.ts);
  const sleepSeconds = new Map<string, number>();
  for (const [i, current] of sleep.entries()) {
    const next = sleep[i + 1];
    if (!next) break;
    const gap = next.ts - current.ts;
    if (!ASLEEP.has(current.level) || gap <= 0 || gap > SLEEP_SEGMENT_MAX_S) continue;
    const date = dayOf(next.ts);
    sleepSeconds.set(date, (sleepSeconds.get(date) ?? 0) + gap);
  }
  for (const [date, seconds] of sleepSeconds) day(date).sleepMinutes = Math.round(seconds / 60);

  const out: HealthDay[] = [];
  for (const d of byDay.values()) {
    // Drop a single value that is out of range instead of the whole day.
    const clean: HealthDay = { ...d };
    for (const key of ["steps", "sleepMinutes", "restingHr", "weightKg"] as const) {
      if (
        clean[key] !== null &&
        !healthDay.safeParse({ ...blankDay(d.date), [key]: clean[key] }).success
      )
        clean[key] = null;
    }
    const ok = healthDay.safeParse(clean);
    if (
      ok.success &&
      (ok.data.steps !== null ||
        ok.data.sleepMinutes !== null ||
        ok.data.restingHr !== null ||
        ok.data.weightKg !== null)
    )
      out.push(ok.data);
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).slice(-MAX_DAYS);
}
const blankDay = (date: string): HealthDay => ({
  date,
  steps: null,
  sleepMinutes: null,
  restingHr: null,
  weightKg: null,
});

export function parseFitFiles(files: Uint8Array[], fallbackOffsetSeconds = 0): ParseResult {
  if (!files.length) return { days: [], skipped: 0, error: "No .FIT files were found." };
  const events = emptyFitEvents();
  let bad = 0;
  for (const file of files) if (readFitEvents(file, events)) bad++;
  if (bad === files.length)
    return { days: [], skipped: bad, error: "These files could not be read as Garmin .FIT files." };
  return { days: fitEventsToDays(events, fallbackOffsetSeconds), skipped: bad };
}
