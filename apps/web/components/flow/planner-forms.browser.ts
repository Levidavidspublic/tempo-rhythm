import { build } from "bun";
import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { chromium } from "@playwright/test";

const forms = [
  ["/notes/new", "Start blank", { title: "Light" }],
  ["/journal", "Add reflection", { title: "Evening", body: "First line\nSecond line" }],
  ["/routines", "Add routine", { title: "Pack", body: "Lens\nBag" }],
  ["/habits", "Add habit", { name: "Review", cadence: "weekly" }],
  ["/goals", "Add goal", { title: "Exhibit" }],
] as const;

test("new planner forms survive reload and rejected saves and stay with their owner", async () => {
  const bundle = await build({
    entrypoints: [import.meta.dir + "/planner-forms-fixture.tsx"],
    target: "browser",
    define: { "process.env": '{"NODE_ENV":"production"}' },
    loader: { ".css": "text" },
    plugins: [{
      name: "planner-forms",
      setup(builder) {
        builder.onResolve({ filter: /planner-forms-fixture\.tsx$/ }, ({ path }) => ({
          path, namespace: "fixture",
        }));
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
          loader: "tsx", resolveDir: import.meta.dir, contents: `
            import {createRoot} from "react-dom/client";
            import {LocaleProvider} from "../providers/LocaleProvider";
            import {ThemeProvider} from "../providers/ThemeProvider";
            import {Workspace} from "./App";
            import {practice} from "../../lib/insforge/flow/practice";
            import {fail} from "../../lib/insforge/flow/contract";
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
          `,
        }));
      },
    }],
  });
  if (!bundle.success) throw new AggregateError(bundle.logs);
  const js = await bundle.outputs[0].text();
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
