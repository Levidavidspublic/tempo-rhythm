// A reminder is only sent to a person whose time zone is known. So whoever saves one saves the zone first.
// The real app in a real browser. Only the server's answers are stand-ins.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { join } from "node:path";
import type { Browser, Page } from "@playwright/test";
import { launchChrome } from "./launch-chrome";

const zone = "Asia/Jerusalem";
let browser: Browser;
let script: string;

beforeAll(async () => {
  // Bundle in a fresh process: a second bundle in this one can read a closed file.
  const built = Bun.spawnSync(
    [
      process.execPath,
      "-e",
      `
    const source = await Bun.stdin.text();
    const result = await Bun.build({
      entrypoints: ["./review.fixture.tsx"], target: "browser", format: "iife", loader: { ".css": "text" },
      define: { "process.env": "{}", "process.env.NODE_ENV": '"production"' },
      plugins: [{ name: "fixture", setup(build) {
        build.onLoad({ filter: /review[.]fixture[.]tsx$/ }, () => ({ loader: "tsx", contents: source }));
      } }],
    });
    if (!result.success) throw new Error(result.logs.join("\\n"));
    await Bun.write(Bun.stdout, result.outputs[0]);
  `,
    ],
    {
      cwd: join(import.meta.dir, "../../apps/web/components/flow"),
      stdin: Buffer.from(`
        import { createRoot } from "react-dom/client";
        import { LocaleProvider } from "@/components/providers/LocaleProvider";
        import { ThemeProvider } from "@/components/providers/ThemeProvider";
        import { uuid } from "@/lib/insforge/flow/contract";
        import { practice } from "@/lib/insforge/flow/practice";
        import { Workspace } from "./App";
        window.open = async (path, timeZone) => {
          const { client, account, signOut } = practice();
          const uid = account.user.id;
          account.profile = await client.updateProfile(uid, { onboardedAt: 1 });
          if (timeZone) await client.create(uid, "user_preferences", { timeZone });
          await client.create(uid, "tasks", { id: uuid(), title: "Water the plants", status: "todo", priority: "medium" });
          window.tasks = async () => (await client.list(uid, "tasks")).map(task => task.title);
          createRoot(document.querySelector("main")).render(<LocaleProvider><ThemeProvider>
            <Workspace session={{ status: "approved", client, account }} mock={false} path={path} exit={signOut} invalidate={signOut} />
          </ThemeProvider></LocaleProvider>);
        };
      `),
    }
  );
  if (!built.success) throw new Error(built.stderr.toString());
  script = built.stdout.toString();
  browser = await launchChrome({ args: ["--no-sandbox"] });
}, 60000);
afterAll(async () => browser?.close());

type Known = {
  /** The zone the messages already use. */
  sending?: string;
  /** The zone chosen in Settings. */
  chosen?: string;
};
type Write = { op: string; change?: { timezone?: string }; dueAt?: number };

/** The app at one path, with a server that keeps the zone and notes every write in the order it came. */
async function app(path: string, known: Known = {}) {
  const page = await browser.newPage({ timezoneId: zone, reducedMotion: "reduce" });
  page.setDefaultTimeout(5000);
  const server = { zone: known.sending ?? null, fails: false, writes: [] as Write[] };
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/") {
      return route.fulfill({ contentType: "text/html", body: "<!doctype html><main></main>" });
    }
    if (!url.pathname.startsWith("/api/")) return route.abort();
    const input = route.request().postDataJSON() ?? {};
    if (url.pathname === "/api/flow/today" && input.op === "work_hours") {
      return route.fulfill({
        json: input.start
          ? {
              start: input.start,
              end: input.end,
              before: { start: "09:00", end: "10:00" },
              blocks: [],
            }
          : { start: "09:00", end: "10:00" },
      });
    }
    if (url.pathname !== "/api/flow/reach") return route.fulfill({ status: 503, json: {} });
    if (input.op === "remind" || (input.op === "settings" && input.change)) {
      server.writes.push(input);
      if (input.change && server.fails) {
        return route.fulfill({ status: 503, json: { error: "unavailable" } });
      }
      if (input.change?.timezone) server.zone = input.change.timezone;
      if (input.op === "remind") return route.fulfill({ json: { dueAt: input.dueAt } });
    }
    return route.fulfill({
      json: {
        settings: { timezone: server.zone, quietFrom: "18:00", quietTo: "19:00", maxPerDay: 3 },
        coachOff: false,
        timer: true,
        reminderAt: null,
        reminderTimes: [],
        items: [],
      },
    });
  });
  await page.goto("http://localhost/");
  await page.addScriptTag({ content: script });
  await page.evaluate(
    ([to, chosen]) =>
      (window as unknown as { open(path: string, zone?: string): Promise<void> }).open(to!, chosen),
    [path, known.chosen]
  );
  return { page, server };
}

/** Opens the task, and its reminder with a time of the person's own. */
async function reminder(page: Page) {
  await page.getByRole("button", { name: "Water the plants" }).first().click();
  await page.getByText("Remind me", { exact: true }).click();
  await page.getByLabel("Reminder time").fill("07:45");
  return page.getByRole("button", { name: "Save reminder" });
}
const ops = (writes: Write[]) => writes.map((write) => write.change?.timezone ?? write.op);

test("a new person's zone is saved first, then the reminder", async () => {
  const { page, server } = await app("/tasks");
  await (await reminder(page)).click();
  await page.getByText(/^Saved for .* at /).waitFor();
  expect(ops(server.writes)).toEqual([zone, "remind"]);
  await page.close();
}, 30000);

for (const [where, known] of [
  ["for the messages", { sending: "America/New_York" }],
  ["in Settings", { chosen: "America/New_York" }],
] as const) {
  test(`a zone already saved ${where} is left alone`, async () => {
    const { page, server } = await app("/tasks", known);
    await (await reminder(page)).click();
    await page.getByText(/^Saved for .* at /).waitFor();
    expect(ops(server.writes)).toEqual(["remind"]);
    expect(server.zone).toBe("sending" in known ? known.sending : null);
    await page.close();
  }, 30000);
}

test("when the zone can't be saved nothing is called saved, and a second press works", async () => {
  const { page, server } = await app("/tasks");
  server.fails = true;
  const save = await reminder(page);
  await save.click();
  await page.locator("[role=alert]").first().waitFor();
  expect(ops(server.writes)).toEqual([zone]);
  expect(await page.getByText(/^Saved for /).count()).toBe(0);
  expect(await page.getByLabel("Reminder time").inputValue()).toBe("07:45");
  server.fails = false;
  await save.click();
  await page.getByText(/^Saved for .* at /).waitFor();
  expect(ops(server.writes)).toEqual([zone, zone, "remind"]);
  await page.close();
}, 30000);

test("two fast presses save one reminder", async () => {
  const { page, server } = await app("/tasks");
  await (await reminder(page)).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await page.getByText(/^Saved for .* at /).waitFor();
  await page.waitForTimeout(300);
  expect(ops(server.writes)).toEqual([zone, "remind"]);
  await page.close();
}, 30000);

test("the reminder to arrange cover saves the zone first, and a failure adds no task", async () => {
  const { page, server } = await app("/settings/preferences");
  await page.getByLabel("Work ends").fill("20:00");
  await page.getByRole("button", { name: "Save working hours" }).click();
  const cover = page.getByRole("button", { name: "Remind me to arrange cover" });
  await cover.waitFor();
  const titles = () =>
    page.evaluate(() => (window as unknown as { tasks(): Promise<string[]> }).tasks());
  server.fails = true;
  await cover.click();
  await page.locator("[role=alert]").first().waitFor();
  expect(ops(server.writes)).toEqual([zone]);
  expect(await titles()).toHaveLength(1);
  server.fails = false;
  await cover.click();
  await page.getByText(/^Reminder set for /).waitFor();
  expect(ops(server.writes)).toEqual([zone, zone, "remind"]);
  expect(await titles()).toHaveLength(2);
  await page.close();
}, 30000);
