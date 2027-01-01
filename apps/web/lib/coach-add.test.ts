import { file, spawnSync } from "bun";
import { expect, test } from "bun:test";
import { doseSentence } from "./ai/dose";
import { launchChrome } from "../../../tests/unit/launch-chrome";

// Bundle the real Coach with the device switch enabled only inside this browser.
const fixture = `
  import { createPortal } from "react-dom";
  import { createRoot } from "react-dom/client";
  import { NoticeOwner } from "./first-words-client";
  import { Coach } from "../components/flow/Coach";
  import { Context } from "../components/flow/ui";
  import { Drafts, openDrafts } from "../components/flow/Pages";
  import { calendar } from "./insforge/flow/dates";
  const cal = calendar("UTC");
  const view = { uid: "example", mock: false, id: "", rows: {coach_settings: []},
    client: { async list() { return []; } }, cal, day: cal.date() };
  const main = document.querySelector("main");
  const host = main.querySelector("fieldset div");
  const coach = (
    <Context.Provider value={view}>
      <Drafts.Provider value={openDrafts(view.uid)}>
        <NoticeOwner.Provider value={view.uid}><Coach /></NoticeOwner.Provider>
      </Drafts.Provider>
    </Context.Provider>
  );
  createRoot(host ? document.querySelector("aside") : main).render(
    host ? createPortal(<fieldset>{coach}</fieldset>, host) : coach
  );
`;
const bundle = spawnSync([process.execPath, "-e", String.raw`
  const contents = await Bun.stdin.text();
  const result = await Bun.build({
    entrypoints: ["./coach-add.test.ts"], target: "browser", loader: { ".css": "text" },
    define: { "process.env": '{"NODE_ENV":"production","NEXT_PUBLIC_TEMPO_DEVICE_VOICE":"1"}' },
    plugins: [{ name: "coach-add", setup(builder) {
      builder.onLoad({filter: /Device(Voice|Dictation)\.tsx$/}, async ({path}) => ({
        loader: "tsx",
        contents: 'if (document.body.dataset.block === "' + path.split("/").pop() + '") throw Error("offline");\n' + await Bun.file(path).text(),
      }));
      builder.onLoad({filter: /coach-add\.test\.ts$/}, () => ({loader: "tsx", contents}));
    }}],
  });
  if (!result.success) throw Error(result.logs.join("\n"));
  await Bun.write(Bun.stdout, result.outputs[0]);
`], { cwd: import.meta.dir, stdin: Buffer.from(fixture) });
if (!bundle.success) throw Error(bundle.stderr.toString());

const crisis = "I took too many pills";
const ordinary = "I cannot open the letter";
for (const width of [320, 390, 1280]) {
  for (const path of ["Dictate a sentence", "Voice preview", "Draft an action", "I feel overwhelmed", "Settings"]) {
    for (const words of path === "Settings" ? [ordinary] : [ordinary, crisis, "completed steps"]) {
      test(`Coach Add at ${width} · ${path} · ${words}`, async () => {
        const browser = await launchChrome({ args: ["--no-sandbox"] });
        try {
          const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width, height: width === 320 ? 568 : 820 } });
          page.setDefaultTimeout(4000);
          let steps = 0;
          await page.route("**/*", route => {
            const request = route.request();
            if (request.url() === "https://voice.invalid/") return route.fulfill({
              contentType: "text/html", body: width === 320
                ? '<div class="tf" data-tempo-flow><div class="content"><main></main></div></div>'
                : '<div class="tf" data-tempo-flow><main class="coach-space"></main></div>',
            });
            if (request.url() !== "https://voice.invalid/api/flow/coach") return route.abort();
            const { op, owner, version } = request.postDataJSON();
            if (op === "stuck") return route.fulfill({ json: {
              firstStep: ++steps === 1 ? "Find a pen." : "Write one word.", minutes: 1, askNext: "",
            } });
            return route.fulfill({ json: op === "first_words" ? { owner, version, allowed: true } : { chats: [], models: [] } });
          });
          await page.goto("https://voice.invalid/");
          await page.evaluate(() => {
            class Recognition {
              static async available() { return "available"; }
              get processLocally() { return true; }
              set processLocally(_value: boolean) {}
              onstart!: () => void;
              onresult!: (event: unknown) => void;
              start() {
                this.onstart();
                window.addEventListener("finish", () => this.onresult({
                  results: [{ isFinal: true, 0: { transcript: "Choose a page." } }],
                }), { once: true });
              }
              stop() {}
              abort() {}
            }
            Object.defineProperty(window, "SpeechRecognition", { value: Recognition });
          });
          if (width === 320) {
            const globals = await file(import.meta.dir + "/../app/globals.css").text();
            await page.addStyleTag({ content: globals.match(/:root\s*\{[^{}]*--tp-paper:[^{}]*\}/)![0] });
            await page.addStyleTag({ content: "*{box-sizing:border-box} body{margin:0} .tf[data-tempo-flow]{display:block}" });
          }
          for (const css of ["flow.css", "areas/coach.css"]) {
            const content = await file(import.meta.dir + "/../components/flow/" + css).text();
            await page.addStyleTag({ content: content.replace(/^@import .*$/gm, "") });
          }
          await page.addScriptTag({ content: bundle.stdout.toString(), type: "module" });
          const button = (name: string) => page.getByRole("button", { name, exact: true });
          const add = button("Add");
          if (path === "Settings") {
            const query = page.getByLabel("Look up a memory through Executor");
            await button(path).click();
            await query.fill(words);
            await add.click();
            await button(path).click();
            expect(await query.inputValue()).toBe(words);
            return;
          }
          await button("I’m stuck").click();
          const field = page.getByLabel(/What is in the way/);
          if (words === "completed steps") {
            await field.fill(ordinary);
            await page.locator("form").getByRole("button", { name: "I’m stuck" }).click();
            await button("Done, next step").click();
            await page.getByText("Step 2", { exact: true }).waitFor();
          } else {
            await field.fill(words);
            if (words === crisis) await page.getByRole("heading", { name: "Help is available" }).waitFor();
          }
          const checkHelp = async () => {
            if (words !== crisis) return;
            expect(await page.getByRole("heading", { name: "Help is available" }).isVisible()).toBe(true);
            for (const number of ["101", "1201"]) {
              const link = page.locator(`[role=alert] a[href="tel:${number}"]:visible`).first();
              expect(await link.isVisible()).toBe(true);
              expect(await link.evaluate(el => {
                const r = el.getBoundingClientRect();
                return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
              })).toBe(true);
            }
          };
          await add.click();
          await checkHelp();
          await button(path).click();
          if (path === "Dictate a sentence") {
            await page.getByText(/Listening on this device/).waitFor();
            await page.evaluate(() => window.dispatchEvent(new Event("finish")));
            await button(path).waitFor({ state: "hidden" });
            expect(await page.getByRole("textbox", { name: "Message", exact: true }).inputValue()).toBe("Choose a page.");
          } else {
            await checkHelp();
            const back = button(path === "I feel overwhelmed" ? "Return" : "Back to step");
            expect(await back.isVisible()).toBe(true);
            await back.click();
          }
          if (words === "completed steps") {
            expect(await page.getByText("Step 2", { exact: true }).isVisible()).toBe(true);
            expect(await page.getByRole("listitem").filter({ hasText: "Find a pen." }).isVisible()).toBe(true);
          } else {
            expect(await field.isVisible()).toBe(true);
            expect(await field.inputValue()).toBe(words);
            await checkHelp();
          }
        } finally {
          await browser.close();
        }
      }, 20000);
    }
  }
}

const emergency = doseSentence("emergency", ordinary);
const reply = "Pick one page.";
const chat = { id: "11111111-1111-4111-8111-111111111111", title: "Letter", updatedAt: Date.now(), createdAt: Date.now(), archived: false, archivedAt: null, preview: "" };
for (const width of [390, 1280]) {
  const cases = [
    ...["Add", "Settings"].flatMap(panel => [emergency, reply].map(answer => ({ panel, answer }))),
    { panel: "Your chats", answer: "Saved answer" },
    { panel: "New chat", answer: "" },
  ];
  for (const { panel, answer } of cases) {
    test(`Coach messages at ${width} · stuck → ${panel} · ${answer || "empty thread"}`, async () => {
      const browser = await launchChrome({ args: ["--no-sandbox"] });
      try {
        const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width, height: 820 } });
        page.setDefaultTimeout(4000);
        await page.route("**/*", route => {
          const request = route.request();
          if (request.url() === "https://voice.invalid/") return route.fulfill({
            contentType: "text/html", body: '<div class="tf" data-tempo-flow><div class="content"><main></main></div></div>',
          });
          if (!["https://voice.invalid/api/chat", "https://voice.invalid/api/flow/coach"].includes(request.url())) return route.abort();
          const { op, owner, version, archived } = request.postDataJSON();
          if (op === "first_words") return route.fulfill({ json: { owner, version, allowed: true } });
          if (op === "threads") return route.fulfill({ json: { chats: archived ? [] : [chat] } });
          if (op === "open") return route.fulfill({ json: { chat: {
            ...chat, turns: [{ id: "t1", role: "assistant", content: answer }],
          } } });
          if (op === "ask") return route.fulfill({ json: {
            text: answer, meta: { model: "fake", intensity: "fast" }, sources: [], proposals: [],
            forget: [], chatId: chat.id, saved: true,
          } });
          return route.fulfill({ json: { models: [], proposals: [] } });
        });
        await page.goto("https://voice.invalid/");
        const globals = await file(import.meta.dir + "/../app/globals.css").text();
        await page.addStyleTag({ content: globals.match(/:root\s*\{[^{}]*--tp-paper:[^{}]*\}/)![0] });
        for (const css of ["areas/coach.css", "flow.css"]) {
          const content = await file(import.meta.dir + "/../components/flow/" + css).text();
          await page.addStyleTag({ content: content.replace(/^@import .*$/gm, "") });
        }
        await page.addStyleTag({ content: "*{box-sizing:border-box} body{margin:0} .tf[data-tempo-flow]{display:block} .sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}" });
        await page.addScriptTag({ content: bundle.stdout.toString(), type: "module" });
        const button = (name: string) => page.getByRole("button", { name, exact: true });
        await button("I’m stuck").click();
        const field = page.getByLabel(/What is in the way/);
        await field.fill(ordinary);
        await button(panel === "New chat" ? "Add" : panel).click();
        if (panel === "Your chats") await page.getByText(chat.title, { exact: true }).first().click();
        else if (panel === "New chat") await button("New chat").click();
        else {
          await page.getByRole("textbox", { name: "Message", exact: true }).fill("Everything feels far away tonight");
          await button("Send").click();
        }
        if (answer) {
          const message = page.locator(".tp-msg__text", { hasText: answer });
          await message.waitFor({ state: "attached" });
          expect(await message.isVisible()).toBe(true);
        } else {
          expect(await button("Draft an action").isVisible()).toBe(true);
        }
        expect(await field.isVisible()).toBe(false);
        expect(await button("Back to step").isVisible()).toBe(false);
        if (answer === emergency) {
          for (const number of ["101", "1201"]) {
            const links = page.locator(`a[href="tel:${number}"]:visible`);
            expect(await links.evaluateAll(items => items.some(el => {
              const r = el.getBoundingClientRect();
              return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
            }))).toBe(true);
          }
        }
      } finally {
        await browser.close();
      }
    }, 20000);
  }
}

for (const width of [390, 1280]) {
  for (const block of ["", "DeviceDictation.tsx", "DeviceVoice.tsx"]) {
    test(`Coach portal at ${width} · retain help and drafts · ${block || "Add"}`, async () => {
      const browser = await launchChrome({ args: ["--no-sandbox"] });
      try {
        const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: "reduce" });
        page.setDefaultTimeout(3000);
        await page.route("**/*", route => {
          if (route.request().url() === "https://voice.invalid/") return route.fulfill({
            contentType: "text/html",
            body: `<body data-block="${block}"><div class="tf" data-tempo-flow><main><div class="content">
              <fieldset><div><div></div></div></fieldset></div></main><aside></aside></div></body>`,
          });
          return route.fulfill({ json: { chats: [], models: [] } });
        });
        async function open() {
          await page.goto("https://voice.invalid/");
          for (const css of ["flow.css", "areas/coach.css"]) {
            const content = await file(import.meta.dir + "/../components/flow/" + css).text();
            await page.addStyleTag({ content: content.replace(/^@import .*$/gm, "") });
          }
          await page.addScriptTag({ content: bundle.stdout.toString(), type: "module" });
        }
        await open();
        const button = (name: string) => page.getByRole("button", { name, exact: true });
        const message = page.getByRole("textbox", { name: "Message", exact: true });
        const field = page.getByLabel(/What is in the way/);
        const help = page.getByRole("alert").filter({ hasText: "Help is available" });
        await message.fill(ordinary);
        await button("I’m stuck").click();
        await field.fill(crisis);
        await help.waitFor();
        await button("Add").click();
        if (block === "DeviceVoice.tsx") await button("Voice preview").click();
        if (block) await page.getByText(/unavailable/i).waitFor();
        const checkPanel = async () => {
          expect(await message.isVisible()).toBe(true);
          expect(await message.inputValue()).toBe(ordinary);
          expect(await button("Back to step").isVisible()).toBe(true);
        };
        await checkPanel();
        expect(await help.count()).toBe(1);
        for (const number of ["101", "1201"]) expect(await help.locator(`a[href="tel:${number}"]`).isVisible()).toBe(true);
        await help.getByRole("button", { name: "Close" }).click();
        await checkPanel();
        await button("Back to step").click();
        expect(await field.inputValue()).toBe(crisis);
        await open();
        await message.waitFor();
        if (!await field.isVisible()) await button("I’m stuck").click();
        expect(await field.inputValue()).toBe(crisis);
        expect(await message.inputValue()).toBe(ordinary);
        expect(await help.count()).toBe(1);
      } finally {
        await browser.close();
      }
    }, 20000);
  }
}

test("Listen reads digits, pauses, and cancels on typing and leaving", async () => {
  const browser = await launchChrome({ args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(4000);
    await page.route("**/*", route => {
      if (route.request().url() === "https://voice.invalid/") return route.fulfill({
        contentType: "text/html", body: "<main></main>",
      });
      const { owner, version } = route.request().postDataJSON();
      return route.fulfill({ json: { owner, version, allowed: true, chats: [], models: [] } });
    });
    await page.goto("https://voice.invalid/");
    await page.evaluate(() => {
      const body = document.body;
      Object.defineProperty(window, "speechSynthesis", { value: {
        speak(u: SpeechSynthesisUtterance) {
          body.dataset.spoken = u.text;
          window.addEventListener("finish", () => u.onend?.(new SpeechSynthesisEvent("end", { utterance: u })), { once: true });
        },
        cancel() { body.dataset.spoken = ""; },
      } });
    });
    await page.addScriptTag({ content: bundle.stdout.toString(), type: "module" });
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const input = page.getByLabel("Message", { exact: true });
    await button("Draft an action").click();
    await input.fill("40 rolls\n14 lemons");
    await button("Plan tasks").click();
    const spoken = (words: string) => page.locator(`body[data-spoken="${words}"]`).waitFor();
    expect(await page.locator("body").getAttribute("data-spoken")).toBeNull();
    await button("Listen").first().click();
    await spoken("40, four zero");
    expect(await page.locator("mark").textContent()).toBe("40");
    await button("Pause").click();
    await spoken("");
    await button("Resume").click();
    await spoken("40, four zero");
    await page.evaluate(() => window.dispatchEvent(new Event("finish")));
    await spoken(" rolls");
    await button("Next").click();
    await spoken("14, one four");
    await input.press("End");
    await input.press("s");
    await spoken("");
    await button("Plan tasks").click();
    await button("Read all, one at a time").click();
    await spoken("40, four zero");
    await button("Back to messages").click();
    await spoken("");
    expect(await input.inputValue()).toContain("40");
  } finally {
    await browser.close();
  }
}, 20000);
