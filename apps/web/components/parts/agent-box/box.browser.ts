import * as Bun from "bun";
import assert from "node:assert/strict";
import { launchChrome } from "../../../../../tests/unit/launch-chrome";

const bundle = Bun.spawnSync([
  "bun", "build", "./box.fixture.tsx", "--target=browser", "--format=iife", "--loader", ".css:text",
  "--minify", "--define", "process.env=" + JSON.stringify({
    NEXT_PUBLIC_TEMPO_PART_AGENT_BOX: "1", NEXT_PUBLIC_TEMPO_PART_AGENT_YES: "1",
    NEXT_PUBLIC_TEMPO_PART_SENDTASK: "1", NEXT_PUBLIC_TEMPO_CREW: "1",
  }),
], { cwd: import.meta.dir });
assert.equal(bundle.exitCode, 0, bundle.stderr.toString());
const browser = await launchChrome({});
try {
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 760 } });
    page.setDefaultTimeout(6000);
    page.on("pageerror", e => console.error(e.message));
    const calls: string[] = [];
    let offline = false;
    await page.route("**/*", route => {
      if (route.request().isNavigationRequest()) return route.fulfill({ contentType: "text/html",
        body: '<style>body{font:18px system-ui;color:CanvasText;background:Canvas}main{max-width:38rem;margin:auto}.stack{display:grid;gap:12px}textarea,button{font:inherit;min-height:44px}textarea{width:95%}</style><body></body>' });
      const { op, uid } = route.request().postDataJSON();
      if (op === "choices") return route.fulfill({ json: { uid, agents: [{ id: "agent", name: "Codex" }] } });
      calls.push(op);
      if (offline) return route.abort();
      return route.fulfill({ json: op === "review" ? { crew: "job" } : op === "suggest" ? { hint: "budget" } :
        { chatId: "answer", saved: true, text: "One step." } });
    });
    const field = page.getByLabel("What do you want done?");
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const visit = async (path = "/agents") => {
      await page.goto("https://fixture.invalid" + path);
      await page.addScriptTag({ content: bundle.stdout.toString() });
      await field.waitFor();
    };
    await visit();
    for (const words of ["I want to kill myself", "אני רוצה להתאבד"]) {
      await field.fill("word ".repeat(600) + words);
      for (const number of ["101", "1201"]) await page.locator('a[href="tel:' + number + '"]').first().click({ trial: true });
    }
    await field.fill("Book the dentist");
    await page.getByText("No connected agent can do this.").waitFor();
    await button("Keep it as a task").click();
    await button("Open task").click();
    assert.equal(await page.title(), "Book the dentist");
    await field.fill("Fix my code");
    await page.getByText("Codex", { exact: true }).waitFor();
    await button("Change").click();
    await button("Coach").click();
    await button("Ask Coach").waitFor();
    assert.deepEqual(calls, []);
    offline = true;
    await button("Ask Coach").click();
    await page.getByText(/Couldn’t confirm delivery/).waitFor();
    await visit("/agents?second");
    assert.equal(await field.inputValue(), "");
    offline = false;
    await visit();
    assert.equal(await field.inputValue(), "Fix my code");
    await button("Ask Coach").click();
    const href = await page.getByRole("link", { name: "Open Coach’s answer" }).getAttribute("href");
    assert.equal(href, "/coach#box/answer");
    await visit(href);
    await page.waitForFunction(() => document.title === "answer");
    await visit();
    await field.fill("This broke");
    await button("Ask Coach to choose").click();
    await page.getByText(/budget is used up/).waitFor();
    await field.fill("Fix the code");
    await button("Send for approval").dblclick();
    await page.getByText(/Waiting for your yes/).waitFor();
    await button("Open task").click();
    assert.equal(await page.title(), "Fix the code");
    assert.deepEqual(calls, ["ask", "ask", "suggest", "review"]);
    console.log(width, "help, dentist, choice, offline, reload, owner, Coach link, budget and one review passed");
    await page.close();
  }
} finally {
  await browser.close();
}
