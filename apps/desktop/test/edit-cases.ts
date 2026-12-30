import { chromium, type Browser } from "@playwright/test";
import { Transpiler } from "bun";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

// Use the real preload in a separate Chromium world. Only Electron IPC and
// app responses are fixtures. All browser requests terminate locally.
const source = readFileSync(new URL("../core/preload.ts", import.meta.url), "utf8");
const preload = new Transpiler({ loader: "ts" }).transformSync(source.replace(
  'import { contextBridge, ipcRenderer } from "electron";', ""
));

export function editCases(quit: (pending: boolean) => Promise<boolean>) {
  describe("desktop editor in Chromium", () => {
    let browser: Browser;
    beforeAll(async () => { browser = await chromium.launch(); }, 30000);
    afterAll(async () => { await browser.close(); });

    async function scenario() {
      const page = await browser.newPage();
      await page.route("**/*", route => route.fulfill({ contentType: "text/html", body: "<main></main>" }));
      await page.goto("http://127.0.0.1:3691/today");
      const client = await page.context().newCDPSession(page);
      const { frameTree } = await client.send("Page.getFrameTree");
      const { executionContextId: contextId } = await client.send("Page.createIsolatedWorld", {
        frameId: frameTree.frame.id, worldName: "desktop",
      });
      async function run(expression: string) {
        const result = await client.send("Runtime.evaluate", { contextId, expression, returnByValue: true });
        if (result.exceptionDetails) throw Error(result.exceptionDetails.text);
        return result.result.value;
      }
      await run(`(() => {
        const process = { isMainFrame: true, argv: [] }, contextBridge = { exposeInMainWorld() {} };
        let check, reply, valid = true;
        const ipcRenderer = {
          on(name, fn) { if (name === "tempo:check") check = fn; },
          async invoke(name, ...args) {
            if (name === "tempo:dirty" || name === "tempo:checked")
              valid &&= args.length === 1 && typeof args[0] === "boolean";
            if (name === "tempo:checked") reply = args[0];
            return false;
          }
        };
        window.check = () => { reply = undefined; check(); return valid ? reply : null; };
        ${preload}
      })()`);
      await page.evaluate(() => {
        window.addEventListener("beforeunload", event => {
          if (document.body.hasAttribute("data-guard")) event.preventDefault();
        });
      });
      const field = page.locator("input,textarea").first();
      const screen = (path: string, html: string) => page.evaluate(([url, markup]) => {
        history.pushState({}, "", url);
        document.querySelector("main")!.innerHTML = markup;
      }, [path, html] as const);
      const pending = async () => {
        const value = await run("window.check()");
        expect(typeof value).toBe("boolean");
        return value as boolean;
      };
      const store = (scope?: string) => page.evaluate(key => {
        const name = "tempo:flow:tab:v1";
        document.body.toggleAttribute("data-guard", !!key && !key.startsWith("tempo:coach:"));
        if (!key) return sessionStorage.removeItem(name);
        const body = document.querySelector<HTMLInputElement>("textarea,input")?.value ?? "";
        const entry = { title: "", body, inline: "", base: { title: "", body: "" } };
        const data = JSON.stringify({pages: [[key, entry]]});
        sessionStorage.setItem(name, JSON.stringify({owner: "practice", savedAt: Date.now(), data}));
      }, scope);
      return { page, field, screen, store, pending, client };
    }

    type Fixture = Awaited<ReturnType<typeof scenario>>;
    function check(name: string, ask: boolean, prepare: (f: Fixture) => Promise<void>) {
      test(name, async () => {
        const fixture = await scenario();
        const { page, pending } = fixture;
        try {
          await prepare(fixture);
          const state = () => page.evaluate(() => JSON.stringify([
            Array.from(document.querySelectorAll<HTMLInputElement>("input,textarea"), field => field.value),
            sessionStorage.getItem("tempo:flow:tab:v1"),
          ]));
          const before = await state();
          expect(await quit(await pending())).toBe(ask);
          expect((await state()) === before).toBe(true);
          expect(await pending()).toBe(ask);
        } finally {
          await page.close();
        }
      }, 15000);
    }

    const task = '<input value="Read"><textarea>On the train</textarea>';
    const coach = "tempo:coach:live:practice";
    check("Settings opens with saved name", false, async ({ screen }) => screen("/settings", '<input value="Ari">'));
    check("task opened", false, async ({ screen }) => screen("/tasks", task));
    check("task opened and closed", false, async ({ screen, pending }) => {
      await screen("/tasks", task);
      await pending();
      await screen("/tasks", "");
    });
    async function saveTask({ screen, field, store, pending }: Fixture) {
      await screen("/tasks", task);
      await field.fill("Read more");
      await store("form:task:one");
      expect(await pending()).toBe(true);
      await store();
    }
    check("task changed and saved", false, async f => {
      await saveTask(f);
      await f.screen("/tasks", "");
    });
    check("Journal saved and its new page opened", false, async ({ screen, field, store, pending }) => {
      await screen("/journal", "<textarea></textarea>");
      await field.fill("Rain");
      await store("form:new-reflection");
      expect(await pending()).toBe(true);
      await screen("/page/one", '<input value="Today"><textarea>Rain</textarea>');
      await store();
    });
    check("list of saved text boxes", false, async ({ screen }) => screen("/tasks", task.repeat(5)));
    for (const [name, path, key] of [["Quick add saved", "/tasks", "form:add:inbox"], ["Coach sent", "/coach", coach]] as const) {
      check(name, false, async ({ screen, field, store, pending }) => {
        await screen(path, "<textarea></textarea>");
        await field.fill("Read");
        await store(key);
        expect(await pending()).toBe(true);
        await store();
        await screen(path, "<textarea></textarea>");
      });
    }

    check("typed without saving", true, async ({ screen, field }) => {
      await screen("/settings", '<input value="Ari">');
      await field.pressSequentially("a");
    });
    for (const reason of ["refused save", "server down"]) {
      check(reason, true, async ({ screen, field, store, page }) => {
        await screen("/tasks", task);
        await field.fill("Read more");
        await store("form:task:one");
        if (reason === "server down") await page.context().setOffline(true);
        await page.evaluate(() => document.dispatchEvent(new Event("submit")));
      });
    }
    check("half a sentence in Coach", true, async ({ screen, field }) => {
      await screen("/coach", "<textarea></textarea>");
      await field.fill("I think");
    });
    check("Coach restored from the tab after going away and back", true, async ({ screen, store, pending }) => {
      await screen("/coach", "<textarea>Half</textarea>");
      await store(coach);
      await screen("/today", "");
      expect(await pending()).toBe(true);
      await screen("/coach", "<textarea>Half</textarea>");
    });
    check("dictation after clearing", true, async ({ screen, field, pending }) => {
      await screen("/coach", "<textarea></textarea>");
      await field.fill("Typed");
      await field.fill("");
      expect(await pending()).toBe(false);
      await field.evaluate(input => { (input as HTMLTextAreaElement).value = "Spoken"; });
    });
    check("page restores a draft without typing", true, async ({ screen, field }) => {
      await screen("/coach", "<textarea></textarea>");
      await field.evaluate(input => { (input as HTMLTextAreaElement).value = "Back"; });
    });
    check("pasted text", true, async ({ screen, field, page }) => {
      await screen("/coach", "<textarea></textarea>");
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.evaluate(() => navigator.clipboard.writeText("Pasted"));
      await field.press("ControlOrMeta+v");
      await page.waitForFunction(() => !!document.querySelector("textarea")?.value);
    });
    check("input method composition", true, async ({ screen, field, client }) => {
      await screen("/tasks", "<input>");
      await field.focus();
      await client.send("Input.imeSetComposition", { text: "あ", selectionStart: 1, selectionEnd: 1 });
    });
    check("second field survives clearing the first", true, async ({ screen, page, field }) => {
      await screen("/tasks", "<input><textarea></textarea>");
      await field.fill("Title");
      await page.locator("textarea").fill("Details");
      await field.fill("");
    });
    check("emptied saved title", true, async ({ screen, field }) => {
      await screen("/tasks", task);
      await field.fill("");
    });
    check("undo after emptying an unsaved title", true, async ({ screen, field }) => {
      await screen("/tasks", "<input>");
      await field.fill("New title");
      await field.press("ControlOrMeta+a");
      await field.press("Backspace");
      await field.press("ControlOrMeta+z");
      expect(await field.inputValue()).toBe("New title");
    });
    check("Coach sends a restored draft and clears the same box", false, async ({ screen, field, store, pending }) => {
      await screen("/coach", "<textarea>Restored</textarea>");
      await store(coach);
      expect(await pending()).toBe(true);
      await store();
      await field.evaluate(input => { (input as HTMLTextAreaElement).value = ""; });
    });
    check("a different field stays pending when the first draft clears", true, async ({ screen, store, pending, page, field }) => {
      await screen("/tasks", "<form><input></form><textarea></textarea>");
      await field.fill("First");
      await store("form:add:inbox");
      expect(await pending()).toBe(true);
      await page.locator("textarea").fill("Separate edit");
      expect(await pending()).toBe(true);
      await store();
      await field.evaluate(input => input.remove());
    });
    check("dictation immediately before the editor unmounts", true, async ({ screen, field }) => {
      await screen("/coach", "<textarea></textarea>");
      await field.evaluate(input => { (input as HTMLTextAreaElement).value = "Spoken"; input.remove(); });
    });
    check("restored task draft with no page warning", true, async ({ screen, page }) => {
      await screen("/tasks", '<input value="Draft">');
      await page.evaluate(() => sessionStorage.setItem("tempo:tasks:draft", JSON.stringify({
        v: 1, scope: "inbox", draft: { title: "Draft" }, savedAt: Date.now(),
      })));
    });
    check("Journal saved after several edits with only the page guard", false, async ({ screen, field, page, pending }) => {
      await screen("/journal", "<textarea></textarea>");
      await field.fill("First");
      await page.evaluate(() => document.body.setAttribute("data-guard", ""));
      expect(await pending()).toBe(true);
      await field.pressSequentially(" sentence");
      expect(await pending()).toBe(true);
      await screen("/page/new", "<textarea>First sentence</textarea>");
      await page.evaluate(() => document.body.removeAttribute("data-guard"));
    });
    check("unavailable draft store asks", true, async ({ screen, page }) => {
      await screen("/coach", "<textarea>Unknown</textarea>");
      await page.evaluate(() => sessionStorage.setItem("tempo:flow:tab:v1", "{"));
    });
    check("programmatic change of an existing saved name", true, async ({ screen, field }) => {
      await screen("/settings", '<input value="Ari">');
      await field.evaluate(input => { (input as HTMLInputElement).value = "Bea"; });
    });
    check("typing again after save", true, async f => {
      await saveTask(f);
      expect(await f.pending()).toBe(false);
      await f.field.fill("Even more");
    });
    check("unsaved first screen across several screens", true, async ({ screen, field }) => {
      await screen("/settings", "<input>");
      await field.fill("Still here");
      await screen("/tasks", task);
      await screen("/today", "");
    });
  });
}
