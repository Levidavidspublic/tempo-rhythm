import { afterAll, beforeAll, expect, test } from "bun:test";
import { join } from "node:path";
import { type Browser, chromium } from "@playwright/test";
import { fixtureScript } from "./fixture-script";

let browser: Browser;
let bundle: string;
beforeAll(async () => {
  const web = join(import.meta.dir, "../../apps/web");
  const built = await Bun.build({
    target: "browser", format: "iife", entrypoints: ["fixture.tsx"],
    define: { "process.env": '{"NODE_ENV":"production"}' },
    plugins: [{
      name: "fixture",
      setup(build) {
        build.onResolve({ filter: /^fixture\.tsx$/ }, () => ({ path: "fixture.tsx", namespace: "fixture" }));
        build.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
          loader: "tsx", resolveDir: web,
          contents: `
            import {createElement as h} from "${web}/node_modules/react/index.js";
            import {createRoot} from "${web}/node_modules/react-dom/client.js";
            import {NoticeOwner} from "${web}/lib/first-words-client";
            import {useVoice} from "${web}/lib/guide/voice";
            import {BringIn} from "${web}/lib/self/BringIn";
            import {calendar} from "${web}/lib/insforge/flow/dates";
            import {Context} from "${web}/components/flow/ui";
            const root = createRoot(document.body);
            const events = window.events = [];
            window.fetch = async (_, init) => Response.json({...JSON.parse(init.body), allowed:true});
            window.SpeechRecognition = class {
              start(){window.mic = this}
              abort(){events.push("abort")}
            };
            Object.defineProperty(window, "speechSynthesis", {value:{
              speak(u){window.playing = u; events.push("speak")},
              cancel(){events.push("cancel")}
            }});
            window.SpeechSynthesisUtterance = class {};
            function Voice() {
              window.voice = useVoice(word => events.push(word));
              return null;
            }
            window.leave = () => root.unmount();
            window.mount = mode => {
              const view = {rows:{}, cal:calendar("Asia/Jerusalem"), memoryReview:[
                {id:"m", box:"memories", content:"Tea", day:"2027-01-01", selected:true, fits:true}
              ]};
              root.render(mode === "voice" ? h(NoticeOwner.Provider,{value:"owner"},h(Voice))
                : h(Context.Provider,{value:view},h(BringIn)));
            };
          `,
        }));
      },
    }],
  });
  if (!built.success) throw new AggregateError(built.logs);
  bundle = await built.outputs[0].text();
  browser = await chromium.launch();
}, 30000);
afterAll(async () => browser?.close());

test("leaving voice aborts the mic and cancels speech before late callbacks", async () => {
  const page = await browser.newPage();
  try {
    await fixtureScript(page, bundle);
    // An added module script runs a moment after it is in the page.
    await page.waitForFunction(() => typeof (window as any).mount === "function");
    await page.evaluate(() => (window as any).mount("voice"));
    await page.waitForFunction(() => (window as any).voice?.canTalk);
    const events = await page.evaluate(async () => {
      const w = window as any;
      await w.voice.talk();
      await w.voice.say("Hello", "", { follow: true, done() {} });
      w.leave();
      w.mic.onresult({ results: [[{ transcript: "late" }]] });
      w.playing.onend();
      return w.events;
    });
    expect(events).toEqual(["speak", "cancel", "abort"]);
  } finally {
    await page.close();
  }
}, 15000);

test("an open import updates its dates at workspace midnight", async () => {
  const page = await browser.newPage({ timezoneId: "UTC" });
  try {
    await page.clock.install({ time: new Date("2027-01-01T21:59:30Z") });
    await fixtureScript(page, bundle);
    // An added module script runs a moment after it is in the page.
    await page.waitForFunction(() => typeof (window as any).mount === "function");
    await page.evaluate(() => (window as any).mount("import"));
    await page.getByText("noted today").waitFor({ timeout: 5000 });
    await page.clock.fastForward(31000);
    await page.getByText("noted yesterday").waitFor({ timeout: 2500 });
  } finally {
    await page.close();
  }
}, 15000);
