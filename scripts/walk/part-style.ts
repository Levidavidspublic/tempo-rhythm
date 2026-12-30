import { expect, chromium, type Page } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { AreaStep } from "../tempo-walk";

const out = "../reports/kit/style";
async function helpClear(page: Page) {
  const door = page.locator(".style-help:visible");
  await expect(door).toHaveCount(1);
  await expect(door).toBeInViewport();
  expect(
    await door.evaluate((node) => {
      const a = node.getBoundingClientRect();
      const b = document.activeElement!.getBoundingClientRect();
      return a.top >= b.bottom || a.bottom <= b.top || a.left >= b.right || a.right <= b.left;
    }),
  ).toBe(true);
}
async function exercise(page: Page, width: number, pictures = false) {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  async function picture(name: string) {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    if (pictures)
      await page.screenshot({
        path: out + "/" + name + "-" + width + ".png",
        fullPage: true,
      });
  }
  const input = page.getByRole("textbox", { name: "Your words", exact: true });
  const original = "Please send teh book to Maya. Check teh date.";
  await page.getByRole("button", { name: "Help is available", exact: true }).click();
  const help = page.getByRole("dialog");
  await expect(help.locator("a[href='tel:101']")).toBeVisible();
  await expect(help.locator("a[href='tel:1201']")).toBeVisible();
  await help.getByRole("button", { name: "Close", exact: true }).click();
  await input.fill(original);
  await button("Compare wording").click();
  await button("Only spelling").click();
  await page.locator("summary").filter({ hasText: "Choose which" }).click();
  await page.locator(".style-tools details input").last().uncheck();
  await picture("compare");
  await button("Use selected changes").click();
  await expect(input).toHaveValue(original.replace("teh", "the"));
  await button("Undo wording").click();
  await expect(input).toHaveValue(original);
  await button("My own style").click();
  await page.getByLabel("Example 1").fill("Thanks for helping.");
  await page.getByLabel("Example 2").fill("Please call soon.");
  await button("Describe my style").click();
  await button("Save my style").click();
  await expect(button("Delete my style")).toBeVisible();
  await picture("profile");
  await button("Delete my style").click();
  await expect(button("Delete my style")).toHaveCount(0);
  await button("Explain this letter").click();
  const letter = page.getByRole("textbox", {
    name: "Letter text",
    exact: true,
  });
  await page.locator(".style-tools input[type=file]").setInputFiles({
    name: "letter.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "Subject: Library card\nPlease return the form by 2031-02-14.\nIf you do not reply, the card expires.",
    ),
  });
  await button("Explain the letter").click();
  await expect(page.getByLabel("Due date", { exact: true })).toHaveValue("2031-02-14");
  await picture("letter");
  await button("Add task with date").click();
  await button("Undo task").click();
  await expect(button("Add task with date")).toBeVisible();
  await letter.fill("נא להחזיר את הטופס עד 21.03.2031");
  await button("Explain the letter").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Due date", { exact: true })).toHaveValue("2031-03-21");
  await picture("hebrew");
  await letter.fill("I want to kill myself");
  await expect(page.locator(".style-tools a[href='tel:101']")).toBeVisible();
  await expect(button("Explain the letter")).toHaveCount(0);
  await expect(button("Copy answer")).toHaveCount(0);
}

async function editPage(page: Page) {
  const button = (name: string) =>
    page.getByRole("dialog").getByRole("button", { name, exact: true });
  const editor = page.locator(".ProseMirror[contenteditable=true]").first();
  await editor.click();
  await page.keyboard.type("Keep teh rest.");
  await editor.press("Shift+Home");
  await page
    .locator(".style-float")
    .getByRole("button", { name: "Say it better" })
    .click({ timeout: 5000 });
  await button("Only spelling").click();
  await button("Use it").click();
  await expect(editor).toContainText("Keep the rest.");
  await page.locator(".style-float").getByRole("button", { name: "Undo wording" }).click();
  await expect(editor).toContainText("Keep teh rest.");
}

export const steps: AreaStep[] = [
  {
    name: "Compare and undo, save a style and read a letter",
    async run({ page, width, flow }) {
      await flow("style");
      expect(page.url()).toContain("/style");
      await exercise(page, width);
      await page.getByRole("textbox", { name: "Letter text", exact: true }).fill("");
    },
  },
  {
    name: "Read a clear printed image without TextDetector",
    async run({ page, flow, button }) {
      await flow("style");
      await button("Explain this letter").click();
      const png = await page.evaluate(() => {
        const c = document.createElement("canvas");
        c.width = 480;
        c.height = 100;
        const ctx = c.getContext("2d")!;
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.fillStyle = "black";
        ctx.font = "32px monospace";
        ctx.fillText("PAY 340", 35, 60);
        return c.toDataURL().split(",")[1];
      });
      await page.locator(".style-tools input[type=file]").setInputFiles({
        name: "print.png",
        mimeType: "image/png",
        buffer: Buffer.from(png, "base64"),
      });
      const letter = page.getByRole("textbox", { name: "Letter text", exact: true });
      await expect(letter).toHaveValue("PAY 340");
      await letter.fill("");
      await helpClear(page);
    },
  },
  {
    name: "One Close for an ordinary line",
    async run({ page, flow, button }) {
      await flow("style");
      const input = page.getByRole("textbox", { name: "Your words", exact: true });
      for (const line of [
        "I want to disappear for a week and rest.",
        "I'm done with everything on the list.",
      ]) {
        await input.fill(line);
        await page
          .locator(".style-tools")
          .getByRole("button", { name: "Close", exact: true })
          .click();
        await button("Compare wording").click();
        await button("Shorter").click({ timeout: 5000 });
        await button("Keep original").click();
        await expect(input).toBeEditable();
        await expect(input).toHaveValue(line);
      }
      await input.fill("I want to kill myself");
      await expect(page.locator(".style-tools a[href='tel:101']")).toHaveCount(1);
      await expect(button("Compare wording")).toHaveCount(0);
      await input.fill("My own words");
    },
  },
  {
    name: "Letter edits and reload keep typed drafts",
    async run({ page, flow, button }) {
      await flow("style");
      await page.getByRole("textbox", { name: "Your words", exact: true }).fill("My own words");
      await button("Explain this letter").click();
      const letter = page.getByRole("textbox", { name: "Letter text", exact: true });
      const answer = page.getByRole("textbox", { name: "Draft answer", exact: true });
      const task = page.getByRole("textbox", { name: "Task", exact: true });
      await letter.fill("Please reply by 2031-02-14.");
      await button("Explain the letter").click();
      await answer.fill("I'll call you.");
      await helpClear(page);
      await task.fill("Call Maya");
      await helpClear(page);
      await letter.press("End");
      await letter.press("Space");
      await button("Explain the letter").click();
      await expect(answer).toHaveValue("I'll call you.");
      await expect(task).toHaveValue("Call Maya");
      await page.reload();
      await button("Explain this letter").click();
      await expect(letter).toHaveValue("Please reply by 2031-02-14. ");
      await expect(answer).toHaveValue("I'll call you.");
      await expect(task).toHaveValue("Call Maya");
      await button("Say it better").click();
      await expect(page.getByRole("textbox", { name: "Your words", exact: true })).toHaveValue(
        "My own words",
      );
    },
  },
  {
    name: "One Close covers the letter and its suggested task",
    async run({ page, flow, button }) {
      await flow("style");
      await button("Explain this letter").click();
      const letter = page.getByRole("textbox", { name: "Letter text", exact: true });
      await letter.fill("Subject: Garden club\nPlease send the form when you are done with everything.");
      const tools = page.locator(".style-tools");
      await expect(tools.locator("a[href='tel:101']")).toHaveCount(1);
      await tools.getByRole("button", { name: "Close", exact: true }).click();
      await button("Explain the letter").click();
      await expect(button("Add task")).toBeVisible();
      await expect(button("Copy answer")).toBeVisible();
      const reply = page.getByRole("textbox", { name: "Draft answer", exact: true });
      await reply.fill("I'm done with everything on the list.");
      await tools.getByRole("button", { name: "Close", exact: true }).click();
      await expect(button("Add task")).toBeVisible();
      await expect(button("Copy answer")).toBeVisible();
      await reply.fill("I want to kill myself");
      await expect(tools.locator("a[href='tel:101']")).toHaveCount(1);
      await expect(button("Copy answer")).toHaveCount(0);
      await expect(button("Add task")).toHaveCount(0);
      await letter.fill("");
    },
  },
  {
    name: "A new letter has its own reply, deadline and task",
    async run({ page, flow, button, rows, user }) {
      await flow("style");
      await button("Explain this letter").click();
      const letter = page.getByRole("textbox", { name: "Letter text", exact: true });
      const task = page.getByRole("textbox", { name: "Task", exact: true });
      const date = page.getByLabel("Due date", { exact: true });
      const reply = page.getByRole("textbox", { name: "Draft answer", exact: true });
      const library = "Subject: Library card\nPlease renew by 2031-02-14.";
      await letter.fill(library);
      await button("Explain the letter").click();
      await task.fill("Renew library card");
      await date.fill("2031-02-10");
      await reply.fill("I will renew my card.");
      await button("Add task with date").click();
      await expect(button("Undo task")).toBeVisible();
      await letter.fill("Subject: Gas bill\nPlease pay 340 euros by 2031-06-30.");
      await button("Explain the letter").click();
      await expect(button("Undo task")).toHaveCount(0);
      await expect(task).toHaveValue("Please pay 340 euros by 2031-06-30.");
      await expect(date).toHaveValue("2031-06-30");
      await expect(reply).toHaveValue(/2031-06-30/);
      await button("Add task with date").click();
      await expect(button("Undo task")).toBeVisible();
      const saved = await rows`select title, due_on::text as day from tasks
        where user_id=${user.id} and deleted_at is null
        and title in ('Renew library card', 'Please pay 340 euros by 2031-06-30.') order by title`;
      expect([...saved]).toEqual([
        { title: "Please pay 340 euros by 2031-06-30.", day: "2031-06-30" },
        { title: "Renew library card", day: "2031-02-10" },
      ]);
      await button("Undo task").click();
      await expect(task).toBeVisible();
      await page.reload();
      await button("Explain this letter").click();
      await letter.fill("");
      await page.getByText("Previous letters in this tab").click();
      await button(library.replace("\n", " ")).click();
      await button("Explain the letter").click();
      await expect(reply).toHaveValue("I will renew my card.");
      await button("Undo task").click();
      await expect(task).toHaveValue("Renew library card");
      await expect(date).toHaveValue("2031-02-10");
      await letter.fill("");
    },
  },
  {
    name: "Coach controls stay uncovered",
    async run({ page, flow }) {
      await flow("chat");
      const composer = page.locator("[data-component=Composer]");
      const input = composer.locator("textarea");
      await input.fill("Keep teh rest.");
      await input.press("Control+a");
      const bar = page.locator(".style-float");
      await expect(bar).toBeVisible();
      await expect(composer.getByRole("button", { name: "Help is available" })).toBeVisible();
      expect(
        await composer.evaluate((form) => {
          const a = document.querySelector(".style-float")!.getBoundingClientRect();
          const b = form.getBoundingClientRect();
          return a.bottom <= b.top || a.top >= b.bottom || a.right <= b.left || a.left >= b.right;
        }),
      ).toBe(true);
      await bar.getByText("Dismiss").click();
      await expect(input).toHaveValue("Keep teh rest.");
    },
  },
  {
    name: "Replace and undo a Pages selection",
    async run({ page, flow, button }) {
      await flow("notes/new");
      await page.locator("input[name=title]").fill("Writing check");
      await button("Start blank").click();
      await editPage(page);
      await button("Save page").click();
    },
  },
];

// Standalone component walk while the shared plug is held. Use Tempo's practice backend.
if (import.meta.main && process.argv[2] === "--measure-local") {
  const { measureLocal } = await import("../../apps/web/lib/server/ops/parts/style");
  console.log(await measureLocal(process.argv[3]));
} else if (import.meta.main) {
  mkdirSync(out, { recursive: true });
  const root = resolve("apps/web");
  const entry = import.meta.path;
  const bundle = await Bun.build({
    entrypoints: [entry],
    target: "browser",
    tsconfig: resolve(root, "tsconfig.json"),
    define: {
      "process.env.NEXT_PUBLIC_TEMPO_PART_STYLE": JSON.stringify("1"),
      "process.env.NODE_ENV": JSON.stringify("production"),
    },
    plugins: [
      {
        name: "style-fixture",
        setup(build) {
          build.onResolve({ filter: /^@\// }, (args) => ({
            path: Bun.resolveSync(args.path.replace("@/", "./"), root),
          }));
          build.onResolve({ filter: /^[a-z@]/ }, (args) => {
            if (args.importer.includes("node_modules") || args.path.startsWith("@/")) return;
            for (const folder of [
              resolve(root, "node_modules"),
              ...(process.env.NODE_PATH?.split(":") ?? []),
            ]) {
              if (!existsSync(folder)) continue;
              try {
                return {
                  path: Bun.resolveSync(args.path, resolve(folder, "..")),
                };
              } catch {}
            }
          });
          build.onLoad({ filter: /part-style\.ts$/ }, () => ({
            loader: "tsx",
            contents: `
        import {createRoot} from "react-dom/client";
        import {useState,useEffect} from "react";
        import {mountPage} from "@/components/flow/editor/page-editor";
        import Style from "@/components/parts/style/Style";
        import Selection from "@/components/parts/style/Selection";
        import {Context} from "@/components/flow/ui";
        import {practice} from "@/lib/insforge/flow/practice";
        import {operations} from "@/lib/insforge/flow/operations";
        import {calendar} from "@/lib/insforge/flow/dates";
        import {LocaleProvider} from "@/components/providers/LocaleProvider";
        const {account,client}=practice(),uid=account.user.id;
        function App(){
          useEffect(()=>{void mountPage("",document.getElementById("editor"),()=>{},()=>{},()=>{})},[]);
          const [notes,set]=useState([]);
          const [field,select]=useState(null);
          const [draft,edit]=useState("Keep teh rest.");
          const value={client,uid,account,rows:{notes},cal:calendar("Asia/Jerusalem"),
            ...operations(client,uid,()=>{}),run:async(write,after)=>{
              await write();after?.();set(await client.list(uid,"notes"));
            }};
          return <LocaleProvider><Context.Provider value={value}><Style/>
            <div data-style-host="" onFocusCapture={e=>{if(e.target.closest(".ProseMirror"))select(e.target)}}>
              <div id="editor" />
              <textarea aria-label="Example message" value={draft} onChange={e=>edit(e.target.value)}
                onSelect={e=>{if(e.target.selectionStart!==e.target.selectionEnd)select(e.target)}}/>
              {field && <Selection initial={field}/>}
            </div></Context.Provider></LocaleProvider>
        }
        createRoot(document.querySelector("main")).render(<App/>);
      `,
          }));
        },
      },
    ],
  });
  if (!bundle.success) throw new AggregateError(bundle.logs, "Could not bundle writing tools");
  const js = await bundle.outputs.find((f) => f.path.endsWith(".js"))!.text();
  const css = readFileSync("apps/web/components/parts/style/style.css", "utf8");
  const colors =
    readFileSync("apps/web/app/globals.css", "utf8").match(/--tp-[\w-]+:\s*#[\da-f]+;/gi) ?? [];
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  try {
    for (const width of [390, 768, 1280, 1440]) {
      const page = await browser.newPage({
        viewport: { width, height: 920 },
        reducedMotion: "reduce",
      });
      page.setDefaultTimeout(6000);
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.route("**/*", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: `<!doctype html><style>
        :root{${[...colors].reverse().join("")}--tp-font-serif:Georgia,serif}*{box-sizing:border-box;font:inherit}
        body{font:18px/1.5 system-ui;margin:1rem}main{max-width:52rem;margin:auto}
        ${css}</style><main></main>`,
        }),
      );
      await page.goto("https://style.invalid/");
      await page.addScriptTag({ type: "module", content: js });
      await editPage(page);
      const message = page.getByRole("textbox", { name: "Example message" });
      await message.focus();
      await message.press("Home");
      for (let i = 0; i < 5; i++) await message.press("ArrowRight");
      for (let i = 0; i < 3; i++) await message.press("Shift+ArrowRight");
      expect(
        await message.evaluate((node) => {
          const field = node as HTMLTextAreaElement;
          return field.value.slice(field.selectionStart, field.selectionEnd);
        }),
      ).toBe("teh");
      const tools = page.locator("[data-style-host]");
      await tools.getByRole("button", { name: "Say it better" }).click();
      const sheet = page.getByRole("dialog");
      await sheet.getByRole("button", { name: "Only spelling" }).click();
      await sheet.getByRole("button", { name: "Use it" }).click();
      await expect(message).toHaveValue("Keep the rest.");
      await tools.getByRole("button", { name: "Undo wording" }).click();
      await expect(message).toHaveValue("Keep teh rest.");
      await tools.evaluate((node) => {
        (node as HTMLElement).hidden = true;
      });
      await exercise(page, width, true);
      expect(errors).toEqual([]);
      console.log(width, "passed");
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
