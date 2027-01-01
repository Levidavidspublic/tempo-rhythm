import { afterAll, beforeAll, expect, test } from "bun:test";
import { chromium, type Browser } from "@playwright/test";
import { mkdtempSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

const web = resolve(import.meta.dir, "../../apps/web");
const scratch = mkdtempSync(resolve(tmpdir(), "feeds-planner-"));

// The real workspace calendar in an offline document. Every read is an invented answer.
const fixture = `
import {createRoot} from "react-dom/client";
import {ThemeProvider} from "${web}/components/providers/ThemeProvider";
import {LocaleProvider} from "${web}/components/providers/LocaleProvider";
import {Workspace} from "${web}/components/flow/App";
import {practice} from "${web}/lib/insforge/flow/practice";
import {initial} from "${web}/lib/quiet";
import {initial as calendars} from "${web}/lib/parts/calendars/model";
window.calls = [];
window.refuse = false;
const at = Date.parse("2027-01-05T14:00:00Z");
const outside = {...calendars, revision:1, feeds:[{id:"a", name:"Garden", colour:"Moss", zone:"UTC",
  refreshed:Date.now(), broken:false, entries:[{title:"Garden meeting", start:at, end:at + 3600000, allDay:false}]}]};
const own = {id:"own", version:1, title:"Water the basil", startsAtMs:at + 7200000, endsAtMs:at + 10800000};
window.fetch = async (path, opts) => {
  const cmd = JSON.parse(opts?.body || "{}");
  window.calls.push(path + " " + (cmd.change?.op ?? cmd.op));
  if (path === "/api/parts/calendars")
    return window.refuse ? Response.json({}, {status:403}) : Response.json(outside);
  if (path === "/api/flow/today") return Response.json({blocks:[], events:[own], proposals:[]});
  if (path === "/api/flow/reach") return Response.json(cmd.op === "quiet_read" ? initial : {settings:{}});
  return Response.json({error:"unavailable"}, {status:503});
};
const {account, client} = practice();
account.user.id = "one";
account.profile = {name:"One", onboardedAt:1};
account.access = {status:"approved", isAdmin:false, isAgent:false};
client.list = async (_, resource) => resource === "user_preferences" ? [{timeZone:"UTC"}] : [];
client.connectionStatus = async () => null;
createRoot(document.querySelector("main")).render(<LocaleProvider><ThemeProvider>
  <Workspace session={{account, client, status:"approved"}} path="/calendar" mock={false}
    exit={() => {}} invalidate={() => {}} /></ThemeProvider></LocaleProvider>);
`;

function bundle(flag: string) {
  const result = Bun.spawnSync([process.execPath, "build", scratch + "/entry.tsx", "--target", "browser",
    "--tsconfig-override", web + "/tsconfig.json", "--loader", ".css:text", "--define",
    "process.env=" + JSON.stringify({ NODE_ENV: "production", NEXT_PUBLIC_TEMPO_PART_CALENDARS: flag })], { cwd: web });
  if (!result.success) throw Error(result.stderr.toString());
  return result.stdout.toString();
}

let browser: Browser;
beforeAll(async () => {
  symlinkSync(web + "/node_modules", scratch + "/node_modules");
  await Bun.write(scratch + "/entry.tsx", fixture);
  browser = await chromium.launch();
}, 60000);
afterAll(async () => { await browser?.close(); });

async function open(flag: string) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(8000);
  await page.clock.setFixedTime(new Date("2027-01-05T12:00:00Z"));
  await page.route("**/*", route => route.request().resourceType() === "document"
    ? route.fulfill({ contentType: "text/html", body: "<!doctype html><main></main>" }) : route.abort());
  await page.goto("http://localhost/calendar");
  await page.evaluate(() => { Object.assign(window, { process: { env: {} } }); });
  await page.addScriptTag({ content: bundle(flag) });
  await page.getByText("Water the basil").first().waitFor();
  return page;
}

test("an outside event appears as fixed only after the person opens the calendars, and leaves when access ends", async () => {
  const page = await open("1");
  try {
    const event = page.getByText(/Fixed · Garden meeting/);
    expect(await event.count()).toBe(0);
    expect(await page.evaluate("calls.some(call => call.includes('parts/calendars'))")).toBe(false);
    await page.getByRole("button", { name: "My other calendars", exact: true }).click();
    await event.first().waitFor();
    // Nothing on it opens, moves or stretches. The person's own event keeps its controls.
    expect(await page.getByRole("button", { name: /^(Edit|Move|Open).*Garden meeting/ }).count()).toBe(0);
    expect(await page.getByRole("button", { name: "Edit Water the basil" }).count()).toBeGreaterThan(0);
    await page.evaluate("window.refuse = true");
    await page.getByRole("button", { name: /My other calendars/ }).click();
    await page.getByRole("button", { name: "Refresh now", exact: true }).click();
    await event.first().waitFor({ state: "detached" });
    await page.getByText("You need access to this calendar. Sign in again.").waitFor();
    expect(await page.getByText("Water the basil").count()).toBeGreaterThan(0);
  } finally { await page.close(); }
}, 45000);

test("anything but an exact switch offers no other calendars", async () => {
  const page = await open("true");
  try {
    expect(await page.getByText("My other calendars").count()).toBe(0);
    expect(await page.evaluate("calls.some(call => call.includes('parts/calendars'))")).toBe(false);
  } finally { await page.close(); }
}, 45000);
