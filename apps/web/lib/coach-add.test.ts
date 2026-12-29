import { file, spawnSync } from "bun";
import { expect, test } from "bun:test";
import { launchChrome } from "../../../tests/unit/launch-chrome";

// Bundle the real Coach with the device switch enabled only inside this browser.
const fixture = `
  import { createRoot } from "react-dom/client";
  import { NoticeOwner } from "./first-words-client";
  import { Coach } from "../components/flow/Coach";
  import { Context } from "../components/flow/ui";
  import { Drafts, openDrafts } from "../components/flow/Pages";
  import { calendar } from "./insforge/flow/dates";
  const cal = calendar("UTC");
  const view = { uid: "example", mock: false, id: "", rows: {coach_settings: []},
    client: { async list() { return []; } }, cal, day: cal.date() };
  createRoot(document.querySelector("main")).render(
    <Context.Provider value={view}>
      <Drafts.Provider value={openDrafts(view.uid)}>
        <NoticeOwner.Provider value={view.uid}><Coach /></NoticeOwner.Provider>
      </Drafts.Provider>
    </Context.Provider>
  );
`;
const bundle = spawnSync([process.execPath, "-e", String.raw`
  const contents = await Bun.stdin.text();
  const result = await Bun.build({
    entrypoints: ["./coach-add.test.ts"], target: "browser", loader: { ".css": "text" },
    define: { "process.env": '{"NODE_ENV":"production","NEXT_PUBLIC_TEMPO_DEVICE_VOICE":"1"}' },
    plugins: [{ name: "coach-add", setup(builder) {
      builder.onLoad({filter: /coach-add\.test\.ts$/}, () => ({loader: "tsx", contents}));
    }}],
  });
  if (!result.success) throw Error(result.logs.join("\n"));
  await Bun.write(Bun.stdout, result.outputs[0]);
`], { cwd: import.meta.dir, stdin: Buffer.from(fixture) });
if (!bundle.success) throw Error(bundle.stderr.toString());

const crisis = "I took too many pills";
const ordinary = "I cannot open the letter";
for (const width of [390, 1280]) {
  for (const path of ["Dictate a sentence", "Voice preview", "Draft an action", "I feel overwhelmed", "Settings"]) {
    for (const words of path === "Settings" ? [ordinary] : [ordinary, crisis, "completed steps"]) {
      test(`Coach Add at ${width} · ${path} · ${words}`, async () => {
        const browser = await launchChrome({ args: ["--no-sandbox"] });
        try {
          const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width, height: 820 } });
          page.setDefaultTimeout(4000);
          let steps = 0;
          await page.route("**/*", route => {
            const request = route.request();
            if (request.url() === "https://voice.invalid/") return route.fulfill({
              contentType: "text/html", body: '<div class="tf" data-tempo-flow><main class="coach-space"></main></div>',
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
          const helpInAdd = await page.getByRole("heading", { name: "Help is available" }).isVisible();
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
            if (words === crisis) expect(helpInAdd).toBe(true);
          }
        } finally {
          await browser.close();
        }
      }, 20000);
    }
  }
}
