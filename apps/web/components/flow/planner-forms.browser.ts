import { build } from "bun";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { chromium, type Browser, type Page } from "@playwright/test";
import { VERSION } from "../../lib/first-words";

const forms = [
  ["/notes/new", "Start blank", { title: "Light" }],
  ["/journal", "Add reflection", { title: "Evening", body: "First line\nSecond line" }],
  ["/routines", "Add routine", { title: "Pack", body: "Lens\nBag" }],
  ["/habits", "Add habit", { name: "Review", cadence: "weekly" }],
  ["/goals", "Add goal", { title: "Exhibit" }],
] as const;

async function bundleScript(view: string) {
  const bundle = await build({
    entrypoints: [import.meta.dir + "/planner-forms-fixture.tsx"],
    target: "browser",
    minify: true,
    define: { "process.env": '{"NODE_ENV":"production"}' },
    loader: { ".css": "text" },
    plugins: [{
      name: "planner-forms",
      setup(builder) {
        builder.onResolve({ filter: /planner-forms-fixture\.tsx$/ }, ({ path }) => ({
          path, namespace: "fixture",
        }));
        // The real sign-in check, with the practice account behind it.
        builder.onLoad({ filter: /flow\/adapter\.ts$/ }, () => ({
          loader: "js", contents: "export const browserAdapter = () => window.signInAdapter;",
        }));
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
          loader: "tsx", resolveDir: import.meta.dir, contents: `
            import {createRoot} from "react-dom/client";
            import {LocaleProvider} from "../providers/LocaleProvider";
            import {ThemeProvider} from "../providers/ThemeProvider";
            import {Workspace} from "./App";
            import {practice} from "../../lib/insforge/flow/practice";
            import {fail} from "../../lib/insforge/flow/contract";
            ${view}
          `,
        }));
      },
    }],
  });
  if (!bundle.success) throw new AggregateError(bundle.logs);
  return bundle.outputs[0].text();
}

test("new planner forms survive reload and rejected saves and stay with their owner", async () => {
  const js = await bundleScript(`
            const {client,account}=practice();
            account.user.id=window.owner;
            account.profile={...account.profile,onboardedAt:1};
            client.list=async()=>[];
            const uid=account.user.id;
            let reject=true;
            client.create=async(owner)=>{
              if(owner!==uid)fail("forbidden");
              if(reject){reject=false;fail("unavailable")}
              return crypto.randomUUID();
            };
            const exit=()=>{};
            createRoot(document.body).render(<LocaleProvider><ThemeProvider>
              <Workspace session={{client,account,status:"approved"}} path={location.pathname}
                mock={false} exit={exit} invalidate={exit} />
            </ThemeProvider></LocaleProvider>);
  `);
  const browser = await chromium.launch({
    executablePath: [chromium.executablePath(), "/usr/bin/chromium"].find(existsSync),
  });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const origin = "http://127.0.0.1";
    await page.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" })
        : route.abort()
    );
    page.on("dialog", dialog => dialog.accept());
    const session = { owner: crypto.randomUUID() };
    const open = async (path?: string) => {
      if (path) await page.goto(origin + path);
      else await page.reload();
      await page.evaluate(id => Object.defineProperty(window, "owner", { value: id }) && true, session.owner);
      await page.addScriptTag({ content: js });
      await page.locator(".content>fieldset").waitFor();
    };
    const field = (name: string) => page.locator(`form [name="${name}"]`).first();
    for (const [path, label, values] of forms) {
      await open(path);
      for (const [name, value] of Object.entries(values)) {
        if (name === "cadence") {
          await page.locator(`form [data-slot=select-trigger][data-name="${name}"]`).click();
          await page.locator(`[role=option][data-value="${value}"]`).click();
        } else await field(name).fill(value);
      }
      await open();
      for (const [name, value] of Object.entries(values)) expect(await field(name).inputValue()).toBe(value);
      const save = page.getByRole("button", { name: label, exact: true });
      await save.click();
      await page.locator("#flow-error").waitFor();
      for (const [name, value] of Object.entries(values)) expect(await field(name).inputValue()).toBe(value);
      await save.click();
      await page.locator(".undo,.saved").first().waitFor();
      await open(path);
      const text = field(Object.keys(values)[0]);
      expect(await text.inputValue()).toBe("");
      await text.fill("Private draft");
      session.owner = crypto.randomUUID();
      await open();
      expect(await text.inputValue()).toBe("");
    }
  } finally {
    await browser.close();
  }
}, 120000);

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch({
    executablePath: [chromium.executablePath(), "/usr/bin/chromium"].find(existsSync),
  });
});
afterAll(async () => { await browser?.close(); });

// Hold the actual practice write (or its HTTP reply) until the next edit is visible.
const noteId = "11111111-1111-4111-8111-111111111111";
const proposal = {
  id: crypto.randomUUID(), kind: "page", title: "Garden", why: "Requested",
  payload: { noteId, before: "Seeds", after: "Plants" }, status: "pending",
  confidence: 1, from: { area: "coach", id: noteId }, createdAt: 1, undoUntil: null,
};
let slowScript: Promise<string>;
async function slowPage(path: string, operation: string) {
  slowScript ??= bundleScript(`
    import { UniversalChat } from "../chat/UniversalChat";
    import { LiveFlow } from "./Auth";
    import { memoryStore } from "../../lib/projects/store";
    // Reopen the expired tab as the same practice user.
    const random=crypto.randomUUID.bind(crypto);
    if(window.practiceOwner) crypto.randomUUID=()=>window.practiceOwner;
    const {client,account}=practice();
    if(window.practiceOwner) crypto.randomUUID=random;
    const uid=account.user.id;
    await client.updateProfile(uid, {onboardedAt:1, name:"Alice"});
    await client.create(uid,"notes",{id:"${noteId}",title:"Garden",body:location.search==="?retry" ? "Seeds\\n\\nSoil" : "Seeds",pageType:"plain"});
    // When the account got each name. A read that brings it back started then.
    const named=new Map([["Alice", performance.now()]]);
    const updateProfile=client.updateProfile;
    client.updateProfile=async(...args)=>{
      if(args[1].name) await window.pause("name");
      const out=await updateProfile(...args);
      if(args[1].name) named.set(args[1].name, performance.now());
      return out;
    };
    const create=client.create;
    // The practice client sends quick adds to memoryStore. A plain copy
    // exercises the other screens with their intercepted HTTP operations.
    const ids=[];
    window.savedTasks=()=>ids.map(id=>{
      const task=memoryStore.task(id);
      return task && {title:task.title,doOn:task.doOn};
    });
    client.create=async(...args)=>{
      if(args[1]==="tasks") await window.pause("task");
      const id=await create(...args);
      if(args[1]==="tasks") ids.push(id);
      return id;
    };
    const list=client.list;
    client.list=async(...args)=>{
      if(args[1]==="user_preferences" && (await list(...args))[0]?.timeZone==="Europe/Paris")
        await window.pause("zone reload");
      if(args[1]==="notes" && document.body.dataset.failNotes) fail("unavailable");
      const rows=await list(...args);
      // The answer is made, and takes its time.
      if(args[1]==="user_preferences" && window.slowZoneRead) await window.slowZoneRead.promise;
      return rows;
    };
    const update=client.update;
    client.update=async(...args)=>{
      if(args[1]==="user_preferences" && window.slowZoneSave) await window.slowZoneSave.promise;
      return update(...args);
    };
    window.signInAdapter={
      async restore(){
        const account=await client.account();
        window.signInsRead=(window.signInsRead ?? 0)+1;
        if(window.slowSignIn) await window.slowSignIn.promise;
        return {status:"approved",client:{...client},account};
      },
      verify:async()=>true,
      signOut:async()=>{},
      subscribe(ask){ addEventListener("played-sign-in",ask); return ()=>removeEventListener("played-sign-in",ask); },
    };
    window.writeName=name=>updateProfile(uid,{name});
    window.changeNote=body=>client.update(uid,"notes","${noteId}",{body});
    const exit=()=>{};
    const view=location.search==="?signin" ? <LiveFlow path={location.pathname}/> : location.pathname==="/chat" ? <UniversalChat/> :
      <Workspace session={{client:location.search === "?practice" ? client : {...client},account:await client.account(),status:"approved"}}
        path={location.pathname} mock={false} exit={exit} invalidate={exit}/>;
    const root=createRoot(document.body);
    window.savedName=async()=>(await client.account()).profile.name;
    let openings=0;
    window.reopenSettings=async()=>{
      const readAt=performance.now();
      const fresh=await client.account();
      root.render(<LocaleProvider><ThemeProvider><Workspace key={"again"+(++openings)}
        session={{client:{...client},account:fresh,status:"approved",readAt}}
        path="/settings" mock={false} exit={exit} invalidate={exit}/></ThemeProvider></LocaleProvider>);
      return fresh.profile.name;
    };
    // A sign-in check that read the account before the last save answers after it. A name the account never had is new.
    window.lateAccount=async(name, readAt=named.get(name) ?? performance.now())=>{
      const fresh=await client.account();
      root.render(<LocaleProvider><ThemeProvider><Workspace
        session={{client:location.search === "?practice" ? client : {...client},account:{...fresh,profile:{...fresh.profile,name}},status:"approved",readAt}}
        path={location.pathname} mock={false} exit={exit} invalidate={exit}/></ThemeProvider></LocaleProvider>);
    };
    // Another device, and a sign-in check that reads what it wrote.
    window.otherDevice=async(name)=>{
      await updateProfile(uid,{name});
      await window.lateAccount(name, performance.now());
    };
    window.savedZone=async()=>(await list(uid,"user_preferences"))[0]?.timeZone;
    window.otherZone=async(timeZone)=>update(uid,"user_preferences",(await list(uid,"user_preferences"))[0]._id,{timeZone});
    root.render(<LocaleProvider><ThemeProvider>{view}</ThemeProvider></LocaleProvider>);
  `);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(12000);
  page.on("pageerror", e => console.error(e.message));
  const held = Promise.withResolvers<void>();
  const pause = async (op: string) => {
    if (op !== (operation === "expired task" ? "task" : operation)) return;
    await page.evaluate(() => { document.body.dataset.waiting = "yes"; });
    await held.promise;
  };
  await page.exposeFunction("pause", pause);
  const script = await slowScript;
  let hours = { start: "09:00", end: "17:00" };
  let opened = false;
  const reach = { morningAt: "08:00", eveningAt: "20:00", quietFrom: "23:00", quietTo: "06:00" };
  await page.route("**/*", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== "http://127.0.0.1") return route.abort();
    if (req.resourceType() === "document")
      return route.fulfill({ contentType: "text/html", body: '<!doctype html><body><script type="module" src="/app.js"></script>' });
    if (url.pathname === "/app.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (url.pathname === "/api/sources/upload") {
      await pause("upload");
      return route.fulfill({ json: { source: { id: crypto.randomUUID(), name: "garden.txt", status: "ready" } } });
    }
    const input = req.method() === "POST" ? req.postDataJSON() : {};
    const { op } = input;
    if (op === "work_hours" && !input.start) return route.fulfill({ json: hours });
    if (op === "save_tasks" && operation === "retry") {
      if (input.before === "Seeds\n\nSoil") {
        await page.evaluate(() => Reflect.get(window, "changeNote")("Plants\n\nSoil"));
        return route.fulfill({ status: 409, json: { error: "stale" } });
      }
      await pause("retry");
      await page.evaluate(async body => {
        await Reflect.get(window, "changeNote")(body);
        document.body.dataset.saved = body;
      }, input.body);
      return route.fulfill({ json: { saved: true, noteId } });
    }
    if (op === "settings" && input.change) {
      await pause("reminder");
      Object.assign(reach, input.change);
      return route.fulfill({ json: { settings: { ...reach } } });
    }
    await pause(op);
    if (op === "work_hours") hours = { start: input.start, end: input.end };
    if (op === "proposals.accept" || op === "proposals.undo") {
      const undo = op === "proposals.undo";
      await page.evaluate(body => Reflect.get(window, "changeNote")(body), undo ? "Seeds" : "Plants");
      return route.fulfill({ json: { proposal: { ...proposal, status: undo ? "undone" : "accepted", undoUntil: Date.now()+60000 } } });
    }
    const replies: Record<string, unknown> = {
      first_words: { owner: input.owner, version: VERSION, allowed: true },
      "proposals.list": { proposals: [proposal] },
      settings: { settings: reach },
      work_hours: { ...input, blocks: [] },
      threads: { chats: input.archived ? [] : [{ id: noteId, title: "Other thread", updatedAt: Date.now() }] },
      open: { chat: { id: noteId, turns: [{ role: "user", content: "Other message" }] } },
    };
    if (op === "open" && operation === "partial chat" && !opened) {
      opened = true;
      return route.fulfill({ json: { chat: { id: noteId, extrasUnavailable: true, turns: [{ role: "user", content: "Other message" }] } } });
    }
    return route.fulfill({ json: replies[op] ?? {} });
  });
  if (operation === "expired task") {
    await page.addInitScript(() => {
      const owner = crypto.randomUUID();
      Object.assign(window, { practiceOwner: owner });
      const draft = { title: "Seeds", fields: {
        id: crypto.randomUUID(), sentTitle: "Seeds", doOn: "2032-05-04", picked: "yes",
      } };
      sessionStorage.setItem("tempo:flow:tab:v1", JSON.stringify({
        owner, savedAt: Date.now() - 3 * 3600000,
        data: JSON.stringify({ pages: [["form:add:inbox", draft]] }),
      }));
    });
  }
  await page.goto("http://127.0.0.1" + path);
  return {
    page, waiting: () => page.locator("body[data-waiting]").waitFor(),
    release: () => held.resolve(),
    done: () => page.locator('.content>fieldset[aria-busy="false"]').waitFor(),
  };
}

for (const action of ["accept", "undo"]) {
  test(`page keeps typing during Coach ${action}`, async () => {
    const { page, waiting, release, done } = await slowPage("/notes/" + noteId, "proposals." + action);
    const card = page.locator("[data-component=ProposalCard]");
    const editor = page.locator(".page-paper [contenteditable=true]").first();
    await editor.waitFor();
    await card.getByText("Accept", { exact: true }).click();
    if (action === "undo") {
      await done();
      await card.getByText("Undo", { exact: true }).click();
    }
    await waiting();
    await editor.click();
    await page.keyboard.press("End");
    await page.keyboard.type(" for spring");
    expect(await editor.innerText()).toContain("for spring");
    release();
    await done();
    const draft = page.locator("article").filter({ hasText: "Your draft" });
    expect(await draft.innerText()).toContain("for spring");
    await draft.getByText("Keep my draft").waitFor();
    await page.close();
  }, 30000);
}

test("queued tasks keep the picked day and literal title", async () => {
  const { page, waiting, release } = await slowPage("/tasks?practice", "task");
  const doOn = "2032-05-04";
  await page.locator("input[name=do]").fill(doOn);
  await page.locator("input[name=task]").fill("Seeds");
  await page.locator("input[name=task]").press("Enter");
  await waiting();
  await page.locator("input[name=nextTask]").fill("Plants tomorrow");
  await page.locator("input[name=nextTask]").press("Enter");
  await page.getByText("Waiting to save: Plants tomorrow").waitFor();
  release();
  await page.locator("input[name=task]").waitFor();
  await page.waitForFunction(() => Reflect.get(window, "savedTasks")().filter(Boolean).length >= 2);
  const tasks = await page.evaluate(() => Reflect.get(window, "savedTasks")());
  expect(tasks).toEqual([{ title: "Seeds", doOn }, { title: "Plants tomorrow", doOn }]);
  await page.close();
}, 30000);

test("working hours keep the newer time during save", async () => {
  const { page, waiting, release, done } = await slowPage("/settings", "work_hours");
  const field = page.getByLabel("Work starts");
  await field.fill("08:00");
  await page.getByText("Save working hours", { exact: true }).click();
  await waiting();
  await field.fill("07:00");
  release();
  await done();
  expect(await field.inputValue()).toBe("07:00");
  await page.close();
}, 30000);

test("a delayed upload stays out of the next conversation", async () => {
  const { page, waiting, release } = await slowPage("/chat", "upload");
  await page.locator('input[type=file]').setInputFiles({
    name: "garden.txt", mimeType: "text/plain", buffer: Buffer.from("Seeds"),
  });
  await waiting();
  await page.getByText("Other thread", { exact: true }).click();
  await page.getByText("Other message", { exact: true }).waitFor();
  release();
  await page.getByText("Add a file", { exact: true }).waitFor();
  expect(await page.getByText("garden.txt", { exact: false }).count()).toBe(0);
  await page.close();
}, 30000);

test("an upload belongs to its conversation, and its late end changes nothing in the next", async () => {
  const { page } = await slowPage("/chat", "nothing");
  const uploads: PromiseWithResolvers<void>[] = [];
  const sent: string[] = [];
  page.on("request", r => { if (r.postData()?.includes("My question")) sent.push(r.url()); });
  await page.route("**/api/sources/upload", async route => {
    const mine = Promise.withResolvers<void>();
    const name = `garden-${uploads.push(mine)}.txt`;
    await mine.promise;
    await route.fulfill({ json: { source: { id: crypto.randomUUID(), name, status: "ready" } } });
  });
  const pick = () => page.locator("input[type=file]").setInputFiles({
    name: "garden.txt", mimeType: "text/plain", buffer: Buffer.from("Seeds"),
  });
  const add = page.getByRole("button", { name: "Add a file", exact: true });
  const adding = page.getByRole("button", { name: "Adding", exact: false });
  await pick();
  await adding.waitFor();
  await page.getByText("Other thread", { exact: true }).click();
  await page.getByText("Other message", { exact: true }).waitFor();
  expect(await add.isEnabled()).toBe(true);
  await pick();
  await adding.waitFor();
  expect(uploads).toHaveLength(2);
  // The first upload ends. The second one, of this chat, still runs.
  const first = page.waitForResponse(r => r.url().endsWith("/upload"));
  uploads[0].resolve();
  await (await first).finished();
  await page.waitForTimeout(100);
  expect(await adding.count()).toBe(1);
  expect(await page.getByText("garden-1.txt", { exact: false }).count()).toBe(0);
  uploads[1].resolve();
  await page.getByText("garden-2.txt", { exact: false }).first().waitFor();
  // A new chat with an upload left behind can send at once.
  await pick();
  await adding.waitFor();
  await page.getByText("Other thread", { exact: true }).click();
  await add.waitFor();
  await page.locator("form textarea").fill("My question");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await page.waitForTimeout(200);
  expect(sent).toHaveLength(1);
  uploads[2].resolve();
  await page.close();
}, 30000);

for (const end of ["500", "abort"])
  for (const when of ["while the next chat opens", "after the next chat opened"])
    test(`an upload that fails ${when} says nothing there (${end})`, async () => {
      const { page, waiting, release } = await slowPage("/chat", "open");
      const uploads: PromiseWithResolvers<void>[] = [];
      await page.route("**/api/sources/upload", async route => {
        const mine = Promise.withResolvers<void>();
        uploads.push(mine);
        await mine.promise;
        if (end === "abort") await route.abort();
        else await route.fulfill({ status: 500, json: {} });
      });
      const pick = () => page.locator("input[type=file]").setInputFiles({
        name: "garden.txt", mimeType: "text/plain", buffer: Buffer.from("Seeds"),
      });
      const adding = page.getByRole("button", { name: "Adding", exact: false });
      const warning = page.getByRole("alert").filter({ hasText: "That file didn" });
      const fail = async () => {
        const upload = (r: { url: () => string }) => r.url().endsWith("/api/sources/upload");
        const over = end === "abort" ? page.waitForEvent("requestfailed", upload) : page.waitForEvent("requestfinished", upload);
        uploads.shift()?.resolve();
        await over;
        await page.waitForTimeout(100);
      };
      const opened = page.getByText("Other message", { exact: true });
      await pick();
      await adding.waitFor();
      await page.getByText("Other thread", { exact: true }).click();
      await waiting();
      if (when.startsWith("while")) await fail();
      release();
      await opened.waitFor();
      if (when.startsWith("after")) await fail();
      expect(await warning.count()).toBe(0);
      // A failure of this chat's own upload is said, and stays.
      await pick();
      await adding.waitFor();
      await fail();
      await warning.waitFor();
      expect(await warning.count()).toBe(1);
      await page.close();
    }, 30000);

test("a chat without its cards says so until they load", async () => {
  const { page } = await slowPage("/chat", "partial chat");
  const notice = page.getByText("Some cards or sources didn’t load. Reopen this chat to try again.");
  const chat = page.getByText("Other thread", { exact: true });
  await chat.click();
  await notice.first().waitFor();
  expect(await page.getByText("Other message", { exact: true }).count()).toBe(1);
  await chat.click();
  await notice.first().waitFor({ state: "detached" });
  expect(await page.getByText("Other message", { exact: true }).count()).toBe(1);
  await page.close();
}, 30000);

test("returning to the original name during save survives reopening settings", async () => {
  const { page, waiting, release, done } = await slowPage("/settings", "name");
  const field = page.getByLabel("Display name", { exact: true });
  expect(await field.inputValue()).toBe("Alice");
  await field.fill("Bob");
  await field.blur();
  await waiting();
  await field.fill("Alice");
  release();
  await done();
  const previous = await field.elementHandle();
  expect(await page.evaluate(() => Reflect.get(window, "reopenSettings")())).toBe("Bob");
  await page.waitForFunction(node => !node?.isConnected, previous);
  expect(await field.inputValue()).toBe("Alice");
  await page.close();
}, 30000);

test("failed refresh keeps the last successful page", async () => {
  const { page } = await slowPage("/notes/" + noteId, "refresh");
  const editor = page.locator(".page-paper [contenteditable=true]").first();
  await editor.waitFor();
  expect(await editor.innerText()).toContain("Seeds");
  await page.evaluate(async () => {
    await Reflect.get(window, "changeNote")("Plants");
    window.dispatchEvent(new Event("focus"));
  });
  await editor.filter({ hasText: "Plants" }).waitFor();
  await page.evaluate(() => {
    document.body.dataset.failNotes = "yes";
    window.dispatchEvent(new Event("focus"));
  });
  await page.getByText("Couldn’t refresh this page.", { exact: false }).waitFor();
  expect(await editor.innerText()).toContain("Plants");
  await page.close();
}, 30000);

test("typing during a stale page retry keeps remote prose on the next save", async () => {
  const { page, waiting, release, done } = await slowPage("/notes/" + noteId + "?retry", "retry");
  const editor = page.locator(".page-paper [contenteditable=true]").first();
  const save = page.getByRole("button", { name: "Save page" });
  await editor.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" here");
  await page.locator("[data-page-draft]").waitFor();
  await save.click();
  await waiting();
  await editor.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" today");
  release();
  await done();
  expect(await editor.innerText()).toContain("Plants");
  expect(await editor.innerText()).toContain("Soil here today");
  await save.click();
  await done();
  expect(await page.evaluate(() => document.body.dataset.saved)).toBe("Plants\n\nSoil here today");
  await page.close();
}, 30000);

test("working hours keep a return to the original time after reopening", async () => {
  const { page, waiting, release, done } = await slowPage("/settings", "work_hours");
  const field = page.getByLabel("Work starts");
  expect(await field.inputValue()).toBe("09:00");
  await field.fill("08:00");
  await page.getByText("Save working hours", { exact: true }).click();
  await waiting();
  await field.fill("09:00");
  release();
  await done();
  const previous = await field.elementHandle();
  await page.evaluate(() => Reflect.get(window, "reopenSettings")());
  await page.waitForFunction(node => !node?.isConnected, previous);
  expect(await field.inputValue()).toBe("09:00");
  await page.close();
}, 30000);

test("time zone typed after the write survives the delayed reload", async () => {
  const { page, waiting, release, done } = await slowPage("/settings", "zone reload");
  const field = page.locator("input[name=zone]");
  const original = await field.inputValue();
  expect(original).not.toBe("Europe/Paris");
  await field.fill("Europe/Paris");
  await field.blur();
  await waiting();
  await field.fill(original);
  release();
  await done();
  const previous = await field.elementHandle();
  await page.evaluate(() => Reflect.get(window, "reopenSettings")());
  await page.waitForFunction(node => !node?.isConnected, previous);
  expect(await field.inputValue()).toBe(original);
  await page.close();
}, 30000);

for (const [label, first, later] of [
  ["Morning plan", "07:00", "06:30"],
  ["Evening wrap-up", "21:00", "20:00"],
  ["Quiet from", "22:00", "22:30"],
  ["Quiet until", "05:00", "06:00"],
]) {
  test(`${label} keeps the time typed during its save`, async () => {
    const { page, waiting, release, done } = await slowPage("/settings", "reminder");
    const field = page.getByLabel(label, { exact: true });
    await field.fill(first);
    await field.blur();
    await waiting();
    await field.fill(later);
    release();
    await done();
    expect(await field.inputValue()).toBe(later);
    // Leaving and coming back keeps it, and leaving the field saves it.
    const previous = await field.elementHandle();
    await page.evaluate(() => Reflect.get(window, "reopenSettings")());
    await page.waitForFunction(node => !node?.isConnected, previous);
    expect(await field.inputValue()).toBe(later);
    await field.focus();
    await field.blur();
    await page.getByText("Saved", { exact: true }).first().waitFor();
    await done();
    await page.reload();
    expect(await field.inputValue()).toBe(later);
    await page.close();
  }, 30000);
}

test("a reminder time put back while it saves is saved as well, and Undo knows the one before", async () => {
  const { page, waiting, release, done } = await slowPage("/settings", "reminder");
  const field = page.getByLabel("Morning plan", { exact: true });
  await field.fill("07:00");
  await field.blur();
  await waiting();
  await field.fill("08:00");
  const second = page.waitForResponse(r => r.request().postData()?.includes('"morningAt":"08:00"') ?? false);
  await field.blur();
  release();
  await second;
  await done();
  expect(await field.inputValue()).toBe("08:00");
  await page.locator("[data-setting]").filter({ has: field }).getByText("Undo", { exact: true }).click();
  await page.waitForFunction(node => (node as HTMLInputElement | null)?.value === "07:00", await field.elementHandle());
  await page.close();
}, 30000);

/** The queue starts the next save right after the last one, so look twice. */
async function quiet(page: Page, done: () => Promise<void>) {
  await done();
  await page.waitForTimeout(300);
  await done();
}

test("a time changed and put back while another save blocks the queue is saved as shown", async () => {
  const { page, waiting, release, done } = await slowPage("/settings", "name");
  const field = page.getByLabel("Morning plan", { exact: true });
  const evening = page.getByLabel("Evening wrap-up", { exact: true });
  const name = page.getByLabel("Display name", { exact: true });
  await field.waitFor();
  await name.fill("Bob");
  await name.blur();
  await waiting();
  for (const time of ["09:00", "08:00"]) {
    await field.fill(time);
    await field.blur();
  }
  // An emptied field goes back to the time that will be saved.
  for (const time of ["21:00", ""]) {
    await evening.fill(time);
    await evening.blur();
  }
  expect(await field.inputValue()).toBe("08:00");
  expect(await evening.inputValue()).toBe("21:00");
  release();
  await quiet(page, done);
  expect(await field.inputValue()).toBe("08:00");
  expect(await evening.inputValue()).toBe("21:00");
  // Nothing is left as a draft, so a reload shows what the server has.
  expect(await page.evaluate(() => sessionStorage.getItem("tempo:flow:tab:v1") ?? "")).not.toContain("settings:");
  await page.reload();
  await field.waitFor();
  expect(await field.inputValue()).toBe("08:00");
  expect(await evening.inputValue()).toBe("21:00");
  await page.close();
}, 30000);

test("a name changed and put back while another save blocks the queue is saved as shown", async () => {
  const { page, waiting, release, done } = await slowPage("/settings", "reminder");
  const field = page.getByLabel("Morning plan", { exact: true });
  const name = page.getByLabel("Display name", { exact: true });
  await field.fill("07:00");
  await field.blur();
  await waiting();
  for (const next of ["Bob", "Alice"]) {
    await name.fill(next);
    await name.blur();
  }
  release();
  await quiet(page, done);
  expect(await name.inputValue()).toBe("Alice");
  expect(await page.evaluate(() => Reflect.get(window, "savedName")())).toBe("Alice");
  await page.close();
}, 30000);

test("an account that was read before a save does not bring the old name back", async () => {
  const { page, waiting, release, done } = await slowPage("/settings", "name");
  const field = page.getByLabel("Display name", { exact: true });
  await field.fill("Bob");
  await field.blur();
  await waiting();
  await field.fill("Carol");
  await field.blur();
  release();
  await page.waitForFunction(async () => (await Reflect.get(window, "savedName")()) === "Carol");
  await done();
  for (const old of ["Bob", "Alice"]) {
    await page.evaluate(name => Reflect.get(window, "lateAccount")(name), old);
    await page.waitForTimeout(200);
    expect(await field.inputValue()).toBe("Carol");
  }
  // A name that nobody replaced here comes from another device and is shown.
  await page.evaluate(() => Reflect.get(window, "lateAccount")("Dana"));
  await page.waitForFunction(node => (node as HTMLInputElement | null)?.value === "Dana", await field.elementHandle());
  await page.close();
}, 30000);

const undoOf = (page: Page, field: ReturnType<Page["getByLabel"]>) =>
  page.locator("[data-setting]").filter({ has: field }).getByText("Undo", { exact: true });
async function openAgain(page: Page, field: ReturnType<Page["getByLabel"]>) {
  const before = await field.elementHandle();
  await page.evaluate(() => Reflect.get(window, "reopenSettings")());
  await page.waitForFunction(node => !node?.isConnected, before);
  await field.waitFor();
}

test("a name put back on another device is shown, and Undo writes that one", async () => {
  const { page, done } = await slowPage("/settings", "nothing");
  const field = page.getByLabel("Display name", { exact: true });
  const shows = async (name: string) => page.waitForFunction(([node, value]) =>
    (node as HTMLInputElement).value === value, [await field.elementHandle(), name] as const);
  const save = async (name: string) => {
    await field.fill(name);
    await field.blur();
    await quiet(page, done);
  };
  await save("Bob");
  await save("Carol");
  for (const name of ["Dana", "Bob"]) {
    await page.evaluate(n => Reflect.get(window, "otherDevice")(n), name);
    await shows(name);
  }
  // A read that Bob overtook brings nothing back.
  await page.evaluate(() => Reflect.get(window, "lateAccount")("Carol"));
  await page.waitForTimeout(200);
  expect(await field.inputValue()).toBe("Bob");
  await save("Eve");
  expect(await page.evaluate(() => Reflect.get(window, "savedName")())).toBe("Eve");
  await undoOf(page, field).click();
  await shows("Bob");
  await quiet(page, done);
  expect(await page.evaluate(() => Reflect.get(window, "savedName")())).toBe("Bob");
  // Typed words stay, whatever a new read says.
  await field.fill("Frida");
  await page.evaluate(() => Reflect.get(window, "otherDevice")("Dana"));
  await page.waitForTimeout(200);
  expect(await field.inputValue()).toBe("Frida");
  await page.close();
}, 30000);

test("a name being typed stays when one read brings the same name and the next read another", async () => {
  const { page, done } = await slowPage("/settings", "nothing");
  const field = page.getByLabel("Display name", { exact: true });
  await field.fill("Bob");
  for (const name of ["Bob", "Dana"]) {
    await page.evaluate(n => Reflect.get(window, "otherDevice")(n), name);
    await page.waitForTimeout(200);
    expect(await field.inputValue()).toBe("Bob");
  }
  // Leaving the field saves it, and Undo knows the name from the last read.
  await field.blur();
  await quiet(page, done);
  expect(await page.evaluate(() => Reflect.get(window, "savedName")())).toBe("Bob");
  await undoOf(page, field).click();
  await quiet(page, done);
  expect(await page.evaluate(() => Reflect.get(window, "savedName")())).toBe("Dana");
  expect(await field.inputValue()).toBe("Dana");
  await page.close();
}, 30000);

test("the sign-in check that started before a save does not bring the old name back, and the next one is believed", async () => {
  const { page, done } = await slowPage("/settings?signin", "nothing");
  const field = page.getByLabel("Display name", { exact: true });
  const reads = () => page.evaluate(() => Number(Reflect.get(window, "signInsRead")));
  const check = async () => {
    const before = await reads();
    await page.evaluate(() => void dispatchEvent(new Event("played-sign-in")));
    await page.waitForFunction(n => Number(Reflect.get(window, "signInsRead")) > n, before);
  };
  const save = async (name: string) => {
    await field.fill(name);
    await field.blur();
    await quiet(page, done);
  };
  await save("Bob");
  await page.evaluate(() => { Reflect.set(window, "slowSignIn", Promise.withResolvers()); });
  await check();
  await save("Carol");
  await page.evaluate(() => {
    Reflect.get(window, "slowSignIn").resolve();
    Reflect.deleteProperty(window, "slowSignIn");
  });
  await quiet(page, done);
  expect(await field.inputValue()).toBe("Carol");
  await page.evaluate(() => Reflect.get(window, "writeName")("Bob"));
  await check();
  await page.waitForFunction(node => (node as HTMLInputElement | null)?.value === "Bob", await field.elementHandle());
  await page.close();
}, 30000);

test("a time zone stays when Settings opens during its save and reads the zone before it", async () => {
  const { page, done } = await slowPage("/settings", "nothing");
  const field = page.getByLabel("Time zone", { exact: true });
  const hold = (name: string) => page.evaluate(n => { Reflect.set(window, n, Promise.withResolvers()); }, name);
  const end = (name: string) => page.evaluate(n => {
    Reflect.get(window, n).resolve();
    Reflect.deleteProperty(window, n);
  }, name);
  await field.fill("Europe/Berlin");
  await field.blur();
  await quiet(page, done);
  await hold("slowZoneSave");
  await field.fill("Europe/Madrid");
  await field.blur();
  await hold("slowZoneRead");
  const before = await field.elementHandle();
  await page.evaluate(() => Reflect.get(window, "reopenSettings")());
  await page.waitForFunction(node => !node?.isConnected, before);
  await page.waitForTimeout(100);
  await end("slowZoneSave");
  await page.waitForFunction(async () => (await Reflect.get(window, "savedZone")()) === "Europe/Madrid");
  await page.waitForTimeout(100);
  await end("slowZoneRead");
  await field.waitFor();
  await quiet(page, done);
  expect(await field.inputValue()).toBe("Europe/Madrid");
  await page.close();
}, 30000);

test("a time zone put back on another device is shown when Settings opens, and Undo writes that one", async () => {
  const { page, done } = await slowPage("/settings", "nothing");
  const field = page.getByLabel("Time zone", { exact: true });
  const zone = () => page.evaluate(() => Reflect.get(window, "savedZone")());
  const save = async (name: string) => {
    await field.fill(name);
    await field.blur();
    await quiet(page, done);
  };
  await save("Europe/Berlin");
  await save("Europe/Madrid");
  for (const name of ["Asia/Tokyo", "Europe/Berlin"]) {
    await page.evaluate(n => Reflect.get(window, "otherZone")(n), name);
    await openAgain(page, field);
    await quiet(page, done);
    expect(await field.inputValue()).toBe(name);
  }
  await save("Europe/Rome");
  expect(await zone()).toBe("Europe/Rome");
  await undoOf(page, field).click();
  await quiet(page, done);
  expect(await zone()).toBe("Europe/Berlin");
  expect(await field.inputValue()).toBe("Europe/Berlin");
  await page.close();
}, 30000);

for (const [label, key] of [
  ["Morning plan", "morningAt"], ["Evening wrap-up", "eveningAt"], ["Quiet from", "quietFrom"], ["Quiet until", "quietTo"],
]) {
  test(`${label} put back on another device is shown when Settings opens, and Undo writes that one`, async () => {
    const { page, done } = await slowPage("/settings", "nothing");
    const field = page.getByLabel(label, { exact: true });
    const sent: string[] = [];
    let other: string | undefined;
    await page.route("**/api/**", async route => {
      const body = route.request().method() === "POST" ? route.request().postDataJSON() : {};
      if (body.op !== "settings") return route.fallback();
      if (body.change) {
        sent.push(body.change[key]);
        other = undefined;
      }
      if (body.change || !other) return route.fallback();
      const settings = { morningAt: "08:00", eveningAt: "20:00", quietFrom: "23:00", quietTo: "06:00", [key]: other };
      return route.fulfill({ json: { settings } });
    });
    const save = async (time: string) => {
      await field.fill(time);
      await field.blur();
      await quiet(page, done);
    };
    await save("09:00");
    await save("10:00");
    for (const time of ["12:00", "09:00"]) {
      other = time;
      await openAgain(page, field);
      await page.waitForTimeout(200);
      expect(await field.inputValue()).toBe(time);
    }
    await save("13:00");
    await undoOf(page, field).click();
    await quiet(page, done);
    expect(sent).toEqual(["09:00", "10:00", "13:00", "09:00"]);
    expect(await field.inputValue()).toBe("09:00");
    await page.close();
  }, 30000);

  test(`${label} stays when Settings opens during its save and reads the time before it`, async () => {
    const { page, waiting, release } = await slowPage("/settings", "reminder");
    const field = page.getByLabel(label, { exact: true });
    const asked = Promise.withResolvers<void>();
    const answer = Promise.withResolvers<void>();
    await field.fill("09:00");
    await field.blur();
    await waiting();
    const settings = { morningAt: "08:00", eveningAt: "20:00", quietFrom: "23:00", quietTo: "06:00" };
    await page.route("**/api/**", async route => {
      const body = route.request().method() === "POST" ? route.request().postDataJSON() : {};
      if (body.op !== "settings" || body.change) return route.fallback();
      asked.resolve();
      await answer.promise;
      return route.fulfill({ json: { settings } });
    });
    const before = await field.elementHandle();
    await page.evaluate(() => Reflect.get(window, "reopenSettings")());
    await page.waitForFunction(node => !node?.isConnected, before);
    await asked.promise;
    const saved = page.waitForResponse(r => r.request().postData()?.includes('"change"') ?? false);
    release();
    await (await saved).finished();
    await page.waitForTimeout(150);
    answer.resolve();
    await field.waitFor();
    await page.waitForTimeout(150);
    expect(await field.inputValue()).toBe("09:00");
    await page.close();
  }, 30000);
}

test("the original name typed after coming back during its save is kept", async () => {
  const { page, waiting, release, done } = await slowPage("/settings", "name");
  const field = page.getByLabel("Display name", { exact: true });
  async function reopen() {
    const previous = await field.elementHandle();
    const name = await page.evaluate(() => Reflect.get(window, "reopenSettings")());
    await page.waitForFunction(node => !node?.isConnected, previous);
    return name;
  }
  await field.fill("Bob");
  await field.blur();
  await waiting();
  expect(await reopen()).toBe("Alice");
  expect(await field.inputValue()).toBe("Bob");
  await field.fill("Alice");
  release();
  await done();
  await page.waitForFunction(async () => (await Reflect.get(window, "savedName")()) === "Bob");
  await reopen();
  expect(await field.inputValue()).toBe("Alice");
  await page.close();
}, 30000);

test("working hours edited in a reopened section survive the first save", async () => {
  const { page, waiting, release, done } = await slowPage("/settings", "work_hours");
  const field = page.getByLabel("Work starts");
  const search = page.getByLabel("Search settings");
  async function reopen() {
    await search.fill("theme");
    await field.waitFor({ state: "detached" });
    await search.fill("");
    await field.waitFor();
  }
  await field.fill("08:00");
  await page.getByText("Save working hours", { exact: true }).click();
  await waiting();
  await reopen();
  await field.fill("07:00");
  release();
  await done();
  await reopen();
  expect(await field.inputValue()).toBe("07:00");
  await page.close();
}, 30000);

test("queued tasks keep the picked day behind an expired task resend", async () => {
  const { page, waiting, release } = await slowPage("/tasks?practice", "expired task");
  await page.getByText("We could not confirm that Seeds", { exact: false }).waitFor();
  await page.locator("input[name=task]").press("Enter");
  await waiting();
  await page.locator("input[name=nextTask]").fill("Call Sam");
  await page.locator("input[name=nextTask]").press("Enter");
  await page.getByText("Waiting to save: Call Sam").waitFor();
  release();
  await page.waitForFunction(() => Reflect.get(window, "savedTasks")().filter(Boolean).length >= 2);
  const doOn = "2032-05-04";
  expect(await page.evaluate(() => Reflect.get(window, "savedTasks")())).toEqual([
    { title: "Seeds", doOn }, { title: "Call Sam", doOn },
  ]);
  await page.close();
}, 30000);
