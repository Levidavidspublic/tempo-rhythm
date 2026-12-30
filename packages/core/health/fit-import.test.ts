import { describe, expect, it } from "bun:test";
import {
  emptyFitEvents,
  FIT_EPOCH_OFFSET,
  FIT_MSG,
  fitEventsToDays,
  parseFitFiles,
  readFitEvents,
} from "./fit-import";

// A tiny FIT writer, only for these tests. Field = [number, size, base type].
type F = [number, number, number];
class FitWriter {
  private out: number[] = [];
  private defs = new Map<number, { fields: F[]; big: boolean; dev: number }>();
  def(local: number, global: number, fields: F[], opts: { big?: boolean; devBytes?: number } = {}) {
    const big = !!opts.big,
      dev = opts.devBytes ?? 0;
    this.out.push(0x40 | local | (dev ? 0x20 : 0), 0, big ? 1 : 0);
    this.out.push(...(big ? [global >> 8, global & 0xff] : [global & 0xff, global >> 8]));
    this.out.push(fields.length);
    for (const f of fields) this.out.push(...f);
    if (dev) this.out.push(1, 0, dev, 0);
    this.defs.set(local, { fields, big, dev });
    return this;
  }
  private values(local: number, values: number[]) {
    const def = this.defs.get(local)!;
    def.fields.forEach((f, i) => {
      const v = (values[i] ?? 0) >>> 0;
      const bytes: number[] = [];
      for (let b = 0; b < f[1]; b++) bytes.push((v >>> (8 * b)) & 0xff);
      this.out.push(...(def.big ? bytes.reverse() : bytes));
    });
    for (let b = 0; b < def.dev; b++) this.out.push(0xaa);
  }
  data(local: number, values: number[]) {
    this.out.push(local);
    this.values(local, values);
    return this;
  }
  compressed(local: number, offset: number, values: number[]) {
    this.out.push(0x80 | (local << 5) | (offset & 0x1f));
    this.values(local, values);
    return this;
  }
  build(cutAt?: number) {
    const body = cutAt === undefined ? this.out : this.out.slice(0, cutAt);
    const size = this.out.length;
    const header = [
      14,
      0x20,
      0x08,
      0x08,
      size & 0xff,
      (size >> 8) & 0xff,
      (size >> 16) & 0xff,
      (size >>> 24) & 0xff,
      0x2e,
      0x46,
      0x49,
      0x54,
      0,
      0,
    ];
    return new Uint8Array([...header, ...body, 0, 0]);
  }
}

const U32 = 0x86,
  U16 = 0x84,
  U8 = 0x02,
  ENUM = 0x00;
const fitTime = (iso: string) => Date.parse(iso) / 1000 - FIT_EPOCH_OFFSET;
const TWO_HOURS = 7200;

function monitoringFile(entries: [string, number, number][], offset = TWO_HOURS) {
  const first = fitTime(entries[0]?.[0] ?? "");
  const w = new FitWriter()
    .def(0, FIT_MSG.monitoringInfo, [
      [253, 4, U32],
      [0, 4, U32],
    ])
    .data(0, [first, first + offset])
    .def(1, FIT_MSG.monitoring, [
      [253, 4, U32],
      [5, 1, ENUM],
      [3, 4, U32],
    ]);
  for (const [iso, type, cycles] of entries) w.data(1, [fitTime(iso), type, cycles]);
  return w.build();
}

describe("Garmin .FIT import", () => {
  it("refuses a file that is not FIT", () => {
    const result = parseFitFiles([
      new TextEncoder().encode("hello, this is not a fit file at all"),
    ]);
    expect(result.error).toContain("could not be read");
    expect(result.days).toEqual([]);
  });

  it("adds walking and running steps per local day, using the file's own time zone", () => {
    const file = monitoringFile([
      ["2026-12-19T08:00:00Z", 6, 1000],
      ["2026-12-19T10:00:00Z", 6, 3000],
      ["2026-12-19T11:00:00Z", 1, 500],
      ["2026-12-19T15:00:00Z", 8, 99999], // sedentary cycles are not steps
      ["2026-12-19T23:30:00Z", 6, 200], // 01:30 local on 20 Dec
    ]);
    const result = parseFitFiles([file]);
    expect(result.error).toBeUndefined();
    expect(result.days).toEqual([
      { date: "2026-12-19", steps: 3500, sleepMinutes: null, restingHr: null, weightKg: null },
      { date: "2026-12-20", steps: 200, sleepMinutes: null, restingHr: null, weightKg: null },
    ]);
  });

  it("uses the device time zone only when the file has none", () => {
    const file = new FitWriter()
      .def(1, FIT_MSG.monitoring, [
        [253, 4, U32],
        [5, 1, ENUM],
        [3, 4, U32],
      ])
      .data(1, [fitTime("2026-12-19T23:30:00Z"), 6, 700])
      .build();
    expect(parseFitFiles([file], 0).days[0]?.date).toBe("2026-12-19");
    expect(parseFitFiles([file], TWO_HOURS).days[0]?.date).toBe("2026-12-20");
  });

  it("reads timestamp_16 monitoring rows and compressed timestamp headers", () => {
    const base = fitTime("2026-12-19T08:00:00Z");
    const file = new FitWriter()
      .def(0, FIT_MSG.monitoringInfo, [
        [253, 4, U32],
        [0, 4, U32],
      ])
      .data(0, [base, base + TWO_HOURS])
      .def(2, FIT_MSG.monitoring, [
        [26, 2, U16],
        [5, 1, ENUM],
        [3, 4, U32],
      ])
      .data(2, [(base + 600) & 0xffff, 6, 4000])
      .def(3, FIT_MSG.monitoringHr, [[1, 1, U8]])
      .compressed(3, (base + 600 + 5) % 32, [57])
      .build();
    const events = emptyFitEvents();
    expect(readFitEvents(file, events)).toBeNull();
    expect(events.steps).toEqual([{ ts: base + 600, type: 6, cycles: 4000 }]);
    expect(events.restingHr).toEqual([{ ts: base + 605, bpm: 57 }]);
    expect(fitEventsToDays(events)).toEqual([
      { date: "2026-12-19", steps: 4000, sleepMinutes: null, restingHr: 57, weightKg: null },
    ]);
  });

  it("reads weight from a big-endian definition and skips invalid values", () => {
    const file = new FitWriter()
      .def(
        0,
        FIT_MSG.weightScale,
        [
          [253, 4, U32],
          [0, 2, U16],
        ],
        { big: true }
      )
      .data(0, [fitTime("2026-12-18T06:00:00Z"), 7240])
      .data(0, [fitTime("2026-12-18T07:00:00Z"), 0xffff])
      .data(0, [fitTime("2026-12-17T06:00:00Z"), 0xfffe])
      .build();
    expect(parseFitFiles([file], 0).days).toEqual([
      { date: "2026-12-18", steps: null, sleepMinutes: null, restingHr: null, weightKg: 72.4 },
    ]);
  });

  it("counts light, deep and REM sleep on the day you wake up", () => {
    const file = new FitWriter()
      .def(0, FIT_MSG.monitoringInfo, [
        [253, 4, U32],
        [0, 4, U32],
      ])
      .data(0, [fitTime("2026-12-19T19:00:00Z"), fitTime("2026-12-19T19:00:00Z") + TWO_HOURS])
      .def(1, FIT_MSG.sleepLevel, [
        [253, 4, U32],
        [0, 1, ENUM],
      ])
      .data(1, [fitTime("2026-12-19T20:00:00Z"), 2]) // 22:00 local, light
      .data(1, [fitTime("2026-12-19T22:00:00Z"), 3]) // 00:00 local, deep
      .data(1, [fitTime("2026-12-20T00:00:00Z"), 1]) // 02:00 awake
      .data(1, [fitTime("2026-12-20T00:30:00Z"), 4]) // 02:30 rem
      .data(1, [fitTime("2026-12-20T04:30:00Z"), 1]) // 06:30 awake
      .build();
    expect(parseFitFiles([file]).days).toEqual([
      { date: "2026-12-20", steps: null, sleepMinutes: 480, restingHr: null, weightKg: null },
    ]);
  });

  it("skips developer fields", () => {
    const file = new FitWriter()
      .def(
        0,
        FIT_MSG.monitoringHr,
        [
          [253, 4, U32],
          [1, 1, U8],
        ],
        { devBytes: 4 }
      )
      .data(0, [fitTime("2026-12-19T09:00:00Z"), 61])
      .data(0, [fitTime("2026-12-19T10:00:00Z"), 59])
      .build();
    expect(parseFitFiles([file], 0).days[0]?.restingHr).toBe(59);
  });

  it("keeps the highest step count when two files cover the same day, and counts bad files", () => {
    const a = monitoringFile([["2026-12-19T08:00:00Z", 6, 3000]]);
    const b = monitoringFile([["2026-12-19T12:00:00Z", 6, 5000]]);
    const result = parseFitFiles([a, b, new Uint8Array([1, 2, 3])]);
    expect(result.days.map((d) => d.steps)).toEqual([5000]);
    expect(result.skipped).toBe(1);
  });

  it("keeps what was read before a cut-off", () => {
    const full = new FitWriter()
      .def(1, FIT_MSG.monitoring, [
        [253, 4, U32],
        [5, 1, ENUM],
        [3, 4, U32],
      ])
      .data(1, [fitTime("2026-12-19T08:00:00Z"), 6, 800])
      .data(1, [fitTime("2026-12-19T09:00:00Z"), 6, 900]);
    const cut = full.build(9 + 3 * 3 + 10 + 4); // definition + first row + part of the second
    const events = emptyFitEvents();
    expect(readFitEvents(cut, events)).toBe("cut off");
    expect(events.steps.length).toBe(1);
  });

  it("drops an out-of-range value but keeps the rest of the day", () => {
    const events = emptyFitEvents();
    events.steps.push({ ts: fitTime("2026-12-19T08:00:00Z"), type: 6, cycles: 900000 });
    events.restingHr.push({ ts: fitTime("2026-12-19T08:00:00Z"), bpm: 55 });
    expect(fitEventsToDays(events)).toEqual([
      { date: "2026-12-19", steps: null, sleepMinutes: null, restingHr: 55, weightKg: null },
    ]);
  });
});
