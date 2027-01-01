// Mounts the agent talk part itself. Intercepted requests only. No live site.
import { expect } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { launchChrome } from "../../tests/unit/launch-chrome";
import { emptyBook, type Book, type View } from "../../apps/web/lib/parts/agenttalk/model";

process.env.NEXT_PUBLIC_TEMPO_PART_AGENTTALK = "1";

const pictures = resolve(process.env.AGENTTALK_PICTURES || "../reports/kit/agenttalk");
mkdirSync(pictures, { recursive: true });

const agents = [
  { id: "00000000-0000-4000-8000-0000000000a1", name: "Nia" },
  { id: "00000000-0000-4000-8000-0000000000a2", name: "Omar" },
];

function view(book: Book, revision: number): View {
  return { revision, agents, chats: book.chats, rooms: book.rooms, maxRounds: 8, maxCents: 100 };
}

async function walk() {
  let book = emptyBook();
  let revision = 1;
  const entry = resolve("apps/web/components/parts/agenttalk/AgentTalk.tsx");
  const source = readFileSync(entry, "utf8") + `
    import {createRoot} from "react-dom/client";
    createRoot(document.querySelector("#root")).render(<AgentTalk on={true} owner="walk" />);`;
  const built = await Bun.build({
    target: "browser",
    format: "iife",
    entrypoints: [entry],
    define: {
      "process.env.NODE_ENV": '"production"',
      "process.env.NEXT_PUBLIC_TEMPO_PART_AGENTTALK": '"1"',
    },
    plugins: [{
      name: "agenttalk",
      setup(build) {
        build.onLoad({ filter: /\.css$/ }, () => ({ contents: "", loader: "js" }));
        build.onLoad({ filter: /\/agenttalk\/AgentTalk\.tsx$/ }, () => ({ contents: source, loader: "tsx" }));
      },
    }],
  });
  if (!built.success) throw Error(built.logs.join("\n"));
  const js = await built.outputs.find((file) => file.path.endsWith(".js"))?.text();
  if (!js) throw Error("bundle");
  const css = readFileSync("apps/web/components/parts/agenttalk/agenttalk.css", "utf8");
  const browser = await launchChrome({ headless: true, args: ["--no-sandbox"] });
  try {
    for (const width of [320, 768, 1280]) {
      book = emptyBook();
      revision = 1;
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
      page.setDefaultTimeout(8000);
      await page.route("**/*", async (route) => {
        if (route.request().url() === "https://agenttalk.invalid/api/flow/agenttalk") {
          const input = route.request().postDataJSON() as Record<string, unknown>;
          if (input.op === "home") return route.fulfill({ json: view(book, revision) });
          if (input.op === "open") {
            const agent = agents.find((row) => row.id === input.agent)!;
            if (!book.chats.some((chat) => chat.agentId === agent.id)) {
              book.chats.push({
                id: "chat-" + agent.id, agentId: agent.id, name: agent.name, state: "waiting",
                round: 0, spent: 0, maxRounds: 8, maxCents: 100, lines: [],
              });
            }
            revision++;
            return route.fulfill({ json: view(book, revision) });
          }
          if (input.op === "say") {
            const chat = book.chats.find((row) => row.id === input.id);
            if (!chat) return route.fulfill({ status: 409, json: { error: "missing" } });
            chat.round++;
            chat.state = "answered";
            chat.lines.push({ id: "p" + chat.round, from: "person", name: "You", text: String(input.text), round: chat.round });
            chat.lines.push({ id: "a" + chat.round, from: chat.agentId, name: chat.name, text: chat.name + " answers.", round: chat.round });
            revision++;
            return route.fulfill({ json: view(book, revision) });
          }
          if (input.op === "stopAll") {
            for (const chat of book.chats) chat.state = "stopped";
            revision++;
            return route.fulfill({ json: view(book, revision) });
          }
          return route.fulfill({ json: view(book, revision) });
        }
        if (route.request().url() === "https://agenttalk.invalid/app.js") {
          return route.fulfill({ contentType: "application/javascript; charset=utf-8", body: js });
        }
        if (route.request().url() === "https://agenttalk.invalid/") {
          return route.fulfill({
            contentType: "text/html",
            body: `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root"></div><script src="/app.js"></script></body></html>`,
          });
        }
        return route.fulfill({ status: 404, body: "" });
      });
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(String(error)));
      page.on("console", (message) => {
        if (message.type() === "error") problems.push(message.text());
      });
      await page.goto("https://agenttalk.invalid/");
      if (problems.length) throw Error(problems.join("\n"));
      await expect(page.getByRole("heading", { name: "Talk with agents" })).toBeVisible();
      await expect(page.getByText("At most 8 rounds and 100 cents")).toBeVisible();
      await page.getByRole("button", { name: "Open chat with Nia" }).click();
      await expect(page.getByRole("heading", { name: "Chat with Nia" })).toBeVisible();
      await page.getByLabel("Your words").fill("Hello from the walk");
      await page.getByRole("button", { name: "Send" }).click();
      await expect(page.getByText("Nia answers.", { exact: true })).toBeVisible();
      await expect(page.getByText("State: Answered", { exact: true })).toBeVisible();
      await page.screenshot({ path: pictures + "/talk-" + width + ".png", fullPage: true });
      await page.close();
    }
    console.log("Walk mounted agent talk at 320, 768 and 1280.");
  } finally {
    await browser.close();
  }
}

await walk();
