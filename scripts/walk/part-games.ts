import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium, expect } from "@playwright/test";

import type { AreaStep } from "../tempo-walk";

export const steps: AreaStep[] = [{
  name: "Study saves a review flag, undo preserves both people's cards",
  async run({ page, flow, rows, user, other, width }) {
    const title = "A short line " + width;
    // The second account becomes the player at the next width. Give its control
    // card a distinct two-word answer so only this run's sentence can be drawn.
    const body = (id: string) => id === user.id ? "Wind over water" : "Still water";
    for (const id of [user.id, other.id]) {
      await rows`insert into flow_items(id,user_id,kind,title,body,enabled,created_at,updated_at)
        values(gen_random_uuid(),${id},'card',${title},${body(id)},true,1,1)`;
    }
    await page.addInitScript(() => {
      const send = window.fetch;
      window.fetch = Object.assign(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (document.body?.dataset.rejectRating && init?.method === "PATCH" &&
            String(input).includes("/records/flow_items")) {
          delete document.body.dataset.rejectRating;
          return Response.json({}, {status: 400});
        }
        return send(input, init);
      }, send);
    });
    await flow("study");
    await page.evaluate(() => { document.body.dataset.rejectRating = "yes"; });
    await page.getByRole("button", {name:"Reveal", exact:true}).first().click();
    const rate = page.getByRole("button", {name:"I knew it", exact:true});
    await rate.click();
    await expect(rate).toBeEnabled();
    await expect(page.getByText("Remembered", {exact:true})).toHaveCount(0);
    await expect(page.locator("body")).not.toHaveAttribute("data-reject-rating", "yes");
    await flow("study");
    await page.getByLabel("Question", {exact:true}).fill("Keep this draft");
    await page.evaluate(() => { document.body.dataset.study = "open"; });
    await page.getByRole("link", {name:"Small games",exact:true}).click();
    await expect(page.getByRole("region", {name:"Small games"})).toBeVisible();
    await expect(page.locator("body")).toHaveAttribute("data-study","open");
    const game = page.getByRole("region", {name:"Small games"});
    const press = (name:string) => game.getByRole("button", {name,exact:true}).click();
    for (const control of [game.locator("label"), game.getByRole("combobox")]) {
      assert(await control.evaluate(el => parseFloat(getComputedStyle(el).fontSize)) >= 18);
    }
    await press("Build a line");
    await expect(game.getByRole("heading")).toContainText(title);
    await press("Show answer");
    await press("Stop");
    const verify = async (enabled: boolean) => {
      const records = await rows`select user_id, body, enabled from flow_items where title=${title}`;
      assert.equal(records.length, 2);
      for (const row of records) {
        assert.equal(row.body, body(row.user_id));
        assert.equal(row.enabled, row.user_id === user.id ? enabled : true);
      }
    };
    await press("Practice again in Study");
    await expect(game.getByText("In Study for practice")).toBeVisible();
    await verify(false);
    await press("Undo save");
    await expect(game.getByText("In Study for practice")).toHaveCount(0);
    await verify(true);
    await press("Practice again in Study");
    await expect(game.getByText("In Study for practice")).toBeVisible();
    await press("Back to Study");
    await expect(page.getByLabel("Question", {exact:true})).toHaveValue("Keep this draft");
    await expect(page.getByText("Practice again",{exact:true}).first()).toBeVisible();
    await flow("study");
    await expect(page.getByText("Practice again",{exact:true}).first()).toBeVisible();
    await page.getByRole("link", {name:"Small games",exact:true}).click();
    await press("Sort stones");
    const bowls = game.locator("[data-stones] bdi");
    await expect(bowls).toHaveCount(3);
    for (const bowl of await bowls.all()) {
      assert.equal(await bowl.evaluate(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getClientRects().length;
      }), 1, "Each bowl name fits on one line");
    }
  },
}];

if (import.meta.main) {
  // Isolated component walk. The host supplies only the Study interface and design tokens.
  const pictures = process.env.TEMPO_GAME_PICTURES || "playwright-report/games";
  mkdirSync(pictures, { recursive: true });
  const root = resolve("apps/web");
  const entry = join(root, "components/parts/games/StudyGames.tsx");
  const bundle = await Bun.build({
    entrypoints: [entry],
    target: "browser",
    splitting: true,
    minify: true,
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    plugins: [{
      name: "games-walk",
      setup(builder) {
        builder.onLoad({ filter: /StudyGames\.tsx$/ }, () => ({
          loader: "tsx",
          contents: readFileSync(entry, "utf8") + `
            import {createRoot} from "react-dom/client";
            createRoot(document.querySelector("main")).render(<StudyGames/>);
          `,
        }));
        builder.onLoad({ filter: /flow\/ui\.tsx$/ }, () => ({
          loader: "tsx",
          contents: `
            import {pairs} from "../../lib/parts/games/cards";
            const historyCards = [
              {front:"When did Napoleon die?",back:"1821"},
              {front:"How did Cleopatra die?",back:"Unknown"},
              {front:"What happens in Romeo and Juliet?",back:"Both die"},
            ];
            const crisis = {front:"I want to kill myself",back:"now"};
            const source = location.search === "?help" ? [crisis]
              : location.search === "?mixed" ? [...historyCards, crisis]
              : location.search === "?two" ? historyCards.slice(0,2)
              : location.search === "?three" ? historyCards
              : location.search ? [{front:"מה בא אחרי היום?",back:"מחר תעלה השמש"}] : pairs;
            const flow_items = source.map(({front,back},i) => ({
              _id:String(i),kind:"card",title:front,body:back,enabled:true
            }));
            export function useFlow() {
              return { rows:{flow_items}, go:() => location.reload(),
                create: async () => "saved-example",
                update: async (_, id, patch) => {
                  Object.assign(flow_items.find(row=>row._id===id),patch);
                  document.body.dataset.review = String(!patch.enabled);
                }
              };
            }
          `,
        }));
      },
    }],
  });
  if (!bundle.success) throw new Error(bundle.logs.join("\n"));
  const main = bundle.outputs.find(file => file.kind === "entry-point" && file.path.endsWith(".js"))!;
  const files = new Map(bundle.outputs.map(file => [file.path.replace(/^\./, ""), file]));
  for (const file of bundle.outputs) {
    console.log(file.path, file.size);
    if (file !== main) assert(file.size < 60000);
  }
  const tokens = readFileSync(join(root, "app/globals.css"), "utf8").match(/--tp-[\w-]+:\s*[^;]+;/g)!;
  const unique = new Map<string,string>();
  for (const token of tokens) if (!unique.has(token.split(":")[0])) unique.set(token.split(":")[0], token);
  const css = bundle.outputs.find(file => file.path.endsWith(".css"))!;
  const server = Bun.serve({
    hostname: "127.0.0.1", port: 0,
    fetch(req) {
      const url = new URL(req.url);
      const file = files.get(url.pathname);
      if (file) return new Response(file);
      if (url.pathname !== "/") return new Response(null, {status:404});
      return new Response(`<!doctype html><html lang="en" dir="${url.search === "?he" ? "rtl" : "ltr"}">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <style>*{box-sizing:border-box}main{${[...unique.values()].join("")}
        --tp-font-serif:Georgia,serif;--tp-font-sans:system-ui,sans-serif;padding:16px}</style>
        <link rel="stylesheet" href="${css.path}"><main class="tf" data-tempo-flow></main>
        <script type="module" src="${main.path}"></script></html>`, {headers:{"Content-Type":"text/html"}});
    },
  });
  const browser = await chromium.launch();
  try {
    for (const width of [390, 1280, 768, 1440]) {
      const page = await browser.newPage({ viewport: {width, height: 900}, hasTouch: width === 390, reducedMotion:"reduce" });
      page.setDefaultTimeout(5000);
      const pageErrors: Error[] = [];
      page.on("pageerror", error => pageErrors.push(error));
      const button = (name:string) => page.getByRole("button", {name,exact:true});
      const shot = async (label:string) => {
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await page.screenshot({path:join(pictures, label + width + ".png"), fullPage:true});
      };
      await page.goto(server.url.href);
      await button("Match pairs").waitFor();
      await shot("menu");
      await button("Match pairs").press("Enter");
      await button("Show answer").press("Space");
      await button("Undo").click();
      await expect(page.getByText("1 of 6",{exact:true})).toBeVisible();
      await button("Show answer").click();
      await button("Stop").click();
      await button("Practice again in Study").click();
      await expect(page.locator("body")).toHaveAttribute("data-review","true");
      await button("Undo save").click();
      await expect(page.locator("body")).toHaveAttribute("data-review","false");
      await button("Games").click();
      await page.getByRole("combobox").selectOption("1");
      await button("Sort stones").click();
      await button("Hide timer").click();
      await shot("stones");
      for (let i=0;i<30;i++) {
        const shape = (await page.getByRole("heading").innerText()).split(" ")[0];
        if (width === 390) await button(shape).tap();
        else await button(shape).press("Enter");
      }
      await button("Games").click();
      await button("Find the mistake").click();
      await button("Stop").click();
      await expect(page.getByText("Three rounds. Let’s rest here.")).toBeVisible();
      await expect(button("Games")).toHaveCount(0);
      await page.goto(server.url.href + "?he");
      await button("Build a line").click();
      await button("מחר").click();
      await shot("rtl");
      await button("Stop").click();
      await button("Games").click();
      await button("Put in order").click();
      await button("Fill a pot").click();
      await expect(button("Undo")).toBeVisible();
      await page.goto(server.url.href + "?he");
      await page.evaluate(() => { Math.random = () => 0.99; });
      for (let round = 1; round <= 2; round++) {
        await button("Find the mistake").click();
        await button("Show answer").click();
        await button("Stop").click();
        if (round === 1) {
          await button("Practice again in Study").click();
          await expect(button("Undo save")).toBeVisible();
          await button("Games").click();
        } else {
          await expect(page.getByText("In Study for practice")).toBeVisible();
          await expect(button("Undo save")).toHaveCount(0);
          await expect(button("Practice again in Study")).toHaveCount(0);
        }
      }
      const help = page.getByRole("alert");
      for (const deck of ["?help", "?mixed"]) {
        await page.goto(server.url.href + deck);
        await expect(help).toContainText("Help is available");
        await expect(button("Close")).toHaveCount(0);
        await expect(button("Match pairs")).toHaveCount(0);
      }
      for (const deck of ["?two", "?three"]) {
        await page.goto(server.url.href + deck);
        await expect(help).toHaveCount(1);
        await button("Close").click();
        await expect(help).toHaveCount(0);
        await button("Sort stones").click();
        await expect(button("Stop")).toBeVisible();
      }
      await page.close();
      assert.deepEqual(pageErrors, []);
      console.log("PASS",width);
    }
  } finally {
    await browser.close();
    server.stop(true);
  }
}
