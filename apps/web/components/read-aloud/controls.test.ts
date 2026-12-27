import { expect, test } from "bun:test";
import { build } from "bun";
import { mkdtempSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { launchChrome } from "../../../../tests/unit/launch-chrome";

test("Listen tap, replay, stop, revision switch and removal", async () => {
  const entry = join(mkdtempSync(join(tmpdir(), "controls-")), "entry.ts");
  const web = resolve(import.meta.dir, "../..");
  writeFileSync(
    entry,
    `
 import {createElement as h} from "${web}/node_modules/react";
 import {createRoot} from "${web}/node_modules/react-dom/client";
 import {Listen} from "${import.meta.dir}/Listen";
 import {createReplaySession} from "${import.meta.dir}/replay";
 const root=createRoot(document.body.appendChild(document.createElement("main")));
 const session=createReplaySession("A");
 const control=({playing,toggle})=>h("button",{onClick:toggle},playing?"Stop":"Listen");
 const d=document.body.dataset;
 let requests=0,plays=0,stops=0;
 function show(revision){
 const sentences=["One step."];
 root.render(revision?h(Listen,{control,sentences,
 replay:{session,source:{owner:"A",id:"note",revision,voice:"one",version:"1"},sentences,authorize:async()=>true},
 request:async()=>{d.requests=String(++requests);return new Response(new Uint8Array(8),{headers:{"Content-Type":"audio/pcm"}})},
 output:()=>({play:async()=>{d.plays=String(++plays);if(plays>1)await new Promise(()=>{})},stop:()=>d.stops=String(++stops)})
 }):null)
 }
 window.addEventListener("change",()=>show("2"));
 window.addEventListener("remove",()=>show(null));
 show("1");
 `
  );
  const bundle = await build({
    entrypoints: [entry],
    format: "iife",
    target: "browser",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  expect(bundle.success).toBe(true);
  const browser = await launchChrome({ headless: true });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(2500);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addScriptTag({ content: await bundle.outputs[0].text() });
    const tap = async (n: number) => {
      await page.getByRole("button", { name: "Listen" }).click();
      await page.waitForFunction((count) => document.body.dataset.plays === String(count), n);
    };
    await tap(1);
    await tap(2);
    expect(await page.getAttribute("body", "data-requests")).toBe("1");
    await page.getByRole("button", { name: "Stop" }).click();
    await tap(3);
    await page.evaluate(() => window.dispatchEvent(new Event("change")));
    await page.waitForFunction(() => document.body.dataset.stops === "3");
    await tap(4);
    expect(await page.getAttribute("body", "data-requests")).toBe("2");
    await page.evaluate(() => window.dispatchEvent(new Event("remove")));
    await page.waitForFunction(() => document.body.dataset.stops === "4");
    expect(await page.locator("button").count()).toBe(0);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}, 15000);
