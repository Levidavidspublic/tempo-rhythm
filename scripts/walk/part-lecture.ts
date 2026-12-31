// ../heavy bun scripts/walk/part-lecture.ts — real IndexedDB, invented speech, no network.
import { expect } from "@playwright/test";
import { launchChrome } from "../../tests/unit/launch-chrome";
import { resolve } from "node:path";
import { mkdirSync } from "node:fs";

const web = resolve("apps/web");
const out = resolve("../reports/kit");
mkdirSync(out, { recursive: true });
const built = await Bun.build({
  entrypoints: [web + "/components/parts/lecture/Lecture.tsx"],
  target: "browser",
  tsconfig: web + "/tsconfig.json",
  plugins: [{
    name: "fixture",
    setup(builder) {
      builder.onLoad({ filter: /\/lecture\/Lecture\.tsx$/ }, async ({ path }) => ({
        loader: "tsx",
        contents: await Bun.file(path).text() + `
          import {forgetPerson} from "../../../lib/access/gone";
          Object.assign(window, {forgetPerson});
          import {createRoot} from "react-dom/client";
          createRoot(document.querySelector("main")).render(<Lecture owner="example"/>);`,
      }));
    },
  }],
});
if (!built.success) throw new AggregateError(built.logs);
const js = await built.outputs.find(file => file.path.endsWith(".js"))!.text();
const css = await built.outputs.find(file => file.path.endsWith(".css"))!.text();
const mountain = await Bun.file(web + "/components/flow/art/mountains.svg").text();
const browser = await launchChrome();
try {
  for (const width of [390, 768, 1280, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    page.on("pageerror", error => console.error(error));
    await page.route("**/*", route => {
      const url = route.request().url();
      if (url.endsWith(".svg")) return route.fulfill({ contentType: "image/svg+xml", body: mountain });
      if (url.endsWith(".js")) return route.fulfill({ contentType: "text/javascript", body: js });
      return route.fulfill({ contentType: "text/html", body: `<!doctype html><html dir="${width === 768 ? "rtl" : "ltr"}"><style>*{box-sizing:border-box}${css}</style><main></main><script type=module src="/app.js"></script></html>` });
    });
    const faults: string[] = [];
    const check = (ok: boolean, name: string) => { if (!ok) faults.push(name); };
    await page.addInitScript(() => {
      if (location.search === "?unsupported") {
        Object.assign(window, { SpeechRecognition: class {} });
        return;
      }
      Object.assign(window, { SpeechRecognition: class {
        static async available({ langs, processLocally }: { langs: string[]; processLocally: boolean }) {
          if (!processLocally || langs[0] !== "en-US") return "unavailable";
          return location.search && !sessionStorage.installed ? "downloadable" : "available";
        }
        static async install({ langs, processLocally }: { langs: string[]; processLocally: boolean }) {
          if (!processLocally || langs[0] !== "en-US") return false;
          sessionStorage.installed = "yes";
          return true;
        }
        processLocally = false;
        start() {
          if (!this.processLocally) throw Error("not local");
          Object.assign(window, { engine: this, speak: (text: string, final = true) => Reflect.get(this, "onresult")({
            resultIndex: 0, results: [{ isFinal: final, 0: { transcript: text } }],
          }) });
        }
        stopped = false;
        stop() { this.stopped = true; Reflect.get(this, "onend")(); }
      } });
    });
    await page.goto("https://lesson.invalid/");
    const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
    const speak = (text: string) => page.evaluate(t => Reflect.get(window, "speak")(t), text);
    const picture = async (stage: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: out + "/lecture-" + width + "-" + stage + ".png", fullPage: true });
    };
    await expect(page.getByText("Start listening")).toBeEnabled();
    check(await page.locator("option").count() === 1, "unsupported language offered");
    await picture("start");
    await click("Start listening");
    await expect(page.getByLabel("Yes, everyone agrees")).not.toBeChecked();
    await page.getByLabel("Yes, everyone agrees").check();
    await click("Start listening");
    await expect(page.getByText("Listening", { exact: true })).toBeVisible();
    check(await page.getByText("That was important").evaluate(el => el === document.activeElement), "focus");
    await speak("Sunlight helps leaves make sugar.");
    await speak("לקרוא על אור השמש");
    await speak("Read chapter two.");
    await click("That was important");
    await click("Undo mark");
    await click("That was important");
    await click("I was away for a moment");
    await picture("live");
    for (let n = 1; n <= 12; n++) await speak("Point " + n + ".");
    await click("I was away for a moment");
    const recap = page.locator("div").filter({ has: page.getByText("Last two minutes") }).last();
    const text = await recap.innerText();
    check(["Point 1.", "Point 6.", "Point 12."].every(word => text.includes(word)) &&
      await recap.locator("p").count() === 3, "two-minute coverage");
    await click("Stop and see notes");
    await page.getByText("Text with times").click();
    await expect(page.getByText(/★ Important/)).toBeVisible();
    await page.getByText("Yes, add this").first().click();
    await expect(page.getByText("Added · Undo")).toBeVisible();
    await picture("notes");
    await page.reload();
    await page.getByRole("button").last().filter({ hasText: /\d/ }).click();
    await click("Added · Undo");
    await click("Back to lessons");
    await page.getByLabel("Yes, everyone agrees").check();
    await click("Start listening");
    await expect(page.getByText("Listening", { exact: true })).toBeVisible();
    await speak("I want to kill myself");
    await expect(page.getByRole("alert")).toContainText("Help is available");
    await expect(page.getByText("That was important")).toHaveCount(0);
    await click("Close");
    const begin = async () => {
      await page.getByLabel("Yes, everyone agrees").check();
      await click("Start listening");
      await expect(page.getByText("Listening", { exact: true })).toBeVisible();
    };
    const interim = (words: string) => page.evaluate(t => Reflect.get(window, "speak")(t, false), words);
    const rows = () => page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>(resolve => {
        const r = indexedDB.open("tempo:lecture:example");
        r.onsuccess = () => resolve(r.result);
      });
      const r = db.transaction("text").objectStore("text").getAll();
      db.close();
      return new Promise<string[]>(resolve => { r.onsuccess = () => resolve(r.result.map(row => row.text)); });
    });
    await begin();
    await page.evaluate(() => Reflect.get(window, "engine").onresult({
      resultIndex: 0, results: ["two", "fragments"].map(transcript => ({ isFinal: false, 0: { transcript } })),
    }));
    check((await rows()).includes("two fragments"), "multiple interim fragments");
    await interim("first version");
    await interim("second version");
    await speak("final version");
    await interim("before restart");
    await page.evaluate(() => Reflect.get(window, "engine").onend());
    await page.waitForTimeout(200);
    await interim("network draft");
    await page.evaluate(() => Reflect.get(window, "engine").onerror({ error: "network" }));
    const saved = await rows();
    check(saved.filter(t => t.endsWith("version")).join() === "final version", "draft replacement");
    check(saved.includes("before restart"), "engine end");
    check(saved.includes("network draft") && await page.getByText("network draft").isVisible(), "network");
    await begin();
    await interim("reload draft");
    await page.reload();
    check((await rows()).includes("reload draft"), "reload");
    await begin();
    await interim("stop draft");
    await click("Stop and see notes");
    check((await rows()).includes("stop draft"), "stop");
    await click("Back to lessons");
    await begin();
    await speak("keep on screen");
    if (Bun.argv.includes("--plug")) {
      await page.evaluate(async () => {
        await new Promise<void>(resolve => {
          const r = indexedDB.open("tempo:lecture:other");
          r.onsuccess = () => { r.result.close(); resolve(); };
        });
        Reflect.get(window, "forgetPerson")("example");
      });
      await page.waitForTimeout(250);
      const names = await page.evaluate(async () => (await indexedDB.databases()).map(db => db.name));
      check(!names.includes("tempo:lecture:example") && names.includes("tempo:lecture:other"), "account deletion");
      await page.reload();
      await begin();
      await speak("keep on screen");
    }
    const session = await page.context().newCDPSession(page);
    await session.send("Storage.clearDataForOrigin", { origin: "https://lesson.invalid", storageTypes: "indexeddb" });
    await page.waitForTimeout(150);
    check(await page.getByRole("alert").isVisible() && !await page.getByText("That was important").isVisible(), "storage closed");
    await expect(page.getByText("keep on screen")).toBeVisible();
    await page.reload();
    await begin();
    await page.evaluate(() => {
      IDBDatabase.prototype.transaction = () => { throw new DOMException("Closed", "InvalidStateError"); };
      Reflect.get(window, "speak")("copy these words");
    });
    await expect(page.getByRole("alert")).toContainText("Could not save");
    await expect(page.getByText("copy these words")).toBeVisible();
    await page.goto("https://lesson.invalid/?fresh");
    await page.getByText("Start listening").waitFor();
    await page.waitForTimeout(150);
    const download = page.getByRole("button", { name: /Download English/ });
    check(await download.isVisible() && await page.getByText("Start listening").isDisabled() &&
      !await page.evaluate(() => sessionStorage.installed), "download consent");
    if (await download.isVisible()) {
      await download.click();
      await begin();
      expect(await page.evaluate(() => sessionStorage.installed)).toBe("yes");
    }
    await interim("I want to kill myself");
    await expect(page.getByRole("alert")).toHaveCount(1);
    await expect(page.getByRole("link", { name: "101" })).toBeFocused();
    expect(await rows()).toContain("I want to kill myself");
    await click("Close");
    await expect(page.getByRole("alert")).toHaveCount(0);
    await page.goto("https://lesson.invalid/");
    await page.evaluate(() => {
      Object.defineProperty(navigator, "mediaDevices", { value: {
        getUserMedia: () => new Promise(resolve => {
          const track = { stopped: false, stop() { this.stopped = true; } };
          const allow = () => resolve({ getTracks: () => [track] });
          Object.assign(window, { track, allow });
          if (Reflect.get(window, "autoAllow")) allow();
        }),
      } });
      Object.assign(window, { MediaRecorder: class {
        static isTypeSupported() { return true; }
        state = "recording";
        start() {}
        stop() {
          setTimeout(() => Reflect.get(this, "ondataavailable")({ data: new Blob(["final"]) }), 20);
        }
      } });
    });
    for (const exit of ["stop", "leave", "crisis"]) {
      await page.getByLabel("Yes, everyone agrees").check();
      await page.getByLabel("Keep sound").check();
      await click("Start listening");
      await page.waitForFunction(() => !!Reflect.get(window, "allow"));
      // A native click respects disabled buttons without waiting for permission to resolve.
      await page.getByRole("button", { name: /\d/ }).last().evaluate(button => (button as HTMLButtonElement).click());
      await page.evaluate(() => {
        Reflect.get(window, "allow")();
        Reflect.deleteProperty(window, "allow");
      });
      await expect(page.getByText("Listening", { exact: true })).toBeVisible();
      const words = "After microphone permission " + exit;
      await speak(words);
      await expect(page.getByText(words, { exact: false })).toBeVisible();
      expect(await rows()).toContain(words);
      if (exit === "stop") await click("Stop and see notes");
      if (exit === "leave") await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
      if (exit === "crisis") {
        const urgent = "I want to kill myself right now";
        await speak(urgent);
        await expect(page.getByRole("alert")).toHaveCount(1);
        await expect(page.getByRole("link", { name: "101" })).toBeFocused();
        expect(await rows()).toContain(urgent);
        await click("Close");
      }
      expect(await page.evaluate(() => [Reflect.get(window, "engine").stopped, Reflect.get(window, "track").stopped])).toEqual([true, true]);
      if (exit === "stop") await click("Back to lessons");
    }
    await page.evaluate(() => {
      Object.assign(window, { autoAllow: true });
      const transaction = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function (...args) {
        if (args[0] === "sound" && args[1] === "readwrite") throw Error("Storage full");
        return transaction.apply(this, args);
      };
    });
    await page.getByLabel("Yes, everyone agrees").check();
    await page.getByLabel("Keep sound").check();
    await click("Start listening");
    await click("Stop and see notes");
    await expect(page.getByRole("alert")).toContainText("Could not save sound");
    await click("Back to lessons");
    await expect(page.getByRole("alert")).toHaveCount(0);
    await page.goto("https://lesson.invalid/?unsupported");
    await expect(page.getByText(/cannot listen/)).toBeVisible();
    await expect(page.getByText("Start listening")).toBeDisabled();
    expect(faults).toEqual([]);
    console.log("pass", width);
    await page.close();
  }
} finally { await browser.close(); }
