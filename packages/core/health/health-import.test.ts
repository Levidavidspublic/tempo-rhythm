import { describe, expect, it } from "bun:test";
import {
  APPLE_XML_MAX_BYTES,
  parseAppleHealthXml,
  parseHealthCsv,
  sizeProblem,
} from "./health-import";

const CSV =
  "Date,Steps,Sleep_Minutes,Resting_HR,Weight_KG\n2026-12-18,8000,420,58,72.4\n2026-12-19,10500,,60,\nnot-a-date,1,1,1,1\n2026-12-20,abc,400,,\n2026-12-19,,390,,\n";

const XML = `<?xml version="1.0"?><HealthData locale="en_US">
<Record type="HKQuantityTypeIdentifierStepCount" sourceName="Phone" unit="count" startDate="2026-12-18 08:00:00 +0200" endDate="2026-12-18 08:10:00 +0200" value="3000"/>
<Record type="HKQuantityTypeIdentifierStepCount" sourceName="Phone" unit="count" startDate="2026-12-18 18:00:00 +0200" endDate="2026-12-18 18:10:00 +0200" value="2000"/>
<Record type="HKQuantityTypeIdentifierStepCount" sourceName="Watch" unit="count" startDate="2026-12-18 08:00:00 +0200" endDate="2026-12-18 08:10:00 +0200" value="4500"/>
<Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" startDate="2026-12-17 23:00:00 +0200" endDate="2026-12-18 03:00:00 +0200" value="HKCategoryValueSleepAnalysisAsleepCore"/>
<Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" startDate="2026-12-18 03:00:00 +0200" endDate="2026-12-18 06:30:00 +0200" value="HKCategoryValueSleepAnalysisAsleepDeep"/>
<Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" startDate="2026-12-17 22:30:00 +0200" endDate="2026-12-18 07:00:00 +0200" value="HKCategoryValueSleepAnalysisInBed"/>
<Record type="HKQuantityTypeIdentifierRestingHeartRate" sourceName="Watch" unit="count/min" startDate="2026-12-18 09:00:00 +0200" endDate="2026-12-18 09:00:00 +0200" value="57"/>
<Record type="HKQuantityTypeIdentifierRestingHeartRate" sourceName="Watch" unit="count/min" startDate="2026-12-18 21:00:00 +0200" endDate="2026-12-18 21:00:00 +0200" value="60"/>
<Record type="HKQuantityTypeIdentifierBodyMass" sourceName="Scale" unit="lb" startDate="2026-12-18 07:00:00 +0200" endDate="2026-12-18 07:00:00 +0200" value="160"/>
<Record type="HKQuantityTypeIdentifierHeartRate" sourceName="Watch" unit="count/min" startDate="2026-12-18 09:00:00 +0200" endDate="2026-12-18 09:00:00 +0200" value="120"/>
</HealthData>`;

describe("Health data parsers", () => {
  it("CSV fixture gives correct daily rows", () => {
    const result = parseHealthCsv(CSV);
    expect(result.error).toBeUndefined();
    expect(result.days).toEqual([
      { date: "2026-12-18", steps: 8000, sleepMinutes: 420, restingHr: 58, weightKg: 72.4 },
      { date: "2026-12-19", steps: 10500, sleepMinutes: 390, restingHr: 60, weightKg: null },
    ]);
    expect(result.skipped).toBe(2);
    expect(parseHealthCsv("when,steps\n2026-12-18,1").error).toContain("date");
    expect(parseHealthCsv("date,mood\n2026-12-18,1").error).toContain("at least one column");
  });

  it("Apple Health XML: one source per day (no double count), asleep only, pounds to kg", () => {
    const result = parseAppleHealthXml(XML);
    expect(result.days).toEqual([
      { date: "2026-12-18", steps: 5000, sleepMinutes: 450, restingHr: 59, weightKg: 72.6 },
    ]);
    expect(parseAppleHealthXml("<html></html>").error).toContain("Apple Health");
  });

  it("caps the size of each kind of file", () => {
    expect(sizeProblem("apple", APPLE_XML_MAX_BYTES)).toBeNull();
    expect(sizeProblem("apple", APPLE_XML_MAX_BYTES + 1)).toContain("50 MB");
    expect(sizeProblem("csv", 6 * 1024 * 1024)).toContain("5 MB");
  });
});
