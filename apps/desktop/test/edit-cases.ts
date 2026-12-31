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
      const context = await browser.newContext();
      const page = await context.newPage();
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
          const before = await page.evaluateHandle(() => {
            const state = () => JSON.stringify([
              Array.from(document.querySelectorAll<HTMLInputElement>("input,textarea"), field => field.value),
              Array.from(document.querySelectorAll("[contenteditable]"), field => field.textContent),
              sessionStorage.getItem("tempo:flow:tab:v1"),
            ]);
            const snapshot = state();
            return () => snapshot === state();
          });
          expect(await quit(await pending())).toBe(ask);
          expect(await before.evaluate(unchanged => unchanged())).toBe(true);
          expect(await pending()).toBe(ask);
        } finally {
          await page.context().close();
        }
      }, 15000);
    }

    const task = '<input value="Read"><textarea>On the train</textarea>';
    const coach = "tempo:coach:live:practice";
    check("Today after onboarding retains a changed name without a save receipt", true, async ({ screen, field }) => {
      await screen("/onboarding", '<input name="name" autocomplete="given-name">');
      await field.fill("Ari");
      await screen("/today", '<input value="">');
    });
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
    const stepSheet = `<section data-component="StepsCard"><form><input value="First step"></form></section>
      <form><input name="title" value="Read"><button type="button" role="combobox">Medium</button></form>`;
    async function writeTask(page: Fixture["page"], title: string, fields: Record<string, string> = {}) {
      await page.evaluate(({ title, fields }) => {
        const entry = { title, body: "", inline: "", base: { title: "Read", body: "" }, fields };
        const data = JSON.stringify({ pages: [["form:task:one", entry]] });
        sessionStorage.setItem("tempo:flow:tab:v1", JSON.stringify({ owner: "practice", savedAt: Date.now(), data }));
        document.body.setAttribute("data-guard", "");
      }, { title, fields });
    }

    for (const action of ["priority", "date", "list", "tick", "timer", "another tab"]) {
      check(`a half-written step survives a round trip of ${action}`, true, async ({ screen, field, page, pending, store }) => {
        await screen("/tasks", stepSheet);
        await field.fill("Half a step");
        const button = page.getByRole("combobox");
        if (action === "timer") {
          await page.evaluate(() => {
            const data = JSON.stringify({ pages: [], focus: { startedAt: Date.now(), pausedMs: 0, label: null, taskId: null } });
            sessionStorage.setItem("tempo:flow:tab:v1", JSON.stringify({ owner: "practice", savedAt: Date.now(), data }));
            document.body.setAttribute("data-guard", "");
          });
        } else if (action === "another tab") {
          // Session storage is tab-local. Model a different tab publishing
          // an update which this tab mirrors in its own record.
          const other = await page.context().newPage();
          await other.route("**/*", route => route.fulfill({ body: "<main></main>", contentType: "text/html" }));
          await other.goto(page.url());
          await page.evaluate(() => {
            const events = new BroadcastChannel("desktop-test");
            events.onmessage = event => {
              sessionStorage.setItem("tempo:tasks:draft", event.data);
              events.close();
            };
          });
          await other.evaluate(() => {
            const events = new BroadcastChannel("desktop-test");
            events.postMessage(JSON.stringify({ v: 1, scope: "other", savedAt: Date.now(), draft: { title: "Elsewhere" } }));
            events.close();
          });
          await page.waitForFunction(() => !!sessionStorage.getItem("tempo:tasks:draft"));
          await other.close();
        } else {
          const controls: Record<string, string> = { priority: "high", date: "2026-12-01", list: "other", tick: "true" };
          await button.click();
          await button.evaluate((node, text) => { node.textContent = text; }, controls[action]!);
          await writeTask(page, "Read", { [action]: controls[action]! });
        }
        expect(await pending()).toBe(true);
        await button.click();
        await button.evaluate(node => { node.textContent = "Medium"; });
        await store();
        await page.evaluate(() => sessionStorage.removeItem("tempo:tasks:draft"));
      });
    }

    for (const first of [true, false]) {
      check(`only one of two boxes has a record, recorded box edited ${first ? "first" : "last"}`, true, async ({ screen, page, field, pending, store }) => {
        await screen("/tasks", '<input name="other"><input name="title" value="Read">');
        const title = page.locator('[name="title"]');
        if (first) await title.fill("Read more");
        await field.fill("Independent");
        if (!first) await title.fill("Read more");
        await writeTask(page, "Read more");
        expect(await pending()).toBe(true);
        // An autosave of the form can also follow a keystroke in the
        // unrecorded box. Discard only the recorded title.
        await field.pressSequentially(" words");
        await writeTask(page, "Read more", { priority: "high" });
        expect(await pending()).toBe(true);
        await title.fill("Read");
        await store();
      });
    }

    check("a record disappearing cannot confirm the next edit in another box", true, async ({ screen, page, field, store, pending }) => {
      await screen("/tasks", '<input><input name="title" value="Read">');
      await writeTask(page, "Read more");
      expect(await pending()).toBe(true);
      await field.fill("Not recorded");
      await writeTask(page, "Read more", { priority: "high" });
      expect(await pending()).toBe(true);
      await store();
    });
    check("metadata, old values and partial text do not confirm an edit", true, async ({ screen, field, page, pending, store }) => {
      await screen("/tasks", "<input>");
      await field.fill("Read");
      await writeTask(page, "Read more", { project: "Read" });
      expect(await pending()).toBe(true);
      await store();
    });
    check("a released guard with no record cannot save a step", true, async ({ screen, field, page, pending }) => {
      await screen("/tasks", stepSheet);
      await field.fill("Still typing");
      await page.evaluate(() => document.body.setAttribute("data-guard", ""));
      expect(await pending()).toBe(true);
      await page.evaluate(() => document.body.removeAttribute("data-guard"));
    });
    check("unrelated cleared title survives sending Coach", true, async ({ screen, page, store, pending }) => {
      await screen("/coach", '<textarea>Held</textarea><input name="title" value="Read">');
      await store(coach);
      expect(await pending()).toBe(true);
      await store();
      await page.locator("input").evaluate(node => { (node as HTMLInputElement).value = ""; });
    });
    check("Pages saves the same body in the editor and source", false, async ({ screen, page, pending, store }) => {
      await screen("/page/one", '<div class="page-sheet"><div class="page-paper"><div contenteditable="true">Old</div></div><details class="page-source"><textarea>Old</textarea></details></div>');
      await page.locator("[contenteditable]").fill("New paragraph");
      await page.evaluate(() => { document.querySelector("textarea")!.value = "New paragraph"; });
      await store("page:one");
      expect(await pending()).toBe(true);
      await store();
    });
    const pageSheet = '<div class="page-sheet"><div class="page-paper"><div class="ProseMirror" contenteditable="true"><p>Old</p></div></div><details class="page-source"><textarea>Old</textarea></details></div>';
    for (const [name, markup, markdown] of [
      ["paragraphs", "<p>One</p><p>Two</p>", "One\n\nTwo\n"],
      ["heading and list", "<h2>Plan</h2><ul><li><p>Read</p></li><li><p>Rest</p></li></ul>", "## Plan\n\n* Read\n* Rest\n"],
      ["blank lines", "<p>One</p><p><br></p><p>Two</p>", "One\n\n\n\nTwo\n"],
    ] as const) {
      check(`formatted page saved with ${name}`, false, async ({ screen, page, store, pending }) => {
        await screen("/page/one", pageSheet);
        await page.locator("[contenteditable]").evaluate((node, html) => { node.innerHTML = html; }, markup);
        await page.locator("textarea").evaluate((node, text) => { (node as HTMLTextAreaElement).value = text; }, markdown);
        await store("page:one");
        expect(await pending()).toBe(true);
        await store();
      });
    }
    for (const edit of ["line end", "inside blank", "trailing spaces", "new block", "refused save"]) {
      check(`formatted page unsaved ${edit}`, true, async ({ screen, page, store, pending }) => {
        await screen("/page/one", pageSheet);
        await page.evaluate(() => {
          document.querySelector("[contenteditable]")!.innerHTML = "<p>One</p><p>Two</p>";
          document.querySelector("textarea")!.value = "One\n\nTwo";
        });
        await store("page:one");
        expect(await pending()).toBe(true);
        if (edit === "refused save") return;
        await page.evaluate(action => {
          const source = document.querySelector("textarea")!;
          if (action === "line end") source.value += "\n";
          if (action === "inside blank") source.value = "One\n\n\nTwo";
          if (action === "trailing spaces") source.value += " ";
          if (action === "new block") document.querySelector("[contenteditable]")!.append(document.createElement("p"));
        }, edit);
        await store();
      });
    }
    for (const [what, editor, body, ask] of [
      ["one final LF", "New", "New\n", false],
      ["one final CRLF", "New", "New\r\n", false],
      ["one final LF after an internal blank line", "One\n\nTwo", "One\n\nTwo\n", false],
      ["extra blank line inside", "One\nTwo", "One\n\nTwo\n", true],
      ["two trailing line ends", "New", "New\n\n", true],
      ["trailing space", "New", "New \n", true],
      ["changed word", "Newer", "New\n", true],
    ] as const) {
      check(`Pages body with ${what}`, ask, async ({ screen, page, pending, store }) => {
        await screen("/page/one", '<div class="page-sheet"><div class="page-paper"><div contenteditable="true">Old</div></div><details class="page-source"><textarea>Old</textarea></details></div>');
        await page.evaluate(({ editor, body }) => {
          document.querySelector("[contenteditable]")!.textContent = editor;
          document.querySelector("textarea")!.value = body;
          const entry = { title: "", body, inline: "", base: { title: "", body: "Old" } };
          const data = JSON.stringify({ pages: [["page:one", entry]] });
          sessionStorage.setItem("tempo:flow:tab:v1", JSON.stringify({ owner: "practice", savedAt: Date.now(), data }));
          document.body.setAttribute("data-guard", "");
        }, { editor, body });
        expect(await pending()).toBe(true);
        await store();
      });
    }
    check("one final newline remains significant outside Pages", true, async ({ screen, field, page, pending, store }) => {
      await screen("/tasks", task);
      await field.fill("Changed");
      await writeTask(page, "Changed\n");
      expect(await pending()).toBe(true);
      await store();
    });
    check("two different boxes with identical words cannot share one proof", true, async ({ screen, field, page, pending, store }) => {
      await screen("/tasks", '<input name="title" value="Read"><textarea></textarea>');
      await page.locator("textarea").fill("Same");
      await field.fill("Same");
      await writeTask(page, "Same");
      expect(await pending()).toBe(true);
      await store();
    });
    check("a later edit made while the guard stays active is not the recorded version", true, async ({ screen, field, page, pending, store }) => {
      await screen("/tasks", task);
      await field.fill("Recorded");
      await writeTask(page, "Recorded");
      expect(await pending()).toBe(true);
      await field.fill("Recorded plus new words");
      expect(await pending()).toBe(true);
      await store();
    });
    check("Pages independently confirms a changed title and body", false, async ({ screen, page, field, pending, store }) => {
      await screen("/page/one", '<input value="Old title"><textarea>Old body</textarea>');
      await field.fill("New title");
      await page.locator("textarea").fill("New body");
      await page.evaluate(() => {
        const entry = { title: "New title", body: "New body", inline: "", base: { title: "Old title", body: "Old body" } };
        const data = JSON.stringify({pages: [["page:one", entry]]});
        sessionStorage.setItem("tempo:flow:tab:v1", JSON.stringify({owner: "practice", savedAt: Date.now(), data}));
        document.body.setAttribute("data-guard", "");
      });
      expect(await pending()).toBe(true);
      await store();
    });
    check("a corrected memory without a draft still asks", true, async ({ screen, field, pending }) => {
      await screen("/settings", '<textarea name="text">Original</textarea>');
      await field.fill("Corrected");
      expect(await pending()).toBe(true);
      await screen("/settings", '<textarea name="text">Corrected</textarea>');
    });
    check("a replaced record cannot confirm its obsolete text", true, async ({ screen, page, field, pending, store }) => {
      await screen("/tasks", task);
      await field.fill("First version");
      await writeTask(page, "First version");
      expect(await pending()).toBe(true);
      await writeTask(page, "Different version");
      expect(await pending()).toBe(true);
      await store();
    });
    check("a last change before unmount invalidates earlier matching text", true, async ({ screen, page, field, pending, store }) => {
      await screen("/tasks", task);
      await field.fill("First version");
      await writeTask(page, "First version");
      expect(await pending()).toBe(true);
      await field.evaluate(node => {
        (node as HTMLInputElement).value = "Late dictation";
        node.remove();
      });
      await store();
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
