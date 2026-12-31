import { expect, test } from "bun:test";
import { readStore, writeStore } from "../core/store";
import { mkdtempSync, mkdirSync, chmodSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expectOnlyThisPersonCanRead } from "./private-file";
test("writing settings repairs profile file permissions", () => {
  const dir =
    process.platform === "win32"
      ? mkdtempSync(join(tmpdir(), "tempo-profile-"))
      : mkdtempSync(
          join(
            mkdirSync(join(import.meta.dir, "../.local-tests"), { recursive: true }) ??
              join(import.meta.dir, "../.local-tests"),
            "profile-"
          )
        );
  const store = readStore(dir);
  writeStore(dir, store);
  const path = join(dir, "shell.json");
  chmodSync(path, 0o644);
  writeStore(dir, store);
  expectOnlyThisPersonCanRead(path);
});

test("reminder history survives restart and update, separates servers and people, and expires", async () => {
  const { reminderHistory } = await import("../core/store");
  const dir = mkdtempSync(join(tmpdir(), "tempo-notices-"));
  const now = Date.now();
  const first = reminderHistory(dir);
  const server = "http://localhost:3171";
  expect(first(server, "a", "one", now)).toBe(true);
  expect(first(server, "a", "two", now)).toBe(true);
  writeStore(dir, { ...readStore(dir), installVersion: "5.0.0" });
  const after = reminderHistory(dir);
  expect(after(server, "a", "one", now)).toBe(false);
  expect(after(server, "b", "one", now)).toBe(true);
  expect(after("http://localhost:3172", "a", "one", now)).toBe(true);
  expect(after(server, "a", "one", now)).toBe(false);
  expect(after(server, "a", "one", now + 60000)).toBe(true);
  const later = reminderHistory(dir, () => now + 31 * 86400000);
  expect(later(server, "a", "one", now)).toBe(true);
});

test("missing, broken and unwritable reminder history never prevents a notice", async () => {
  const { reminderHistory } = await import("../core/store");
  const dir = mkdtempSync(join(tmpdir(), "tempo-notices-"));
  const path = join(dir, "reminders.json");
  for (const bad of [undefined, "{", '[null,["invalid",0]]', '{}']) {
    if (bad) writeFileSync(path, bad);
    const record = reminderHistory(dir);
    expect(record("server", "person", "first", 1)).toBe(true);
    expect(record("server", "person", "first", 1)).toBe(false);
    expectOnlyThisPersonCanRead(path);
  }
  const readOnly = reminderHistory(path);
  expect(readOnly("server", "person", "second", 1)).toBe(true);
  expect(readOnly("server", "person", "second", 1)).toBe(false);
});

test("reminder history keeps only recent hashes and timestamps", async () => {
  const { reminderHistory } = await import("../core/store");
  const dir = mkdtempSync(join(tmpdir(), "tempo-notices-"));
  const path = join(dir, "reminders.json");
  const recent = Date.now();
  writeFileSync(path, JSON.stringify(Array.from({ length: 1024 }, (_, index) =>
    [index.toString(16).padStart(64, "0"), recent])));
  expect(reminderHistory(dir)("server", "person", "third", 2)).toBe(true);
  const data = JSON.parse(readFileSync(path, "utf8"));
  expect(data).toHaveLength(1024);
  expect(data[0][0]).toBe("1".padStart(64, "0"));
  expect(data.at(-1)).toEqual([expect.stringMatching(/^[0-9a-f]{64}$/), expect.any(Number)]);
});

test("blocked history replacement never leaves temporary files", async () => {
  const { reminderHistory } = await import("../core/store");
  const dir = mkdtempSync(join(tmpdir(), "tempo-blocked-"));
  mkdirSync(join(dir, "reminders.json"));
  writeFileSync(join(dir, "reminders.json.tmp"), "interrupted");
  const record = reminderHistory(dir);
  for (let i = 0; i < 6; i++) expect(record("server", "a", String(i), 1)).toBe(true);
  expect(readdirSync(dir)).toEqual(["reminders.json"]);
  expect(record("server", "a", "0", 1)).toBe(false);
});

test("waiting history survives 31 days, including a restart and another person's empty list", async () => {
  const { reminderHistory } = await import("../core/store");
  const dir = mkdtempSync(join(tmpdir(), "tempo-waiting-"));
  const now = Date.now();
  const first = reminderHistory(dir);
  first.waiting("server", "a", [["old", 1]]);
  expect(first("server", "a", "old", 1)).toBe(true);
  const later = reminderHistory(dir, () => now + 31 * 86400000);
  later.waiting("other", "a", []);
  later.waiting("server", "b", []);
  later.waiting("server", "a", [["old", 1]]);
  expect(later("server", "a", "old", 1)).toBe(false);
  later.waiting("server", "a", []);
  expect(later("server", "a", "old", 1)).toBe(true);
});

test("waiting history at the upper limit evicts the oldest gone occurrence first", async () => {
  const { reminderHistory } = await import("../core/store");
  const dir = mkdtempSync(join(tmpdir(), "tempo-limit-"));
  const path = join(dir, "reminders.json");
  const now = Date.now();
  const initial = reminderHistory(dir);
  initial.waiting("server", "a", [["old", 1]]);
  initial("server", "a", "old", 1);
  const [old] = JSON.parse(readFileSync(path, "utf8"));
  const gone = Array.from({ length: 1023 }, (_, i) => [i.toString(16).padStart(64, "0"), now + i]);
  writeFileSync(path, JSON.stringify([old, ...gone]));
  const after = reminderHistory(dir, () => now + 2000);
  after.waiting("server", "a", [["old", 1], ["new", 2]]);
  expect(after("server", "a", "new", 2)).toBe(true);
  const kept = JSON.parse(readFileSync(path, "utf8"));
  expect(kept).toHaveLength(1024);
  expect(kept[0]).toEqual(old);
  expect(kept[1]).toEqual(gone[1]);
});

test("uncertain delivery keeps the remaining pause across restart and spends one retry", async () => {
  const { reminderHistory, reminderKey } = await import("../core/store");
  const dir = mkdtempSync(join(tmpdir(), "tempo-pacing-"));
  let now = Date.now();
  const open = () => reminderHistory(dir, () => now);
  const key = reminderKey("server", "person", "one", 12);
  const first = open();
  first.hold(key, now + 600000);
  now += 30000;
  const second = open();
  expect(second.retryAt(key)).toBe(now + 570000);
  expect(second.has(key)).toBe(false);
  now += 570000;
  second("server", "person", "one", 12);
  expect(open().has(key)).toBe(true);
});

test("Windows body and button and restored Mac notice share an account-bound address", async () => {
  const { noticeRoutes, windowsToast, restoreMacNotices } = await import("../core/activation");
  const { EventEmitter } = await import("node:events");
  const dir = mkdtempSync(join(tmpdir(), "tempo-route-"));
  const id = "1234567890abcdef";
  const task = "4900b754-275a-44f7-b3e4-4a6fef3aee90";
  noticeRoutes(dir).save(id, "server", "first", task);
  const next = noticeRoutes(dir);
  expect(next.task(id, "server", "first")).toBe(task);
  expect(next.task(id, "server", "second")).toBeNull();
  expect(next.task(id, "server", undefined)).toBeNull();
  expect(next.task(id, "other", "first")).toBeNull();
  expect(readFileSync(join(dir, "notice-routes.json"), "utf8")).not.toContain("first");
  const xml = windowsToast(id, "Title", "A & <B>", "Open task");
  expect(xml.match(/tempo:\/\/notice\/1234567890abcdef/g)).toHaveLength(2);
  expect(xml.match(/activationType="protocol"/g)).toHaveLength(2);
  expect(xml).toContain("A &amp; &lt;B&gt;");
  const restored = Object.assign(new EventEmitter(), { id });
  const clicks: string[] = [];
  await restoreMacNotices(async () => [restored], key => clicks.push(key));
  restored.emit("click");
  expect(clicks).toEqual([id]);
});
