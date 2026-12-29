import { expect, test } from "bun:test";
import {
  bands,
  channels,
  initial,
  rests,
  restDays,
  streak,
  validSettings,
  workDay,
  type Rule,
} from "../../apps/web/lib/quiet";
import { calendar, shift } from "../../apps/web/lib/insforge/flow/dates";
import {
  CalculationMethod,
  Coordinates,
  PrayerTimes,
} from "../../apps/web/lib/adhan";
import { reach } from "../../apps/web/lib/server/ops/flow/reach";
const zone = "America/New_York",
  cal = calendar(zone);
const friday: Rule = {
  zone,
  start: "2026-03-06T16:00",
  end: "2026-03-07T17:30",
  name: "Rest",
  weekly: true,
  quiet: [...channels],
  stop: "15:30",
};
const from = cal.at("2026-03-06"),
  to = cal.at("2026-03-16");
test("a touching holiday and an overlapping pause make one, with separate channels", () => {
  const holiday = {
    ...friday,
    name: "Away",
    start: "2026-03-07T17:30",
    end: "2026-03-09T17:30",
    weekly: false,
    stop: "",
    quiet: ["Habits"],
  } satisfies Rule;
  const extra = {
    ...friday,
    name: "Pause",
    start: "2026-03-06T16:05",
    end: "2026-03-06T16:15",
    weekly: false,
  };
  const rules = [holiday, extra, friday];
  expect(bands(rules, from, to)).toHaveLength(2);
  expect(bands(rules, from, to)[0].end).toBe(cal.at("2026-03-09", "17:30"));
  expect(bands(rules, from, to, "Reminders")[0].end).toBe(
    cal.at("2026-03-07", "17:30"),
  );
});
test("weekly clocks survive summer time, a flight and reconnect", () => {
  const [first, second] = bands([friday], from, to);
  expect(second.start - first.start).toBe(167 * 3600000);
  expect(calendar("Europe/London").time(second.start)).toBe("20:00");
  expect(
    bands([friday], second.start + 1, second.start + 2, "Morning message"),
  ).toEqual([second]);
  expect(bands([friday], second.end, second.end + 1)).toEqual([]);
  expect(
    bands([friday], first.start - 30 * 60000, first.start, undefined, true),
  ).toHaveLength(1);
});
test("five short windows every day, thirty dawn to sunset dates", () => {
  const rules: Rule[] = [],
    sun: Rule[] = [];
  for (let i = 0; i < 30; i++) {
    const day = shift("2026-03-01", i);
    const p = new PrayerTimes(
      new Coordinates(40.71, -74.01),
      new Date(day + "T12:00"),
      CalculationMethod.MuslimWorldLeague(),
    );
    const at = (d: Date) => day + "T" + cal.time(+d);
    sun.push({
      ...friday,
      start: at(p.fajr),
      end: at(p.sunset),
      weekly: false,
      stop: "",
    });
    for (const d of [p.fajr, p.dhuhr, p.asr, p.maghrib, p.isha])
      rules.push({
        ...friday,
        start: at(d),
        end: at(new Date(+d + 600000)),
        weekly: false,
        stop: "",
      });
  }
  const lo = cal.at("2026-03-01"),
    hi = cal.at("2026-04-01");
  expect(validSettings({ ...initial, rules })).toBe(true);
  expect(bands(rules, lo, hi)).toHaveLength(150);
  expect(bands(sun, lo, hi)).toHaveLength(30);
  const settings = { ...initial, rules };
  expect(rests(settings, "2026-03-15", cal)).toBe(false);
  expect(restDays(settings, "2026-03-30", cal).size).toBe(0);
});
test("rest days neither add to nor break a run, and Monday ends Tuesday at eight", () => {
  const settings = { ...initial, rules: [friday], edge: "08:00" };
  expect(
    streak(
      ["2026-03-08", "2026-03-07", "2026-03-06", "2026-03-05"].map(
        (day, i) => ({ rest: rests(settings, day, cal), done: i !== 1 }),
      ),
    ),
  ).toBe(2);
  expect(workDay(cal, cal.at("2026-03-10", "07:59"), settings.edge)).toBe(
    "2026-03-09",
  );
  expect(workDay(cal, cal.at("2026-03-10", "08:00"), settings.edge)).toBe(
    "2026-03-10",
  );
});
test("bad dates, zones, stop hours and empty choices stay unsaved", () => {
  for (const patch of [
    { start: "2026-02-31T12:00" },
    { zone: "Unknown" },
    { stop: "16:01" },
    { quiet: [] },
    { end: "2026-03-06T16:00" },
  ])
    expect(
      validSettings({ ...initial, rules: [{ ...friday, ...patch }] }),
    ).toBe(false);
});
test("the session owner guards both operations before database access", async () => {
  let calls = 0;
  for (const op of ["quiet_read", "quiet_save"]) {
    await expect(
      reach({
        op,
        u: "River",
        input: { owner: "Brook", settings: initial },
        db: async () => {
          calls++;
          return {};
        },
      }),
    ).rejects.toBeDefined();
  }
  expect(calls).toBe(0);
});
