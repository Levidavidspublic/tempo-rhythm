import { build, serve, file } from "bun";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { chromium, type Browser, type Locator } from "@playwright/test";

async function bundleFixture() {
  const bundle = await build({
    entrypoints: [import.meta.dir + "/two-edits-fixture.tsx"],
    target: "browser",
    define: { "process.env.NODE_ENV": "\"production\"", "process.env": '{"NODE_ENV":"production"}' },
    loader: { ".css": "text" },
    plugins: [{
      name: "two-edits",
      setup(builder) {
        builder.onResolve({ filter: /two-edits-fixture\.tsx$/ }, ({ path }) => ({ path, namespace: "fixture" }));
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
          loader: "tsx", resolveDir: import.meta.dir, contents: `
            import {createRoot} from "react-dom/client";
            import {LocaleProvider} from "../providers/LocaleProvider";
            import {ThemeProvider} from "../providers/ThemeProvider";
            import {Workspace} from "./App";
            import {practice} from "../../lib/insforge/flow/practice";
            const {client,account}=practice();
            account.user.id=localStorage.getItem("testAccount") || "example";
            account.profile={...account.profile,onboardedAt:1};
            client.list=async(_,key)=>key==="notes"?[await (await fetch("/row")).json()].filter(Boolean):
              key==="tasks"||key==="goals"?await (await fetch("/"+key+"-rows")).json():[];
            const create=client.create;
            client.create=async(owner,key,input)=>{
              if (key!=="tasks") return create(owner,key,input);
              await fetch("/tasks-rows",{method:"POST",body:input.title});
              return input.id;
            };
            client.update=async(_,key,id,patch)=>{
              if ((key==="tasks" || key==="goals") && !(await client.list(null,key)).length) throw {code:"stale"};
              await fetch("/row",{method:"POST",body:JSON.stringify(patch)});
              return id;
            };
            const exit=()=>{};
            createRoot(document.body).render(<LocaleProvider><ThemeProvider>
              <Workspace session={{client,account,status:"approved"}} path={location.pathname}
                mock={false} exit={exit} invalidate={exit} />
            </ThemeProvider></LocaleProvider>);
          `,
        }));
      },
    }],
  });
  if (!bundle.success) throw new AggregateError(bundle.logs);
  return bundle.outputs[0].text();
}

// Reuse the two processes, with fresh contexts, data and servers per width.
let js: string;
let browsers: Browser[] = [];
beforeAll(async () => {
  js = await bundleFixture();
  browsers = await Promise.all([chromium.launch(), chromium.launch()]);
}, 60000);
afterAll(async () => {
  await Promise.all(browsers.map(browser => browser.close()));
}, 30000);

for (const width of [390, 1280]) test("two browsers keep both endings across reload at " + width, async () => {
  const note = { _id: crypto.randomUUID(), title: "Ending", body: "Opening", pageType: "plain" };
  let removed = false;
  let moved = false;
  const added: string[] = [];
  let plannerRemoved = false;
  const server = serve({
    hostname: "127.0.0.1", port: 0,
    async fetch(req) {
      const path = new URL(req.url).pathname;
      if (path === "/sw.js") return new Response(await file(import.meta.dir + "/../../public/sw.js").text(), { headers: { "Content-Type": "application/javascript; charset=utf-8" } });
      if (path === "/app.js") return new Response(js, { headers: { "Content-Type": "application/javascript; charset=utf-8" } });
      if (path === "/api/flow/habits") return Response.json({ day: "2026-01-01", items: [], removed: [], blocks: [] });
      if (path === "/tasks-rows" && req.method === "POST") {
        added.push(await req.text());
        return Response.json({});
      }
      if (path === "/tasks-rows") return Response.json(plannerRemoved ? [] :
        [{_id:"task1",title:"Test task",description:"",status:"todo",priority:"medium"}]);
      if (path === "/goals-rows") return Response.json(plannerRemoved ? [] :
        [{_id:"78fb7dab-12d3-4f66-8025-123456789abc",title:"Test goal",description:"",status:"active"}]);
      if (["/tasks", "/habits", "/goals/78fb7dab-12d3-4f66-8025-123456789abc", "/journal", "/brain-dump", "/coach"].includes(path) || path.startsWith("/notes/")) return new Response('<!doctype html><meta charset=utf-8><body><script src="/app.js"></script>', { headers: { "Content-Type": "text/html" } });
      if (path === "/row" && req.method === "GET") return Response.json(removed ? null : note);
      if (path === "/row" || path === "/api/flow/pages") {
        const input = await req.json() as { op?: string; title: string; body: string; before?: string };
        if (input.op === "private.draft") return Response.json({ ordinary: !moved, moved: moved ? note._id : null, removed: removed && !moved });
        if (input.op && input.op !== "save_tasks") return Response.json({});
        if (removed || (input.before !== undefined && input.before !== note.body))
          return Response.json({ error: "stale" }, { status: 409 });
        Object.assign(note, { title: input.title, body: input.body });
        return Response.json({ saved: true });
      }
      return new Response(null, {status:404});
    },
  });
  try {
    const [phone, desktop] = await Promise.all(browsers.map(async (browser, i) => {
      const tab = await browser.newPage({ viewport: { width: i ? 1280 : width, height: 844 } });
      tab.setDefaultTimeout(15000);
      tab.on("dialog", d => d.accept());
      tab.on("pageerror", e => console.error(e.message));
      await tab.goto(server.url + "notes/" + note._id);
      await tab.getByText("Markdown source", { exact: true }).click();
      await tab.waitForFunction(() => !!navigator.serviceWorker.controller);
      if (!i) await tab.context().setOffline(true);
      await tab.getByLabel("Edit the whole page").fill(i ? "Opening computer" : "Opening phone");
      return tab;
    }));
    for (const tab of [desktop, phone]) {
      await tab.context().setOffline(false);
      await tab.getByRole("button", { name: "Save page" }).click();
      await tab.locator(".content > fieldset[aria-busy=false]").waitFor();
      expect(note.body).toContain("computer");
    }
    const both = phone.getByRole("button", { name: "Keep both" });
    await both.waitFor();
    await phone.reload();
    await both.waitFor();
    await phone.context().setOffline(true);
    await phone.reload();
    const offline = phone.getByLabel("Your draft");
    expect(await offline.inputValue()).toBe("");
    expect(await phone.evaluate(() => JSON.stringify(localStorage).includes("Opening phone"))).toBe(true);
    await phone.context().setOffline(false);
    await phone.getByRole("button", { name: "Try again" }).click();
    await both.waitFor();
    // Discard the tab session, just as on sign-out. Only the owner's device copy can recover it.
    await phone.evaluate(() => sessionStorage.clear());
    await phone.reload();
    await both.waitFor();
    expect(await phone.locator("section[aria-labelledby=two-edits] article").allTextContents()).toEqual([
      expect.stringContaining("Opening computer"), expect.stringContaining("Opening phone"),
    ]);
    await phone.getByRole("button", { name: "Keep both" }).click();
    await phone.locator(".content > fieldset[aria-busy=false]").waitFor();
    expect(note.body).toMatch(/computer\s+---\s+Opening phone/);
    for (const prefix of ["موعد", "פגישה"]) {
      const title = prefix + " 11:45-13:30";
      const field = phone.getByLabel("Title", { exact: true }).first();
      await field.fill(title);
      expect(await field.inputValue()).toBe(prefix + " \u206611:45-13:30\u2069");
      await phone.getByRole("button", { name: "Save page" }).click();
      await phone.locator(".content > fieldset[aria-busy=false]").waitFor();
      expect(note.title).toBe(title);
      const positions = await phone.evaluate(async text => {
        const card = document.createElement("bdi");
        card.dir = "auto";
        card.textContent = text;
        document.body.append(card);
        await new Promise(resolve => requestAnimationFrame(resolve));
        const result = ["11:45", "13:30"].map(time => {
          const range = document.createRange();
          const start = card.textContent!.indexOf(time);
          range.setStart(card.firstChild!, start);
          range.setEnd(card.firstChild!, start + time.length);
          return range.getBoundingClientRect().left;
        });
        card.remove();
        return result;
      }, title);
      expect(positions[0]).toBeLessThan(positions[1]);
    }
    const failures: string[] = [];
    async function composeTime(field: Locator, before: string, time: string, after = "", word = "") {
      const page = field.page();
      const cdp = await page.context().newCDPSession(page);
      await field.fill(before + after);
      await field.evaluate((el: HTMLInputElement | HTMLTextAreaElement, offset) =>
        el.setSelectionRange(offset, offset), before.length);
      let text = "";
      for (const digit of time) {
        text += digit;
        await cdp.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
      }
      await cdp.send("Input.insertText", { text });
      await cdp.detach();
      if (word) await page.keyboard.insertText(word);
    }
    const tasks = await browsers[0].newPage({ viewport: { width, height: 844 } });
    await tasks.goto(server.url + "tasks#task-task1");
    tasks.setDefaultTimeout(15000);
    const description = tasks.getByRole("textbox", { name: "Description" }).first();
    for (const name of ["title", "description"]) {
      const field = tasks.locator(`[name="${name}"]`).first();
      // The named control can be a hidden input when the visible value is isolated.
      const editor = tasks.getByRole("textbox", { name: name === "title" ? "Title" : "Description", exact: true }).first();
      for (const [prefix, tail] of [["موعد", "ثم البيت"], ["פגישה", "ואז הביתה"]]) {
        const check = async (expected: string) => {
          const saved = await field.evaluate((el: HTMLInputElement) => new FormData(el.form!).get(el.name));
          if (saved !== expected) failures.push(name + ": " + saved + " != " + expected);
        };
        const [word, last] = tail.split(" ");
        await composeTime(editor, prefix + " 11:45-", "13:30", " " + last, " " + word);
        await check(prefix + " 11:45-13:30 " + tail);
        await editor.fill(prefix + " " + tail);
        await editor.press("Control+Home");
        for (const _ of prefix) await editor.press("ArrowLeft");
        await tasks.keyboard.type(" 11:45-13:30");
        await check(prefix + " 11:45-13:30 " + tail);
        await editor.fill(prefix + " 11:45-13:30");
        await editor.press("Control+End");
        for (let i = 0; i < 5; i++) await editor.press("Backspace");
        await check(prefix + " 11:45-");
        await editor.fill(prefix + " 11:45-13:30");
        await editor.press("Control+End");
        await editor.press("Backspace");
        await editor.press("Backspace");
        await tasks.keyboard.type("45");
        await check(prefix + " 11:45-13:45");
      }
    }
    const source = phone.getByLabel("Edit the whole page");
    if (!await source.isVisible()) await phone.getByText("Markdown source", { exact: true }).click();
    for (const text of ["موعد 11:45-13:30", "פגישה 11:45–13:30"]) {
      await description.fill(text);
      if (!(await description.inputValue()).includes("\u2066")) failures.push("Description " + text);
      expect(await description.evaluate((el: HTMLTextAreaElement) =>
        new FormData(el.form!).get("description"))).toBe(text);
      await source.fill(text);
      const paragraph = phone.locator(".ProseMirror p").first();
      await paragraph.filter({ hasText: "13:30" }).waitFor();
      const left = await paragraph.evaluate(el => {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const positions = [];
        while (walker.nextNode()) {
          const node = walker.currentNode;
          for (const match of node.textContent!.matchAll(/11:45|13:30/g)) {
            const range = document.createRange();
            range.setStart(node, match.index);
            range.setEnd(node, match.index + 5);
            positions.push(range.getBoundingClientRect().left);
          }
        }
        return positions;
      });
      if (!(left[0] < left[1])) failures.push("Page content " + text);
      await phone.getByRole("button", { name: "Save page" }).click();
      await phone.locator(".content > fieldset[aria-busy=false]").waitFor();
      expect(note.body.trim()).toBe(text);
    }
    for (const [prefix, word, last] of [["لقاء", "ثم", "البيت"], ["פגישה", "ואז", "הביתה"]]) {
      const field = phone.getByLabel("Title", { exact: true }).first();
      for (const middle of [false, true]) {
        if (middle) await composeTime(field, prefix + " ", "11:45-13:30", " " + last, " " + word);
        else await composeTime(field, prefix + " 11:45-", "13:30");
        await phone.getByRole("button", { name: "Save page" }).click();
        await phone.locator(".content > fieldset[aria-busy=false]").waitFor();
        const expected = prefix + " 11:45-13:30" + (middle ? " " + word + " " + last : "");
        if (note.title !== expected) failures.push("Composed " + note.title);
      }
    }
    // Firefox updates the native value before compositionend, then sends input.
    const title = phone.getByLabel("Title", { exact: true }).first();
    for (const [prefix, partial, commit] of [["hello ", "wor", "world"], ["caf", "´", "é"]]) {
      await title.fill(prefix);
      await title.evaluate((field: HTMLInputElement, [partial, commit]) => {
        const offset = field.value.length;
        field.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
        for (let i = 1; i <= partial.length; i++) {
          const data = partial.slice(0, i);
          field.setRangeText(data, offset, field.value.length, "end");
          field.dispatchEvent(new InputEvent("input", { bubbles: true, isComposing: true, data }));
        }
        field.setRangeText(commit, offset, field.value.length, "end");
        field.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: commit }));
        field.dispatchEvent(new InputEvent("input", { bubbles: true, data: commit }));
      }, [partial, commit]);
      await phone.getByRole("button", { name: "Save page" }).click();
      await phone.locator(".content > fieldset[aria-busy=false]").waitFor();
      if (note.title !== prefix + commit) failures.push("Committed " + note.title);
    }
    const extra = await browsers[0].newPage({ viewport: { width, height: 844 } });
    extra.on("dialog", d => d.accept());
    tasks.on("dialog", d => d.accept());
    const range = "موعد 11:45-13:30";
    for (const pair of [["buy milk", "call dad"], ["اشتر حليب", "اتصل بأبي"]]) {
      await extra.goto(server.url + "tasks");
      const quick = extra.getByLabel("Quick add");
      const ime = await extra.context().newCDPSession(extra);
      for (const task of pair) {
        await quick.focus();
        await quick.press("End");
        const [first, last] = task.split(" ");
        await ime.send("Input.insertText", { text: first + " " });
        await ime.send("Input.imeSetComposition", { text: last, selectionStart: last.length, selectionEnd: last.length });
        // Submit without committing the last word or blurring the field.
        const sent = extra.waitForResponse(r => r.url().endsWith("/tasks-rows") && r.request().method() === "POST");
        await quick.press("Enter");
        await sent;
        await extra.waitForFunction(() => document.querySelector(".quick-add input:enabled"));
        if (await quick.inputValue()) failures.push("Quick add retained " + await quick.inputValue());
      }
      await ime.detach();
      expect(added.splice(0)).toEqual(pair);
    }
    await extra.goto(server.url + "habits");
    await extra.getByRole("button", { name: "New habit" }).first().click();
    for (const name of ["Habit", "After"]) {
      const field = extra.getByRole("textbox", { name, exact: true }).first();
      await field.fill(range);
      if (!(await field.inputValue()).includes("\u2066")) failures.push(name);
    }
    for (const [path, name] of [["tasks", "Quick add"], ["journal", "Reflection"],
      ["brain-dump", "What’s on your mind?"], ["coach", "Message"], ["goals/78fb7dab-12d3-4f66-8025-123456789abc", "Description"]]) {
      await extra.goto(server.url + path);
      const editor = extra.getByRole("textbox", { name }).first();
      await composeTime(editor, "موعد ", "11:45-13:30", " البيت", " ثم");
      if (await editor.inputValue() !== "موعد \u206611:45-13:30\u2069 ثم البيت") failures.push(path + " caret");
      await editor.fill(range, { timeout: 5000 });
      if (!(await editor.inputValue()).includes("\u2066")) failures.push(path);
    }
    await description.fill("Precious task");
    plannerRemoved = true;
    for (const [tab, words] of [[tasks, "Precious task"], [extra, range]] as const) {
      await tab.getByRole("button", { name: "Save", exact: true }).first().click();
      await tab.getByRole("button", { name: "Reload", exact: true, includeHidden: true }).first().waitFor({ state: "attached" });
      for (const storage of ["tab", "device"]) {
        if (storage === "device") await tab.evaluate(() => sessionStorage.clear());
        await tab.reload();
        await tab.getByText("This item is unavailable.").or(tab.getByLabel("Quick add")).first().waitFor();
        const draft = tab.getByLabel("Your draft", { exact: true }).first();
        if (!await draft.count() || !(await draft.inputValue()).replace(/[\u2066\u2069]/g, "").includes(words))
          failures.push("Removed " + words + " " + storage);
      }
    }
    await phone.context().setOffline(true);
    await extra.context().close();
    await tasks.context().close();
    await source.fill("Opening precious words " + range);
    removed = true;
    await phone.context().setOffline(false);
    await phone.getByRole("button", { name: "Save page" }).click();
    await phone.getByRole("button", { name: "Reload", exact: true }).first().click();
    await phone.getByText("This item is unavailable.").waitFor();
    for (const storage of ["tab", "device"]) {
      const draft = phone.getByLabel("Your draft", { exact: true });
      if (!await draft.count() || !(await draft.inputValue()).includes("Opening precious words"))
        failures.push("Removed page " + storage);
      if (await draft.count() && !(await draft.inputValue()).includes("\u2066")) failures.push("Removed page range");
      if (storage === "tab") {
        await phone.evaluate(() => sessionStorage.clear());
        await phone.reload();
        await phone.getByText("This item is unavailable.").waitFor();
      }
    }
    expect(failures).toEqual([]);
    moved = true;
    await phone.reload();
    await phone.getByText(/This page is now in Private/).waitFor();
    expect(await phone.getByLabel("Your draft", { exact: true }).count()).toBe(0);
    expect(await phone.evaluate(() => JSON.stringify(localStorage).includes("Opening precious words"))).toBe(true);
  } finally {
    await Promise.all(browsers.flatMap(browser => browser.contexts().map(context => context.close())));
    server.stop(true);
  }
}, 90000);

for (const width of [390, 1280]) test("Private offers the device draft at " + width, async () => {
  const id = crypto.randomUUID();
  const note = { _id: id, title: "Lakes", body: "Blue water", pageType: "plain" };
  let moved = false;
  const entry = { id, title: note.title, body: note.body, kind: "page", day: "2026-01-01", rev: 1, tags: "", score: null };
  const server = serve({
    hostname: "127.0.0.1", port: 0,
    async fetch(req) {
      const path = new URL(req.url).pathname;
      if (path === "/row") return Response.json(moved ? null : note);
      if (path === "/api/flow/pages") {
        const input = await req.json();
        if (input.account !== "example") return Response.json({ entries: [], ordinary: true, removed: false });
        if (input.op === "private.move") moved = true;
        if (input.op === "private.save") {
          if (input.rev !== entry.rev) return Response.json({ error: "conflict" }, { status: 409 });
          entry.rev++;
          entry.body = input.body;
        }
        return Response.json({ entry, entries: moved ? [entry] : [], moved: moved ? id : null, ordinary: !moved });
      }
      if (path === "/app.js") return new Response(js, { headers: { "Content-Type": "application/javascript" } });
      if (path === "/tracking" || path.startsWith("/week/") || path.startsWith("/notes/"))
        return new Response('<!doctype html><meta charset=utf-8><body><script src="/app.js"></script>', { headers: { "Content-Type": "text/html" } });
      return Response.json([]);
    },
  });
  const [a, b] = await Promise.all(browsers.map(browser => browser.newPage({ viewport: { width, height: 844 } })));
  const path = server.url + "notes/" + id;
  const open = async (tab: typeof a) => {
    await tab.goto(server.url + "tracking");
    await tab.getByRole("button", { name: "Private pages and log" }).click();
    await tab.getByRole("button", { name: "New private page" }).waitFor();
  };
  try {
    for (const tab of [a, b]) {
      tab.setDefaultTimeout(5000);
      tab.on("dialog", d => d.accept());
    }
    await a.goto(path);
    await a.getByText("Markdown source", { exact: true }).click();
    await a.context().setOffline(true);
    await a.getByLabel("Edit the whole page").fill("Green water");
    await open(b);
    await b.getByText("Make a saved page or journal entry private").click();
    await b.getByRole("button", { name: "Show saved pages" }).click();
    await b.getByRole("button", { name: "Make private · Lakes" }).click();
    await b.getByText("Moved to Private.").waitFor();
    await a.context().setOffline(false);
    for (const again of [false, true]) {
      if (again) await a.reload();
      await a.getByText(/This page is now in Private/).waitFor();
      expect(await a.locator("textarea").count()).toBe(0);
      expect(await a.locator("body").innerText()).not.toContain("Green water");
    }
    await a.evaluate(() => localStorage.setItem("testAccount", "second"));
    await open(a);
    const draft = a.getByLabel("Unsaved words", { exact: true });
    expect(await draft.count()).toBe(0);
    await a.evaluate(id => {
      localStorage.setItem("tempo:page:second:page:" + id, JSON.stringify({
        title: "Lakes", body: "Shared copy", inline: "", base: { title: "Lakes", body: "Blue water" },
      }));
    }, id);
    await a.goto(path);
    await a.getByText(/This page is no longer available/).waitFor();
    expect(await a.locator("textarea").count()).toBe(0);
    expect(await a.evaluate(() => JSON.stringify(localStorage).includes("Shared copy"))).toBe(true);
    await a.evaluate(() => localStorage.setItem("testAccount", "example"));
    await open(a);
    expect(await draft.inputValue()).toContain("Green water");
    await a.getByRole("button", { name: "Copy draft" }).click();
    await a.getByText(/Copied|Text selected/).waitFor();
    expect(entry.body).toBe("Blue water");
    await a.getByRole("button", { name: "Add to page" }).click();
    await draft.waitFor({ state: "detached" });
    expect(entry.body).toBe("Blue water\n\nLakes\n\nGreen water");
    expect(await a.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain("Green water");
    await a.evaluate(() => {
      localStorage.setItem("tempo:page:example:weekly:2026-01-05", JSON.stringify({
        title: "Lakes", body: "Weekly ending", inline: "One more line", base: { title: "Lakes", body: "Blue water" },
      }));
    });
    await a.goto(server.url + "week/2026-01-05");
    await a.getByText(/This page is now in Private/).waitFor();
    expect(await a.locator("textarea").count()).toBe(0);
    await open(a);
    expect(await draft.inputValue()).toContain("Weekly ending\n\nOne more line");
    await a.getByRole("button", { name: "Discard draft" }).click();
    expect(await draft.count()).toBe(1);
    await a.getByRole("button", { name: "Yes, discard" }).click();
    await draft.waitFor({ state: "detached" });
    expect(await a.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain("Weekly ending");
    expect(entry.rev).toBe(2);
  } finally {
    await Promise.all([a.context().close(), b.context().close()]);
    server.stop(true);
  }
}, 45000);
