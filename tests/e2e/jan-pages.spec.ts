import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { uuid } from "../../apps/web/lib/insforge/flow/contract";
import { shift } from "../../apps/web/lib/insforge/flow/dates";
import { practice } from "../../apps/web/lib/insforge/flow/practice";
import { memories } from "../../apps/web/lib/self/invented-person.fixture";

// Like reload.browser.ts, keep the practice client outside the document so a real
// reload discards React state. As in wave-self, mount the full import UI for Undo.
// These are screen and request checks. scripts/tempo-walk.ts exercises Postgres.
let bundle: string;
test.beforeAll(() => {
  bundle = execFileSync("bun", ["-e", `
    const result = await Bun.build({
      entrypoints: ["workspace.tsx"], target: "browser", minify: true,
      define: { "process.env": '{"NODE_ENV":"production"}' }, loader: { ".css": "text" },
      plugins: [{ name: "workspace", setup(build) {
        build.onResolve({ filter: /^workspace\\.tsx$/ }, () => ({ path: "workspace", namespace: "fixture" }));
        build.onLoad({ filter: /.*/, namespace: "fixture" }, async () => ({
          loader: "tsx", resolveDir: process.cwd(), contents: await Bun.stdin.text()
        }));
      } }]
    });
    process.stdout.write(await result.outputs[0].text());
  `], {
    cwd: "apps/web", encoding: "utf8", maxBuffer: 16 * 1024 * 1024,
    input: `
      import { createRoot } from "react-dom/client";
      import { LocaleProvider } from "./components/providers/LocaleProvider";
      import { ThemeProvider } from "./components/providers/ThemeProvider";
      import { Workspace } from "./components/flow/App";
      const client = new Proxy({}, { get: (_, name) => (...args) => window.invoke(name, args) });
      const account = await client.account();
      const root = createRoot(document.body);
      const exit = () => root.unmount();
      const render = () => root.render(<LocaleProvider><ThemeProvider>
        <Workspace session={{ client, account, status: "approved" }} path={location.pathname}
          mock={!location.pathname.startsWith("/settings/memory")} exit={exit} invalidate={exit} />
      </ThemeProvider></LocaleProvider>);
      navigation.addEventListener("currententrychange", render);
      render();
    `,
  });
});

async function workspace(page: Page) {
  const { client, account } = practice();
  const uid = account.user.id;
  await client.updateProfile(uid, { onboardedAt: 1 });
  await page.exposeFunction("invoke", (name: keyof typeof client, args: unknown[]) => {
    if (!Object.hasOwn(client, name)) throw Error("Unknown practice operation");
    return Reflect.apply(client[name], client, args);
  });
  const css = ["pages", "self"].map(area =>
    readFileSync(`apps/web/components/flow/areas/${area}.css`, "utf8")
  ).join("\n");
  await page.route("**/*", route => {
    const request = route.request();
    if (request.resourceType() === "document")
      return route.fulfill({ contentType: "text/html", body: `<!doctype html><style>${css}</style><body><script type="module" src="/workspace.js"></script>` });
    if (request.url().endsWith("/workspace.js"))
      return route.fulfill({ contentType: "text/javascript", body: bundle });
    if (request.url().endsWith("/api/rooms")) return route.fulfill({ json: { items: [] } });
    return route.abort();
  });
  const button = (name: string) => page.locator("fieldset").getByRole("button", { name, exact: true });
  const press = async (name: string) => {
    const action = button(name);
    await expect(action).toBeEnabled();
    await action.press("Enter");
  };
  const field = (name: string) => page.getByRole("textbox", { name, exact: true });
  const source = async () => {
    await page.getByText("Markdown source", { exact: true }).press("Enter");
    return field("Edit the whole page");
  };
  const notes = () => client.list(uid, "notes");
  const note = (title: string, body: string) => client.create(uid, "notes", { id: uuid(), title, body });
  return { client, uid, button, press, field, source, notes, note };
}

// This fixture knows only the IDs and rows actually sent by this screen.
// Keep the oracle (which eight and which older facts) out of the responses.
async function memoryStore(page: Page, { client, uid }: Awaited<ReturnType<typeof workspace>>) {
  const add = (content: string) => client.create(uid, "memories", {
    id: uuid(), content, sector: "general", salience: 1, decayRate: 0, lastAccessed: 1,
    accessCount: 0, source: null, importedAt: null,
  });
  const batches = new Map<string, string[]>();
  await page.route("**/api/chat?area=self", async route => {
    const { op, id, ids, memories: facts } = route.request().postDataJSON();
    const reply = (json: object) => route.fulfill({ json });
    const imports = Array.from(batches, ([id, rows]) => ({
      id, memories: rows.length, words: 0, skills: 0, createdAt: 1,
    }));
    switch (op) {
      case "held": return reply({ held: [], unknown: false });
      case "mine": return reply({ imports, words: [], used: 0, limit: 4000, left: [] });
      case "check": return reply({
        memories: facts.map(({ content }: { content: string }) => ({ key: content, is: "new", seen: "new" })),
      });
      case "import":
        expect(id).toBeTruthy();
        expect(batches.has(id)).toBe(false);
        batches.set(id, await Promise.all(facts.map(({ content }: { content: string }) => add(content))));
        return reply({ changed: 0, yours: 0 });
      case "live": {
        const live = imports.filter(item => ids.includes(item.id));
        return reply({ ids: live.map(item => item.id), memories: live.reduce((n, item) => n + item.memories, 0),
          words: 0, skills: 0, replaced: 0 });
      }
      case "undo":
        for (const row of batches.get(id) ?? []) await client.archive(uid, "memories", row, false);
        batches.delete(id);
        return reply({});
      default: throw Error("Unexpected import operation");
    }
  });
  return add;
}

for (const width of [390, 1280]) {
  test.describe(`Pages and memory at ${width}`, () => {
    test.use({ viewport: { width, height: width === 390 ? 844 : 900 }, timezoneId: "UTC" });

    test("long mixed Markdown survives save and reload verbatim", async ({ page }) => {
      const { note, notes, source, press, field } = await workspace(page);
      const title = "Workshop · דפים 👩‍💻";
      const id = await note(title, "");
      const mixed = readFileSync("apps/web/lib/editor/fixtures/round-trip.md", "utf8");
      const body = [mixed, ...memories.map((line, i) => `Entry ${i + 1}  ·  ${line}`), "סוף 🪴"].join("\n\n");
      await page.goto("/notes/" + id);
      await (await source()).fill(body);
      const editor = page.getByLabel("Page content", { exact: true });
      const check = async () => {
        await expect(editor.getByRole("heading", { name: "Tasks" })).toBeVisible();
        await expect(editor.getByRole("checkbox", { name: "להשקות את העציצים" })).toBeChecked();
        const plants = editor.getByRole("checkbox", { name: /Water the plants/ });
        await expect(plants).toBeVisible();
        await expect(plants).not.toBeChecked();
        await expect(editor.getByText("Nested with trailing spaces", { exact: true })).toBeVisible();
        await expect(editor.getByRole("cell", { name: "הליכה" })).toBeVisible();
        await expect(editor.getByRole("link", { name: "link", exact: true })).toHaveAttribute("href", "https://example.com");
        await expect(editor.getByText(/const x = 1/)).toBeVisible();
        await expect(editor.getByText("סוף 🪴", { exact: true })).toBeVisible();
      };
      await check();
      await press("Save page");
      await expect.poll(notes).toMatchObject([{ _id: id, title, body }]);
      await page.reload();
      await check();
      await expect(field("Title")).toHaveValue(title);
      await expect(await source()).toHaveValue(body);
    });

    test("the same checklist keeps separate ticks on consecutive days", async ({ page }) => {
      const { client, uid, notes, press } = await workspace(page);
      const day = "2032-02-29";
      await page.clock.setFixedTime(new Date(day + "T12:00:00Z"));
      const task = "Water basil";
      for (const date of [day, shift(day, 1)]) {
        await client.create(uid, "notes", { id: uuid(), title: date, date, pageType: "daily", body: "- [ ] " + task + "\n" });
      }
      await page.goto("/daily-note");
      const tick = page.getByRole("checkbox", { name: task, exact: true });
      await expect(tick).toBeVisible();
      await expect(tick).not.toBeChecked();
      await tick.press("Space");
      await expect(tick).toBeChecked();
      await press("Save page");
      await expect.poll(notes).toMatchObject([
        { date: day, body: "- [x] Water basil\n" },
        { date: shift(day, 1), body: "- [ ] Water basil\n" },
      ]);
      await page.reload();
      await expect(tick).toBeChecked();
      await press("Next");
      await expect(page.getByText(shift(day, 1), { exact: true })).toBeVisible();
      await expect(tick).toBeVisible();
      await expect(tick).not.toBeChecked();
      await press("Previous");
      await expect(page.getByText(day, { exact: true })).toBeVisible();
      await expect(tick).toBeChecked();
    });

    test("a link removed while reading opens a calm missing page and preserves the source", async ({ page }) => {
      const { client, uid, note, press, source, button } = await workspace(page);
      const target = await note("Orchard", "Pear trees");
      const body = `לפני 🌱  [Orchard](/notes/${target})  after.\n\nKeep this line too.`;
      const path = "/notes/" + await note("Garden", body);
      await page.goto(path);
      await press("Preview");
      const link = page.locator(".prose").getByRole("button", { name: "Orchard" });
      await expect(link).toBeVisible();
      await client.archive(uid, "notes", target, false);
      await link.press("Enter");
      await expect(page).toHaveURL("/notes/" + target);
      await expect(page.getByText(/item is unavailable/i)).toBeVisible();
      await expect(button("Go back")).toBeEnabled();
      await page.goBack();
      await expect(page).toHaveURL(path);
      await expect(await source()).toHaveValue(body);
      await press("Preview");
      await expect(page.locator(".prose").getByRole("paragraph")).toHaveText([
        "לפני 🌱 Orchard after.", "Keep this line too.",
      ]);
    });

    test("two pages keep all three headings after removing their template", async ({ page }) => {
      const { button, press, field, source } = await workspace(page);
      const headings = ["Plan", "מה השתנה", "Next 🪴"];
      const body = headings.map(text => "## " + text).join("\n\n");
      const name = "Workshop outline";
      await page.goto("/templates/sketch");
      await field("One heading per line").fill(headings.join("\n"));
      await press("Open builder");
      await expect(field("Markdown")).toHaveValue(body);
      await field("Name").fill(name);
      await press("Save");
      const pages = new Map<string, string>();
      for (const title of ["Kiln", "Glaze"]) {
        await press(name);
        await field("Page title").fill(title);
        await press("Create page");
        await expect(field("Title")).toHaveValue(title);
        await expect(await source()).toHaveValue(body);
        pages.set(page.url(), title);
        await page.goto("/templates");
      }
      expect(pages.size).toBe(2);
      await expect(button(name)).toBeVisible();
      await press("Edit template");
      await expect(field("Name")).toHaveValue(name);
      await press("Remove");
      await expect(button("Daily check-in")).toBeVisible();
      await expect(button(name)).toHaveCount(0);
      await page.reload();
      await expect(button("Daily check-in")).toBeVisible();
      await expect(button(name)).toHaveCount(0);
      for (const [url, title] of pages) {
        await page.goto(url);
        await expect(field("Title")).toHaveValue(title);
        await expect(page.getByLabel("Page content").getByRole("heading", { level: 2 })).toHaveText(headings);
        await expect(await source()).toHaveValue(body);
      }
    });

    test("keep eight of ten facts and undo only that import", async ({ page }) => {
      const app = await workspace(page);
      const { field, press } = app;
      const add = await memoryStore(page, app);
      const older = memories.slice(0, 3);
      for (const line of older) await add(line);
      const offered = memories.slice(10, 20);
      const declined = [offered[1], offered[7]];
      const saved = page.getByRole("list", { name: "Saved memories" });
      const check = async (expected: string[]) => {
        await expect(saved).toBeVisible();
        await expect(saved.getByRole("listitem")).toHaveCount(expected.length);
        expect((await saved.locator("bdi").allTextContents()).sort()).toEqual([...expected].sort());
      };
      await page.goto("/settings/memory");
      await check(older);
      await press("Bring in memories, words and skills");
      await field("Paste your memories").fill(offered.map(line => "- " + line).join("\n"));
      await press("Show me the list");
      await expect(page.getByRole("checkbox")).toHaveCount(10);
      for (const name of offered) {
        const box = page.getByRole("checkbox", { name, exact: true });
        await expect(box).toBeChecked();
        if (declined.includes(name)) {
          await box.press("Space");
          await expect(box).not.toBeChecked();
        }
      }
      await press("Save 8");
      await expect(page.getByText(/^Saved 8 memories\./)).toBeVisible();
      await press("Memory");
      await check([...older, ...offered.filter(line => !declined.includes(line))]);
      await press("Bring in memories, words and skills");
      await page.getByText("Earlier imports", { exact: true }).press("Enter");
      await press("Undo");
      await expect(page.getByText("Earlier imports", { exact: true })).toHaveCount(0);
      await press("Memory");
      await check(older);
    });
  });
}
