import { z } from "zod";

// Health data import. The raw file is read and summed on the device; nothing here uses the network.
// Output is one summary per day: steps, sleep, resting heart rate, weight.

export const APPLE_XML_MAX_BYTES = 50 * 1024 * 1024;
export const CSV_MAX_BYTES = 5 * 1024 * 1024;
export const MAX_DAYS = 3660;

export const FIT_FILE_MAX_BYTES = 50 * 1024 * 1024;

export const healthSources = ["csv", "apple", "fit"] as const;
export type HealthSource = (typeof healthSources)[number];

export const healthDay = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    steps: z.number().int().min(0).max(200000).nullable(),
    sleepMinutes: z.number().int().min(0).max(1440).nullable(),
    restingHr: z.number().int().min(20).max(250).nullable(),
    weightKg: z.number().min(20).max(400).nullable(),
  })
  .strict();
export type HealthDay = z.output<typeof healthDay>;
export type ParseResult = { days: HealthDay[]; skipped: number; error?: string };

export function sizeProblem(kind: HealthSource, bytes: number) {
  const max =
    kind === "apple" ? APPLE_XML_MAX_BYTES : kind === "fit" ? FIT_FILE_MAX_BYTES : CSV_MAX_BYTES;
  return bytes > max
    ? "This file is too big. The limit is " + Math.round(max / 1024 / 1024) + " MB."
    : null;
}

const validDate = (value: string) => {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  if (!m) return null;
  const time = Date.parse(m[1] + "T12:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === m[1] ? m[1] : null;
};

function sorted(map: Map<string, HealthDay>): HealthDay[] {
  return [...map.values()]
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .slice(-MAX_DAYS);
}
const blank = (date: string): HealthDay => ({
  date,
  steps: null,
  sleepMinutes: null,
  restingHr: null,
  weightKg: null,
});
const hasValue = (d: HealthDay) =>
  d.steps !== null || d.sleepMinutes !== null || d.restingHr !== null || d.weightKg !== null;

// CSV with a header row: date, steps, sleep_minutes, resting_hr, weight_kg (any order, any case).
export function parseHealthCsv(text: string): ParseResult {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "");
  if (!lines.length) return { days: [], skipped: 0, error: "The file is empty." };
  const cells = (line: string) =>
    line.split(",").map((cell) =>
      cell
        .trim()
        .replace(/^"(.*)"$/, "$1")
        .trim()
    );
  const header = cells(lines[0] ?? "").map((h) => h.toLowerCase());
  const at = (name: string) => header.indexOf(name);
  const either = (...names: string[]) => names.map(at).find((index) => index >= 0) ?? -1;
  // "sleep" or "sleep_hours" columns are in hours; they become minutes.
  const sleepHours = at("sleep_minutes") < 0 ? either("sleep_hours", "sleep") : -1;
  const columns = {
    date: at("date"),
    steps: at("steps"),
    sleepMinutes: at("sleep_minutes"),
    restingHr: either("resting_hr", "resting_heart_rate"),
    weightKg: either("weight_kg", "weight"),
  };
  if (columns.date < 0)
    return { days: [], skipped: 0, error: 'The first row needs a "date" column.' };
  if (
    columns.steps < 0 &&
    columns.sleepMinutes < 0 &&
    sleepHours < 0 &&
    columns.restingHr < 0 &&
    columns.weightKg < 0
  )
    return {
      days: [],
      skipped: 0,
      error: "Add at least one column: steps, sleep_minutes, resting_hr or weight_kg.",
    };
  const byDay = new Map<string, HealthDay>();
  let skipped = 0;
  for (const line of lines.slice(1)) {
    const row = cells(line);
    const date = validDate(row[columns.date] ?? "");
    if (!date) {
      skipped++;
      continue;
    }
    const read = (index: number, integer: boolean) => {
      if (index < 0) return null;
      const raw = (row[index] ?? "").trim();
      if (raw === "") return null;
      const value = Number(raw);
      if (!Number.isFinite(value)) return undefined;
      return integer ? Math.round(value) : Math.round(value * 10) / 10;
    };
    const hours = read(sleepHours, false);
    const candidate = {
      date,
      steps: read(columns.steps, true),
      sleepMinutes:
        sleepHours < 0
          ? read(columns.sleepMinutes, true)
          : typeof hours === "number"
            ? Math.round(hours * 60)
            : hours,
      restingHr: read(columns.restingHr, true),
      weightKg: read(columns.weightKg, false),
    };
    const checked = healthDay.safeParse(candidate);
    if (!checked.success || !hasValue(checked.data)) {
      skipped++;
      continue;
    }
    const previous = byDay.get(date) ?? blank(date);
    byDay.set(date, {
      date,
      steps: checked.data.steps ?? previous.steps,
      sleepMinutes: checked.data.sleepMinutes ?? previous.sleepMinutes,
      restingHr: checked.data.restingHr ?? previous.restingHr,
      weightKg: checked.data.weightKg ?? previous.weightKg,
    });
  }
  return { days: sorted(byDay), skipped };
}

// Apple Health "2024-01-01 23:10:00 +0200" -> epoch ms. The local day is the first 10 characters.
function appleTime(value: string) {
  const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) ([+-]\d{2})(\d{2})$/.exec(value.trim());
  return m ? Date.parse(m[1] + "T" + m[2] + m[3] + ":" + m[4]) : NaN;
}
const ASLEEP = new Set([
  "HKCategoryValueSleepAnalysisAsleep",
  "HKCategoryValueSleepAnalysisAsleepUnspecified",
  "HKCategoryValueSleepAnalysisAsleepCore",
  "HKCategoryValueSleepAnalysisAsleepDeep",
  "HKCategoryValueSleepAnalysisAsleepREM",
]);

// Apple Health export.xml. Only steps, sleep, resting heart rate and body mass are read.
// Phone and watch both count steps and sleep, so per day the single source with the largest total is kept (no double count).
export function parseAppleHealthXml(text: string): ParseResult {
  if (!/<HealthData\b/.test(text))
    return { days: [], skipped: 0, error: "This is not an Apple Health export.xml file." };
  const perSource = {
    steps: new Map<string, Map<string, number>>(),
    sleep: new Map<string, Map<string, number>>(),
  };
  const heart = new Map<string, { sum: number; n: number }>();
  const weight = new Map<string, { at: number; kg: number }>();
  let skipped = 0;
  const add = (
    store: Map<string, Map<string, number>>,
    day: string,
    source: string,
    value: number
  ) => {
    const sources = store.get(day) ?? new Map<string, number>();
    sources.set(source, (sources.get(source) ?? 0) + value);
    store.set(day, sources);
  };
  const record = /<Record\b([^>]*?)\/?>/g;
  const attribute = /(\w+)="([^"]*)"/g;
  for (const match of text.matchAll(record)) {
    const attrs: Record<string, string> = {};
    for (const [, name = "", value = ""] of (match[1] ?? "").matchAll(attribute))
      attrs[name] = value;
    const type = attrs.type;
    if (
      type !== "HKQuantityTypeIdentifierStepCount" &&
      type !== "HKCategoryTypeIdentifierSleepAnalysis" &&
      type !== "HKQuantityTypeIdentifierRestingHeartRate" &&
      type !== "HKQuantityTypeIdentifierBodyMass"
    )
      continue;
    const start = appleTime(attrs.startDate ?? ""),
      end = appleTime(attrs.endDate ?? "");
    const startDay = validDate(attrs.startDate ?? ""),
      endDay = validDate(attrs.endDate ?? "");
    const source = attrs.sourceName ?? "unknown";
    if (!Number.isFinite(start) || !startDay) {
      skipped++;
      continue;
    }
    if (type === "HKCategoryTypeIdentifierSleepAnalysis") {
      if (!ASLEEP.has(attrs.value ?? "")) continue;
      if (!Number.isFinite(end) || !endDay || end <= start) {
        skipped++;
        continue;
      }
      add(perSource.sleep, endDay, source, (end - start) / 60000);
      continue;
    }
    const value = Number(attrs.value);
    if (!Number.isFinite(value) || value < 0) {
      skipped++;
      continue;
    }
    if (type === "HKQuantityTypeIdentifierStepCount") add(perSource.steps, startDay, source, value);
    else if (type === "HKQuantityTypeIdentifierRestingHeartRate") {
      const h = heart.get(startDay) ?? { sum: 0, n: 0 };
      h.sum += value;
      h.n++;
      heart.set(startDay, h);
    } else {
      const unit = (attrs.unit ?? "kg").toLowerCase();
      const kg = unit === "lb" ? value * 0.45359237 : unit === "kg" ? value : NaN;
      if (!Number.isFinite(kg)) {
        skipped++;
        continue;
      }
      const last = weight.get(startDay);
      if (!last || start >= last.at) weight.set(startDay, { at: start, kg });
    }
  }
  const largest = (sources: Map<string, number>) => Math.max(...sources.values());
  const byDay = new Map<string, HealthDay>();
  const day = (date: string) => {
    const d = byDay.get(date) ?? blank(date);
    byDay.set(date, d);
    return d;
  };
  for (const [date, sources] of perSource.steps) day(date).steps = Math.round(largest(sources));
  for (const [date, sources] of perSource.sleep)
    day(date).sleepMinutes = Math.round(largest(sources));
  for (const [date, h] of heart) day(date).restingHr = Math.round(h.sum / h.n);
  for (const [date, w] of weight) day(date).weightKg = Math.round(w.kg * 10) / 10;
  const checked = new Map<string, HealthDay>();
  for (const [date, d] of byDay) {
    const ok = healthDay.safeParse(d);
    if (ok.success && hasValue(ok.data)) checked.set(date, ok.data);
    else skipped++;
  }
  return { days: sorted(checked), skipped };
}
