import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launchChrome } from "./launch-chrome";

const web = join(import.meta.dir, "../../apps/web");
const tools = [
  ["SEARCH", "/search", "Search"],
  ["ROOMS", "/rooms?life=1", "Life rooms"],
  ["ADDONS", "/addons", "Add-ons"],
  ["STYLE", "/style", "Writing tools"],
  ["PLAY", "/play", "Play"],
  ["LOCAL", "/local", "On this device"],
  ["OFFLINE", "/offline", "Offline"],
] as const;

// Evaluate each build in a fresh module graph. Never change the test runner's switches.
function catalogue(enabled: string[], other = "0", form: "hosted" | "self" | "desktop" = "hosted") {
  const script = `
    import {createElement} from "react";
    import {renderToStaticMarkup} from "react-dom/server";
    import {routes, betaRoute, screens} from "./components/flow/routes";
    import {DestinationList, entries} from "./components/flow/shell/Directory";
    const list = entries(false, false);
    const html = renderToStaticMarkup(createElement(DestinationList, {list, choose(){}}));
    const paths = screens.map(key => routes[key].path).filter(path => betaRoute(path));
    console.log(JSON.stringify({paths, html, list, practice:entries(true, false)}));
  `;
  const result = Bun.spawnSync([process.execPath, "-e", script], {
    cwd: web,
    env: { ...Object.fromEntries(tools.map(([flag]) =>
      ["NEXT_PUBLIC_TEMPO_PART_" + flag, enabled.includes(flag) ? "1" : other])),
      NEXT_PUBLIC_TEMPO_SELF_HOST: form === "self" ? "1" : "0",
      NEXT_PUBLIC_TEMPO_DESKTOP: form === "desktop" ? "1" : "0" },
  });
  if (!result.success) throw new Error(result.stderr.toString());
  return JSON.parse(result.stdout.toString());
}

test("only exact, independent switches add destinations and buttons", () => {
  const off = catalogue([]);
  expect(catalogue([], "true")).toEqual(off);
  expect(catalogue([], "01")).toEqual(off);
  expect(off.paths).toContain("/search");
  expect(off.paths).toContain("/rooms");
  for (const [flag, path, name] of tools) {
    const on = catalogue([flag]);
    const added = on.paths.filter((p: string) => !off.paths.includes(p));
    expect(added).toEqual(["SEARCH", "OFFLINE", "LOCAL"].includes(flag) ? [] : [path]);
    expect(on.practice).toEqual(off.practice);
    if (flag === "OFFLINE") {
      expect(off.html).not.toContain('href="/offline"');
      expect(on.html).toContain('href="/offline"');
    } else if (flag === "LOCAL") {
      const button = 'aria-label="' + name + '"';
      expect(off.html).not.toContain(button);
      expect(on.html).not.toContain(button);
      for (const form of ["self", "desktop"] as const) {
        const shown = catalogue(["LOCAL"], "0", form);
        expect(shown.paths.filter((p: string) => !off.paths.includes(p))).toEqual(["/local"]);
        expect(shown.html.split(button)).toHaveLength(2);
      }
    } else {
      const button = 'aria-label="' + name + '"';
      if (flag !== "SEARCH") expect(off.html).not.toContain(button);
      expect(on.html.split(button)).toHaveLength(2);
    }
  }
}, 30000);

// Run the actual lazy components in a blank document. No server, site or device calls.
const fixture = `
import {createRoot} from "${web}/node_modules/react-dom/client.js";
import {createElement as h} from "${web}/node_modules/react/index.js";
import {Content} from "${web}/components/flow/registry";
import {Context} from "${web}/components/flow/ui";
import {Directory} from "${web}/components/flow/shell/Directory";
import {routes, betaRoute} from "${web}/components/flow/routes";
import {Drafts, openDrafts} from "${web}/components/flow/Pages";
import {template, ready} from "${web}/lib/parts/addons/piece";
import {empty as book} from "${web}/lib/parts/play/book";
import {empty} from "${web}/lib/parts/rooms/state";
import {example} from "${web}/lib/parts/rooms/policy";
import {calendar} from "${web}/lib/insforge/flow/dates";
const day = "2026-01-01";
const session = new Map();
Object.defineProperty(window, "sessionStorage", {value:{
  getItem:key=>session.get(key)??null, setItem:(key,value)=>session.set(key,value), removeItem:key=>session.delete(key)
}});
window.tempoShell = {version:"1",platform:"desktop"};
if (typeof crypto.randomUUID !== "function") {
  crypto.randomUUID = () => "00000000-0000-4000-8000-000000000001";
}
window.calls = [];
window.fetch = async (path, init) => {
  const {op} = JSON.parse(init.body);
  window.calls.push([path,op]);
  if(path==="/api/rooms/life") return Response.json({owner:"one",revision:1,book:example,existing:[],state:empty()});
  if(path==="/api/flow/play") return Response.json({version:1,data:{...book,settings:{...book.settings,on:true},
    stamps:[{day,id:"a",kind:"step"}],lastVisit:day}});
  if(path==="/api/flow/search" && op==="home") return Response.json({terms:[],saved:[],items:[]});
  if(path==="/api/chat" && op==="models") return Response.json({models:[]});
  if(path==="/api/chat" && op==="threads") return Response.json({chats:[]});
  return Response.json({error:"unavailable"},{status:503});
};
const root = createRoot(document.getElementById("root"));
let owner="one", drafts=openDrafts(owner);
const rows={tasks:[], notes:[], habits:[], habit_check_ins:[], focus_blocks:[], coach_settings:[],
  templates:[{_id:"a", ...template(ready(12))}]};
const write=()=>window.calls.push("save");
window.openScreen = (path, locale="en", reload=false, uid=owner) => {
  if(reload || uid!==owner) drafts=openDrafts(owner=uid);
  const {screen}=betaRoute(path);
  const go=key=>openScreen(routes[key].path);
  if(screen==="play") drafts.pages.set("play:word:"+day+":a",{title:"",inline:"editing"});
  const view={uid,screen,day,go,rows,account:{user:{id:uid}},mock:false,id:"",device:{},cal:{...calendar("UTC"),date:()=>day},
    prefs:{locale}, run:write, create:write, update:write, client:{list:async()=>[]}};
  root.render(h(Context.Provider,{value:view},h(Drafts.Provider,{value:drafts},
    screen==="command" ? h(Directory,{choose:go}) :
      h(Content,{key:screen+uid, screen, writingTools:h("output",null,"Host writing tools")}))));
};
openScreen("/command");
`;

async function bundle() {
  // Unit tests start at the repo root; packages and @/ live under apps/web.
  const script = `
    const web = ${JSON.stringify(web)};
    const fixture = ${JSON.stringify(fixture)};
    const build = await Bun.build({
      entrypoints: ["destinations.tsx"],
      format: "iife",
      target: "browser",
      tsconfig: "./tsconfig.json",
      define: { "process.env.NODE_ENV": '"production"' },
      loader: { ".css": "text" },
      plugins: [{
        name: "workspace fixture",
        setup(build) {
          build.onResolve({filter: /^destinations\\.tsx$/}, () => ({path:"destinations.tsx",namespace:"fixture"}));
          build.onLoad({filter: /.*/, namespace:"fixture"}, () => ({contents: fixture, loader:"js", resolveDir:web}));
          build.onResolve({filter: /^(\\.\\.\\/parts\\/(search\\/Search|rooms\\/Rooms|addons\\/Shelf|local\\/Local|play\\/Play)|\\.\\/Explore)$/},
            ({path, importer}) => importer.endsWith("/flow/registry.tsx") ?
              {path: "observed/" + path.split("/").at(-1), namespace:"observed"} : undefined);
          // The wrapper has a name of its own. With the path of the real file Bun sometimes took one for the other.
          const real = {Search:"parts/search", Rooms:"parts/rooms", Shelf:"parts/addons", Local:"parts/local", Play:"parts/play", Explore:"flow"};
          build.onLoad({filter: /.*/, namespace:"observed"}, ({path}) => {
            const name = path.split("/").at(-1);
            return {
              contents: "window.loaded.push(" + JSON.stringify(name + ".tsx") + "); export {" + (name === "Explore" ? "Explore" : "default") + "} from " +
                JSON.stringify(web + "/components/" + real[name] + "/" + name + ".tsx") + ";",
              loader:"js",
            };
          });
        },
      }],
    });
    if (!build.success) {
      console.error(build.logs.map(String).join("\\n"));
      process.exit(1);
    }
    process.stdout.write(await build.outputs[0].text());
  `;
  const result = Bun.spawnSync([process.execPath, "-e", script], { cwd: web });
  if (!result.success) throw new Error(result.stderr.toString() || result.stdout.toString());
  return result.stdout.toString();
}

test("workspace dispatch, keyboard, touch, result count, drafts and help before requests", async () => {
  const js = await bundle();
  const browser = await launchChrome({args:["--no-sandbox"]});
  try {
    const css = ["app/globals.css","app/tempo.css","components/flow/flow.css"]
      .map(path=>readFileSync(join(web,path),"utf8").replace(/^@import .*$/gm,"")).join("\n");
    const page = await browser.newPage();
    page.setDefaultTimeout(3000);
    await page.route("**/*", route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/offline") return route.fulfill({contentType:"text/html", body:"<h1>Offline</h1>"});
      if (route.request().resourceType() === "document")
        return route.fulfill({contentType:"text/html", body:"<main class=\"tf\" data-tempo-flow><div class=\"content\" id=\"root\"></div></main>"});
      return route.abort();
    });
    const errors: string[] = [];
    page.on("pageerror", e=>{errors.push(e.message); console.error(e.message);});
    const mount = async (on: boolean) => {
      await page.goto("https://tempo.test/command");
      await page.addStyleTag({content:css});
      const env = { ...Object.fromEntries(tools.map(([flag])=>["NEXT_PUBLIC_TEMPO_PART_"+flag,on?"1":"true"])),
        NEXT_PUBLIC_TEMPO_SELF_HOST: "0", NEXT_PUBLIC_TEMPO_DESKTOP: on ? "1" : "0" };
      await page.addScriptTag({content:'window.loaded=[];window.process={env:'+JSON.stringify(env)+'};\n'+js});
      await page.getByRole("button",{name:"Search",exact:true}).waitFor();
    };
    const open = (path:string, reload=false, owner="one", locale="en") =>
      page.evaluate(([p,r,o,l])=>(window as any).openScreen(p,l,r,o),[path,reload,owner,locale]);
    const loaded = () => page.evaluate(()=>(window as any).loaded);
    const calls = () => page.evaluate(()=>(window as any).calls);
    const button = (name:string) => page.getByRole("button",{name,exact:true});
    await mount(false);
    await button("Search").click();
    await page.getByPlaceholder("Find a task or page").waitFor();
    expect(await loaded()).toEqual(["Explore.tsx"]);
    expect(await calls()).toEqual([]);
    await mount(true);
    expect(await loaded()).toEqual([]);
    for (const width of [390,1280]) for (const theme of ["light","dark"]) {
      await page.setViewportSize({width,height:900});
      await page.evaluate(theme=>{
        document.documentElement.dataset.theme=theme;
        document.querySelector<HTMLElement>(".tf")!.dataset.zenTheme=theme;
      },theme);
      for (const [flag,path,name] of tools) {
        const control=flag==="OFFLINE"?page.getByRole("link",{name}):button(name);
        await control.focus();
        await page.keyboard.press("Shift+Tab");
        await page.keyboard.press("Tab");
        expect(await control.evaluate(el=>el===document.activeElement && el.getBoundingClientRect().height>=44 &&
          el.getBoundingClientRect().width>=44 && parseFloat(getComputedStyle(el).outlineWidth)>0),path).toBe(true);
      }
    }
    const input=page.getByPlaceholder("Find a screen");
    await input.fill("a");
    const matches=page.locator(".palette-list button, a[href='/offline']");
    expect(await matches.count()).toBe(10);
    const more=page.getByRole("button",{name:/Show more/});
    const total=Number((await more.innerText()).match(/of (\d+)/)?.[1]);
    expect(total).toBeGreaterThan(10);
    await more.click();
    expect(await matches.count()).toBe(total);
    await input.fill("e");
    expect(await matches.count()).toBe(10);
    await input.fill("");
    await open("/command",false,"one","he");
    expect(await button("כלי כתיבה").evaluate(el=>getComputedStyle(el).direction)).toBe("rtl");
    await open("/command");
    const crisis = async (field: ReturnType<typeof page.locator>) => {
      await field.waitFor();
      const before = await calls();
      await field.fill("אני רוצה להתאבד");
      await page.locator('a[href="tel:101"]').first().waitFor();
      await page.locator('a[href="tel:1201"]').first().waitFor();
      await field.press("Enter");
      expect(await calls()).toEqual(before);
    };
    await button("Search").press("Enter");
    const query=page.getByPlaceholder("Try a word or two");
    await crisis(query);
    expect(await loaded()).toEqual(["Search.tsx"]);
    await query.fill("unfinished");
    await query.press("Enter");
    await page.getByText(/Your words are still here/).waitFor();
    expect(await query.inputValue()).toBe("unfinished");
    for (const reload of [false,true]) {
      await open("/command");
      await input.waitFor();
      await open("/search",reload);
      expect(await query.inputValue()).toBe("unfinished");
    }
    await open("/search",true,"two");
    await page.waitForFunction(()=>document.querySelector<HTMLInputElement>('[name=goal]')?.value==="");
    await open("/command");
    await button("Life rooms").click();
    await button("Make my own").click();
    await crisis(page.getByLabel("Purpose in one sentence"));
    await open("/command");
    await button("Play").press("Enter");
    await crisis(page.getByLabel("A word of your own"));
    await open("/local");
    await button("Use an offline app").click();
    await crisis(page.getByLabel("Ask one question"));
    await open("/style");
    await page.getByText("Host writing tools").waitFor();
    await open("/addons");
    await button("Leave the house").click();
    await button("Change").click();
    await crisis(page.getByLabel("Private name"));
    await open("/command");
    await button("Add-ons").press("Enter");
    await button("My pieces").click();
    await button("Help me start").click();
    const before = await calls();
    await button("Open in coach draft").click();
    const composer=page.locator('[data-component=Composer] textarea').first();
    expect(await composer.inputValue()).toContain("Offer two small starts");
    await composer.fill("Change this before sending");
    expect(await composer.inputValue()).toBe("Change this before sending");
    const after = await calls();
    expect(after.slice(0, before.length)).toEqual(before);
    expect(after.slice(before.length).every((call: unknown) =>
      Array.isArray(call) && call[0]==="/api/chat" && (call[1]==="models" || call[1]==="threads"))).toBe(true);
    const seen = async (flag: string) => {
      if (flag==="SEARCH") await page.getByPlaceholder("Try a word or two").waitFor();
      else if (flag==="ROOMS") await button("Make my own").waitFor();
      else if (flag==="ADDONS") await page.locator(".addonShelf").waitFor();
      else if (flag==="STYLE") await page.getByText("Host writing tools").waitFor();
      else if (flag==="PLAY") await page.getByLabel("A word of your own").waitFor();
      else if (flag==="LOCAL") await button("Use an offline app").waitFor();
      else await page.getByRole("heading",{name:"Offline"}).waitFor();
    };
    for (const width of [390,1280]) {
      await page.setViewportSize({width,height:900});
      for (const [flag,path,name] of tools) {
        await open("/command");
        if (flag==="OFFLINE") await page.getByRole("link",{name,exact:true}).click();
        else await button(name).click();
        await seen(flag);
        if (flag==="OFFLINE") await mount(true);
        else await open("/command");
        const control=flag==="OFFLINE"?page.getByRole("link",{name,exact:true}):button(name);
        await control.focus();
        await page.keyboard.press("Enter");
        await seen(flag);
        if (flag==="OFFLINE") {
          await page.goto("https://tempo.test/offline");
          await seen(flag);
          await mount(true);
        } else {
          await open(path);
          await seen(flag);
        }
      }
    }
    expect(await errors).toEqual([]);
  } finally {
    await browser.close();
  }
}, 60000);

// The real workspace. Like the app router, the page around it hands over the path without the query.
const workspace = `
import {createRoot} from "react-dom/client";
import {useSyncExternalStore} from "react";
import {ThemeProvider} from "${web}/components/providers/ThemeProvider";
import {LocaleProvider} from "${web}/components/providers/LocaleProvider";
import {Workspace} from "${web}/components/flow/App";
import {practice} from "${web}/lib/insforge/flow/practice";
import {AppRouterContext} from "next/dist/shared/lib/app-router-context.shared-runtime";
import {empty} from "${web}/lib/parts/rooms/state";
import {example} from "${web}/lib/parts/rooms/policy";
window.fetch = async (path, init) => {
  const {op, expectedUser} = JSON.parse(init?.body || "{}");
  (window.sent ??= []).push([path, expectedUser]);
  const own = window.given?.[path + " " + op];
  if (own) return Response.json(own.body, {status: own.status ?? 200});
  if (path === "/api/rooms/life") return Response.json({owner:"one",revision:1,book:example,existing:[],state:empty()});
  if (path === "/api/rooms") return Response.json(op === "options" ? {tools:[],fake:false} : {rooms:[]});
  return Response.json({error:"unavailable"}, {status:503});
};
const {account, client} = practice();
account.user.id = "one";
account.profile = {name:"One", onboardedAt:1};
account.access = {status:"approved", isAdmin:false, isAgent:false};
client.list = async () => [];
client.connectionStatus = async () => null;
const heard = new Set();
for (const name of ["pushState", "replaceState"]) {
  const given = history[name].bind(history);
  history[name] = (...args) => { given(...args); heard.forEach(tell => tell()); };
}
const watch = tell => { heard.add(tell); addEventListener("popstate", tell); return () => heard.delete(tell); };
const session = {account, client, status:"approved"};
function Page() {
  const path = useSyncExternalStore(watch, () => location.pathname);
  return <Workspace session={session} path={path} mock={false} exit={() => {}} invalidate={() => {}} />;
}
createRoot(document.querySelector("main")).render(<AppRouterContext.Provider value={{push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {}}}>
  <LocaleProvider><ThemeProvider><Page /></ThemeProvider></LocaleProvider></AppRouterContext.Provider>);
`;

/** Bundles the workspace once for each set of switches. */
async function workspaceBuilds() {
  const scratch = mkdtempSync(join(tmpdir(), "workspace-"));
  symlinkSync(join(web, "node_modules"), join(scratch, "node_modules"));
  await Bun.write(join(scratch, "entry.tsx"), workspace);
  return (parts: Record<string, string>) => {
    const env = Object.fromEntries(Object.entries(parts).map(([name, flag]) => ["NEXT_PUBLIC_TEMPO_PART_" + name, flag]));
    const result = Bun.spawnSync([process.execPath, "build", join(scratch, "entry.tsx"), "--target", "browser", "--format", "iife",
      "--tsconfig-override", join(web, "tsconfig.json"), "--loader", ".css:text",
      "--define", "process.env=" + JSON.stringify({ NODE_ENV: "production", ...env })], { cwd: web });
    if (!result.success) throw new Error(result.stderr.toString());
    // The hosted build has this object. Optional destinations look for it.
    return "window.process={env:{}};\n" + result.stdout.toString();
  };
}
const blank = (route: import("@playwright/test").Route) => route.request().resourceType() === "document"
  ? route.fulfill({ contentType: "text/html", body: "<!doctype html><main></main>" }) : route.abort();

test("Life rooms keeps its own name on a click, by its address, after a reload and on Back", async () => {
  const build = await workspaceBuilds();
  const scripts = { on: build({ ROOMS: "1" }), off: build({ ROOMS: "01" }) };
  const browser = await launchChrome({ args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(8000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/*", blank);
    const start = async (load: () => Promise<unknown>, js = scripts.on) => {
      await load();
      await page.addScriptTag({ content: js });
      await page.locator("main h1").first().waitFor();
    };
    const at = async (address: string, name: string, screen: string) => {
      await page.locator(`[data-screen="${screen}"]`).waitFor();
      expect((await page.locator("main h1").first().innerText()).trim()).toBe(name);
      expect(await page.evaluate("location.pathname + location.search")).toBe(address);
      const own = page.getByRole("button", { name: "Make my own", exact: true });
      if (screen === "lifeRooms") await own.waitFor();
      else expect(await own.count()).toBe(0);
    };
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await start(() => page.goto("https://tempo.test/rooms"));
      await at("/rooms", "Agent rooms", "rooms");
      // From one list of rooms to the other: the path stays the same, only the query changes.
      await page.keyboard.press("Control+k");
      await page.getByPlaceholder("Find a screen, task or page").fill("Life rooms");
      await page.getByRole("option", { name: "Life rooms" }).first().click();
      await at("/rooms?life=1", "Life rooms", "lifeRooms");
      await start(() => page.reload());
      await at("/rooms?life=1", "Life rooms", "lifeRooms");
      await start(() => page.goto("https://tempo.test/command"));
      await page.getByRole("button", { name: "Life rooms", exact: true }).click();
      await at("/rooms?life=1", "Life rooms", "lifeRooms");
      await page.evaluate(() => history.back());
      await page.locator('[data-screen="command"]').waitFor();
      await page.evaluate(() => history.forward());
      await at("/rooms?life=1", "Life rooms", "lifeRooms");
      await start(() => page.goto("https://tempo.test/rooms?life=1"));
      await at("/rooms?life=1", "Life rooms", "lifeRooms");
    }
    await start(() => page.goto("https://tempo.test/rooms?life=1"), scripts.off);
    await at("/rooms?life=1", "Agent rooms", "rooms");
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}, 60000);

test("a setting that stopped an answer opens from the answer, and Who answers? shows the saved Tempo", async () => {
  const js = (await workspaceBuilds())({ CONTROLS: "1", ACCOUNTS: "1" });
  const key = { id: "10000000-0000-4000-8000-000000000001", provider: "google", label: "Work", version: 1,
    models: ["gemini-helium"], hint: "abcd", base_url: "https://example.invalid", created_at: 1 };
  const given = {
    "/api/chat models": { body: { models: [] } },
    "/api/chat threads": { body: { chats: [] } },
    "/api/chat ask": { status: 429, body: { code: "budget", error: "“Use it” (Coach) is off.", stop: { place: "controls", setting: "AI-COACH-ON" } } },
    "/api/flow/controls read": { body: { version: 1, values: { "AI-ALL-ON": "on", "AI-COACH-ON": "off" } } },
    "/api/ai-keys list": { body: { keys: [key] } },
    "/api/ai-keys settings": { body: { fresh: [], choices: { chat: { id: null, version: null, provider: "tempo", model: "deep" } } } },
  };
  const browser = await launchChrome({ args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(8000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/*", blank);
    const start = async (path: string, answers: object = given) => {
      await page.goto("https://tempo.test" + path);
      await page.evaluate((value) => { Object.assign(window, { given: value }); }, answers);
      await page.addScriptTag({ content: js });
      await page.locator("main h1").first().waitFor();
    };
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    for (const place of ["/coach", "/chat"]) {
      await start(place);
      const box = page.locator("textarea").first();
      await box.fill("Plan a picnic");
      await box.press("Enter");
      await page.getByText("“Use it” (Coach) is off.").first().waitFor();
      await button("Open this setting").click();
      await page.locator('[data-screen="settings"]').waitFor();
      const panel = page.getByRole("region", { name: "Feature controls" });
      await panel.getByText("Switches the AI in \"Coach\" on or off, and everything you made stays.").waitFor();
      await panel.getByText("Your real answers follow this.").waitFor();
      expect(await panel.innerText()).not.toMatch(/practice/i);
    }
    // A key that is paused leads to its account, and Tempo can answer for one time.
    await start("/coach", { ...given, "/api/chat ask": { status: 429, body: { code: "budget", error: "This key is paused.", stop: { place: "accounts" } } } });
    await page.locator("textarea").first().fill("Plan a picnic");
    await page.locator("textarea").first().press("Enter");
    await button("Use Tempo this time").waitFor();
    await button("Open Accounts").click();
    await page.getByRole("region", { name: "Accounts" }).waitFor();
    // A plan without any answers has none of Tempo either.
    await start("/coach", { ...given, "/api/chat ask": { status: 429, body: { code: "budget", error: "Your plan has no answers.", stop: { place: "accounts", setting: "PLAN" } } } });
    await page.locator("textarea").first().fill("Plan a picnic");
    await page.locator("textarea").first().press("Enter");
    await button("Open Accounts").waitFor();
    expect(await button("Use Tempo this time").count()).toBe(0);
    // The same way from a list or a plan. Its question stands over the page until the person answers.
    await start("/today");
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("tempo-stopped", { cancelable: true, detail: {
      message: "“Use it” (Plan my day) is off.", stop: { place: "controls", setting: "AI-PLAN-ON" } } })));
    const question = page.getByRole("dialog", { name: "A setting stopped this answer" });
    await question.getByText("“Use it” (Plan my day) is off.").waitFor();
    expect(await question.getByRole("button", { name: "Use Tempo this time" }).count()).toBe(0);
    await question.getByRole("button", { name: "Open this setting" }).click();
    await page.getByRole("region", { name: "Feature controls" }).getByText("Your real answers follow this.").waitFor();
    // What is saved is what the editor shows, also when a key lies ready.
    await start("/settings/ai-keys");
    const row = page.locator(".who-row").filter({ hasText: "Chat" });
    expect(await row.innerText()).toContain("Tempo · Deep");
    await row.click();
    expect(await page.getByRole("combobox", { name: "Provider" }).innerText()).toBe("Tempo");
    expect(await page.getByRole("combobox", { name: "Model" }).innerText()).toBe("Deep");
    // Keys and accounts are asked for in the name of the person whose screen this is.
    await start("/settings");
    await button("Accounts").click();
    await page.waitForFunction(() => (window as unknown as { sent: string[][] }).sent.some(([path, person]) => path === "/api/parts/accounts" && person === "one"));
    await start("/settings/ai-keys");
    await row.waitFor();
    const sent = await page.evaluate(() => (window as unknown as { sent: string[][] }).sent.filter(([path]) => path === "/api/ai-keys"));
    expect(sent).toEqual([["/api/ai-keys", "one"], ["/api/ai-keys", "one"]]);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}, 120000);
