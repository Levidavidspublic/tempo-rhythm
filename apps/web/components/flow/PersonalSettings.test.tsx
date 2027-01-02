import { inside } from "./WorkHours";
import { expect, test } from "bun:test";
import { dialMessage } from "@/lib/ai/coach-dial";
import { calendar, week } from "@/lib/insforge/flow/dates";
import { practice } from "@/lib/insforge/flow/practice";
import { uuid } from "@/lib/insforge/flow/contract";
import { colour, displayChoices, matches, prepareSound, type Preferences } from "./settingChoices";

const device = {
  theme: "dark",
  largeText: false,
  readingMode: false,
  reducedMotion: false,
} as const;

async function reload(change: Preferences) {
  const { client, account } = practice();
  const uid = account.user.id;
  const id = await client.create(uid, "user_preferences", {});
  await client.update(uid, "user_preferences", id, change);
  const [row] = await client.list(uid, "user_preferences");
  expect(row).toMatchObject(change);
  await expect(client.list(uuid(), "user_preferences")).rejects.toMatchObject({
    code: "forbidden",
  });
  return row;
}

for (const theme of ["system", "dark", "light", "warm"] as const) {
  test(`reloaded ${theme} overrides the other device`, async () => {
    const display = displayChoices(await reload(colour(theme)), {
      ...device,
      theme: theme === "dark" ? "light" : "dark",
    });
    expect(display.theme).toBe(theme === "warm" ? "light" : theme);
    expect(Object.hasOwn(display.style, "--tp-ground")).toBe(theme === "warm");
  });
}

test("larger text and less motion override the defaults independently", async () => {
  expect(displayChoices(await reload({ largerType: true }), device)).toMatchObject({
    largeText: true,
    reducedMotion: false,
  });
  expect(displayChoices(await reload({ lessMotion: true }), device)).toMatchObject({
    largeText: false,
    reducedMotion: true,
  });
});

test("reading font can keep ordinary spacing and extra spacing can keep ordinary letters", async () => {
  const font = displayChoices(await reload({ friendlyLetters: true, extraSpacing: false }), device);
  expect(font.readingMode).toBe(true);
  expect(font.style.wordSpacing).toBe("normal");
  const spacing = displayChoices(await reload({ extraSpacing: true }), device);
  expect(spacing.readingMode).toBe(false);
  expect(spacing.style.wordSpacing).toBe("0.14em");
});

test("device fallback respects an explicit off", async () => {
  const local = { ...device, readingMode: true };
  expect(displayChoices({ friendlyLetters: null }, local).readingMode).toBe(true);
  expect(displayChoices(await reload({ friendlyLetters: false }), local).readingMode).toBe(false);
});

test("sound off does not request audio", async () => {
  const prefs = await reload({ saveSound: false });
  expect(prepareSound(!!prefs.saveSound)).toBeUndefined();
});

test("saved time zone changes the date near midnight", async () => {
  const prefs = await reload({ timeZone: "America/New_York" });
  expect(calendar(prefs.timeZone ?? "UTC").date(Date.UTC(2026, 5, 2, 1))).toBe("2026-06-01");
});

test("coach uses the saved intensity", async () => {
  const { client, account } = practice();
  const uid = account.user.id;
  await client.create(uid, "coach_settings", { id: uuid(), dial: 2 });
  const [row] = await client.list(uid, "coach_settings");
  expect(dialMessage(row.dial ?? 5)).toContain("2 / 10");
});

test("search combines words from the heading and description", () => {
  expect(matches("  HOURS morning ", "Reminders and quiet hours", "Morning plan")).toBe(true);
  expect(matches("morning", "My connections")).toBe(false);
});

test("the saved first day changes the visible week", async () => {
  const prefs = await reload({ weekStartsOn: 6 });
  expect(week("2026-06-02", prefs.weekStartsOn)).toBe("2026-05-30");
});


test("an overnight shift covers both sides of midnight and stops at its boundary", () => {
  const night = { start: "22:00", end: "06:00" };
  expect(inside(night, { start: "21:45", end: "22:00" })).toBe(false);
  expect(inside(night, { start: "23:55", end: "00:15" })).toBe(true);
  expect(inside(night, { start: "05:45", end: "06:15" })).toBe(true);
  expect(inside(night, { start: "06:00", end: "10:00" })).toBe(false);
});
