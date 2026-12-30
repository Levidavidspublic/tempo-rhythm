import { chromium, expect as playwrightExpect } from "@playwright/test";
import { worker } from "../../apps/web/lib/parts/offline/shell";
import type { Change, Row } from "../../apps/web/lib/parts/offline/queue";

const expect = playwrightExpect.configure({ timeout: 40000 });
const result = await Bun.build({
  entrypoints: ["apps/web/components/parts/offline/walk.fixture.tsx"],
  tsconfig: "apps/web/tsconfig.json",
  target: "browser",
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
});
if (!result.success) throw new AggregateError(result.logs);
const files = new Map(result.outputs.map((file) => [file.path.split(".").pop(), file]));
const rows = new Map<string, Row>();
const receipts = new Set<string>();
const original = "Read about suicide prevention";
const displaced = "Write essay on suicide prevention there";
let refuseCopy = false;
let denied = false;
let fault = 0;
let redirect = false;
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === "/offline" && redirect) return Response.redirect(new URL("/sign-in", request.url));
    if (path === "/sign-in") return new Response("Sign in");
    if (path === "/offline")
      return new Response(
        `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/_next/static/main.css"><style>*{box-sizing:border-box}body{margin:0}</style><div id="root" data-offline-shell></div><script type="module" src="/_next/static/main.js"></script>`,
        { headers: { "content-type": "text/html" } }
      );
    if (path.startsWith("/_next/static/")) return new Response(files.get(path.split(".").pop()));
    if (path !== "/offline/worker") return new Response(null, { status: 404 });
    if (request.method === "GET")
      return new Response(worker, {
        headers: { "content-type": "text/javascript", "service-worker-allowed": "/offline" },
      });
    if (fault) return Response.json({ error: "unavailable" }, { status: fault });
    if (denied) return new Response(null, { status: 403 });
    const body = (await request.json()) as Change & { op: string };
    if (body.op === "read") return Response.json({ owner: "example", rows: [...rows.values()] });
    if (body.words === "Keep this refused line")
      return Response.json({ error: "validation" }, { status: 400 });
    if (body.copyFrom && refuseCopy) {
      refuseCopy = false;
      return Response.json({ error: "validation" }, { status: 400 });
    }
    if (!receipts.has(body.token)) {
      if (body.copyFrom) {
        const source = rows.get(body.copyFrom);
        if (!source || source.words !== body.words || source.status !== body.status)
          return Response.json({ error: "validation" }, { status: 400 });
      }
      if (body.words === original && (!body.undoOf || !receipts.has(body.undoOf)))
        return Response.json({ error: "validation" }, { status: 400 });
      if (body.words === displaced && (!body.copyFrom || rows.get(body.copyFrom)?.words !== displaced))
        return Response.json({ error: "validation" }, { status: 400 });
      if (body.before && body.before.words !== rows.get(body.id)?.words)
        return Response.json({ conflict: rows.get(body.id) });
      receipts.add(body.token);
      rows.set(body.id, body);
    }
    return Response.json({ saved: true });
  },
});
const browser = await chromium.launch();
try {
  for (const width of [390, 768, 1280, 1440]) {
    rows.clear();
    receipts.clear();
    denied = false;
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    page.on("pageerror", (error) => console.error(error.stack));
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const open = async (name: string) => {
      await page.locator("input[type=password]").fill("a quiet example garden");
      await button(name).click();
      await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
    };
    await page.goto(server.url + "offline");
    await open("Save on this device");
    await page.waitForFunction(async () => !!(await caches.match("/offline")));
    await page.locator("textarea").fill("Read me during an outage");
    await expect(page.getByText("Up to date.")).toBeVisible();
    for (const status of [500, 503, 429, 404, 502]) {
      fault = status;
      redirect = status === 502;
      await page.goto(server.url + "offline", { waitUntil: "domcontentloaded" });
      await expect(page.locator("input[type=password]")).toBeVisible();
      if (status === 503) {
        await open("Unlock");
        await expect(button("Try to connect")).toBeVisible();
        await expect(page.locator("textarea")).toHaveValue("Read me during an outage");
      }
    }
    fault = 0;
    redirect = false;
    await page.goto(server.url + "offline");
    await open("Unlock");
    const other = await page.context().newPage();
    await other.goto(server.url + "offline");
    await other.locator("input[type=password]").fill("a quiet example garden");
    await other.getByRole("button", { name: "Unlock" }).click();
    await other.locator("textarea").fill("Other draft");
    await expect(other.getByText("Up to date.")).toBeVisible();
    await button("Journal").click();
    await page.locator("textarea").fill("Keep my reflection");
    await button("Lock").click();
    await button("Open again").click();
    await open("Unlock");
    await expect(page.locator("textarea")).toHaveValue("Other draft");
    await button("Journal").click();
    await expect(page.locator("textarea")).toHaveValue("Keep my reflection");
    await other.getByRole("button", { name: "Journal" }).click();
    await other.locator("textarea").fill("A second reflection");
    await expect(other.getByText("Up to date.")).toBeVisible();
    await other.close();
    await page.locator("textarea").fill("I want to disappear");
    await button("Get help").click();
    await expect(page.locator("a[href='tel:101']")).toHaveCount(1);
    await button("Close").click();
    await button("Add reflection").click();
    await expect(button("Close")).toHaveCount(0);
    await expect.poll(() => rows.size).toBe(1);
    await expect(page.getByText("Up to date.")).toBeVisible();
    await button("Today").click();
    await page.locator("textarea").fill("");
    rows.clear();
    receipts.clear();
    await page.context().setOffline(true);
    await page.locator("textarea").fill("Water the garden");
    await button("Add task").click();
    await expect(page.getByText("Saved here, will be sent.")).toBeVisible();
    if (width === 768) await page.evaluate(() => (document.documentElement.dir = "rtl"));
    await expect(page.getByText("Water the garden")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: "../reports/kit/offline/" + width + ".png", fullPage: true });
    await button("Journal").click();
    await page.locator("textarea").fill("גינה שקטה");
    await button("Add reflection").click();
    await expect(page.getByText("Saved here, will be sent.")).toBeVisible();
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("גינה");
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByText("Water the garden")).toHaveCount(0);
    await open("Unlock");
    await expect(page.getByText("Water the garden")).toBeVisible();
    await button("Capture").click();
    await page.locator("textarea").fill("I want to kill myself");
    await expect(page.locator("a[href='tel:101']")).toBeVisible();
    await expect(page.locator("a[href='tel:1201']")).toBeVisible();
    await expect(page.locator("a[href='tel:101']")).toBeInViewport();
    await expect(page.locator("a[href='tel:1201']")).toBeInViewport();
    await expect(button("Save capture")).toBeDisabled();
    await page.locator("textarea").fill("A small idea");
    await button("Save capture").click();
    await button("Calm").click();
    await button("Start").click();
    await button("Pause").click();
    await button("Stop and exit").click();
    await button("Focus").click();
    await button("Start focus").click();
    await button("Save focus time").click();
    await page.context().setOffline(false);
    await expect.poll(() => rows.size).toBe(4);
    await expect(page.getByText("Up to date.")).toBeVisible();
    await button("Tasks").click();
    await button("Edit").click();
    const task = [...rows.values()].find((row) => row.kind === "task")!;
    rows.set(task.id, { ...task, words: "Water the flowers" });
    await page.locator("textarea").fill("Water the trees");
    await button("Save edit").click();
    await button("Keep theirs and copy mine").click();
    await expect.poll(() => rows.size).toBe(5);
    expect(receipts.size).toBe(5);
    await button("Journal").click();
    await page.locator("textarea").fill("Keep this refused line");
    await button("Add reflection").click();
    await expect(page.getByText("Saved only on this device")).toBeVisible();
    await page.locator("textarea").fill("After refusal");
    await button("Add reflection").click();
    await expect.poll(() => rows.size).toBe(6);
    await expect(page.getByText("Some changes could not be sent.")).toBeVisible();
    await page.reload({ waitUntil: "domcontentloaded" });
    await open("Unlock");
    await expect(page.getByText("Keep this refused line")).toBeVisible();
    await button("Journal").click();
    await expect(page.getByText("After refusal")).toBeVisible();
    await expect(page.getByText("A second reflection")).toBeVisible();

    rows.set(task.id, { ...task, words: original });
    await page.reload({ waitUntil: "domcontentloaded" });
    await open("Unlock");
    await button("Tasks").click();
    const editOriginal = () =>
      page.getByRole("article").filter({ hasText: original }).getByRole("button", { name: "Edit" }).click();
    for (const disconnected of [false, true]) {
      await editOriginal();
      await context.setOffline(disconnected);
      const count = receipts.size;
      await page.locator("textarea").fill("Read the chapter");
      await button("Save edit").click();
      if (!disconnected) await expect.poll(() => rows.get(task.id)?.words).toBe("Read the chapter");
      await button("Undo edit").click();
      if (disconnected) await expect(page.getByText("Saved here, will be sent.")).toBeVisible();
      await context.setOffline(false);
      await expect.poll(() => receipts.size).toBe(count + 2);
      expect(rows.get(task.id)?.words).toBe(original);
    }
    await editOriginal();
    rows.set(task.id, { ...task, words: displaced });
    await page.locator("textarea").fill("My version");
    await button("Save edit").click();
    refuseCopy = true;
    await button("Use mine and copy theirs").click();
    await expect.poll(() => refuseCopy).toBe(false);
    await expect(button("Use mine and copy theirs")).toBeVisible();
    expect(rows.get(task.id)?.words).toBe(displaced);
    await button("Use mine and copy theirs").click();
    await expect.poll(() => rows.get(task.id)?.words).toBe("My version");
    expect([...rows.values()].filter((row) => row.words === displaced)).toHaveLength(1);

    let title = "My version";
    for (const change of ["rename", "tick", "remove"]) {
      await button("Tasks").click();
      await page.getByRole("article").filter({ hasText: title }).getByRole("button", { name: "Edit" }).click();
      await context.setOffline(true);
      title = "Mine after " + change;
      await page.locator("textarea").fill(title);
      await button("Save edit").click();
      await button("Journal").click();
      const reflection = "Reflection after " + change;
      await page.locator("textarea").fill(reflection);
      await button("Add reflection").click();
      await expect(page.getByText("Saved here, will be sent.")).toBeVisible();
      const other = { ...task, words: "First " + change, status: "todo" } as const;
      rows.set(task.id, other);
      await context.setOffline(false);
      const there = page.locator("p").filter({ hasText: "There ·" });
      await expect(there).toHaveText("There · " + other.words + " To do");
      const current = change === "remove" ? null : change === "tick"
        ? { ...other, status: "done" } as const
        : { ...other, words: "Second rename" };
      if (current) rows.set(task.id, current);
      else rows.delete(task.id);
      await button("Use mine and copy theirs").click();
      await expect(there).toHaveText("There · " + (current
        ? current.words + (current.status === "done" ? " Done" : " To do")
        : "Removed"));
      expect(rows.get(task.id)).toEqual(current ?? undefined);
      expect([...rows.values()].some((row) => row.words === reflection)).toBe(false);
      await button(current ? "Use mine and copy theirs" : "Keep theirs and copy mine").click();
      await expect.poll(() => [...rows.values()].filter((row) => row.words === reflection).length).toBe(1);
      expect(rows.get(task.id)?.words).toBe(current ? title : undefined);
      expect([...rows.values()].filter((row) => row.words === title)).toHaveLength(1);
      if (current)
        expect([...rows.values()].filter((row) => row.words === current.words && row.status === current.status)).toHaveLength(1);
    }

    await page.evaluate(() => new BroadcastChannel("tempo:flow:sign-out").postMessage("example"));
    await expect(page.getByText("Your words are locked.")).toBeVisible();
    denied = true;
    await button("Open again").click();
    await expect(page.getByText(/Sign in to Tempo again/)).toBeVisible();
    await context.close();
    console.log("offline passed", width);
  }
} finally {
  await browser.close();
  server.stop(true);
}
