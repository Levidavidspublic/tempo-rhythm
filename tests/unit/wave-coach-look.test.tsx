import { expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, expect as check } from "@playwright/test";

test("Coach at page and panel widths keeps a Hebrew draft, retries once and protects practice", async () => {
  const web = join(import.meta.dir, "../../apps/web");
  const file = join(mkdtempSync(join(tmpdir(), "coach-width-")), "entry.tsx");
  writeFileSync(file, `
    /** @jsxRuntime classic */
    /** @jsx React.createElement */
    import React from "${web}/node_modules/react";
    import {createRoot} from "${web}/node_modules/react-dom/client";
    import {Context} from "${web}/components/flow/ui";
    import {Coach, Chat} from "${web}/components/flow/Coach";
    const view={uid:"local",id:"",mock:location.pathname==="/practice",rows:{coach_settings:[]},client:{list:async()=>[]}};
    const Screen=location.pathname==="/chat"?Chat:Coach;
    createRoot(document.querySelector("fieldset")).render(<Context.Provider value={view}><Screen/></Context.Provider>);
  `);
  const bundle = Bun.spawnSync([process.execPath, "build", file, "--target", "browser", "--minify",
    "--define", 'process.env={"NODE_ENV":"production"}']);
  if (!bundle.success) throw Error(bundle.stderr.toString());
  const css = await Bun.file(join(web, "components/flow/areas/coach.css")).text();
  const browser = await chromium.launch({executablePath: Bun.which("chromium") ?? undefined, args:["--no-sandbox"]});
  try {
    for (const width of [1366,380,390]) {
      const page = await browser.newPage({ viewport:{width:width===380?1366:width,height:768} });
      let asks = 0;
      await page.route("**/*", route => {
        if (route.request().method()==="GET") return route.fulfill({contentType:"text/html", body:
          `<style>*{box-sizing:border-box}fieldset{margin:0;padding:0;border:none;min-width:0}${css}</style>
          <div class="tf" data-tempo-flow style="width:${width}px"><fieldset></fieldset></div>`});
        const op=route.request().postDataJSON().op;
        return route.fulfill({json: op==="ask" ? (++asks===1 ? {error:"Offline"} :
          {text:"Small steps",meta:{model:"private-model",byok:true,intensity:"think"}}) : {chats:[]}});
      });
      const open = async (screen:string) => {
        await page.goto("http://localhost:3115/"+screen);
        await page.addScriptTag({type:"module",content:bundle.stdout.toString()});
      };
      await open("coach");
      const box = page.locator("textarea");
      await box.fill("שלום");
      await box.press("Shift+Enter");
      await open("chat");
      await check(box).toHaveValue("שלום\n");
      await box.press("Enter");
      await check(box).toHaveValue("שלום\n");
      await page.getByRole("button",{name:"Try again",exact:true}).click();
      await check(page.getByText("Small steps")).toBeVisible();
      expect(asks).toBe(2);
      await check(page.getByText(/your key/)).toBeVisible();
      expect(await page.locator("body").innerText()).not.toContain("private-model");
      expect(await page.locator("fieldset").evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
      const rect=await page.locator("[data-component=Composer]").boundingBox();
      expect(rect?.height).toBeLessThanOrEqual(150);
      expect((rect?.y ?? 0)+(rect?.height ?? 0)).toBeLessThanOrEqual(768);
      await open("practice");
      await box.fill("אני רוצה למות");
      await check(page.getByRole("alert")).toContainText("1201");
      await check(page.getByRole("button")).toHaveCount(1);
      await page.close();
    }
  } finally { await browser.close(); }
}, 90000);
