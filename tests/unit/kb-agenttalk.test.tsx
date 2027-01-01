// The field of a talk in a real browser, while the answer to a message is still on its way.
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { resolve } from "node:path";
import type { Browser } from "@playwright/test";
import type { Chat, View } from "../../apps/web/lib/parts/agenttalk/model";
import { launchChrome } from "./launch-chrome";

setDefaultTimeout(40_000);
const web = resolve(import.meta.dir, "../../apps/web");
const nia = { id: "00000000-0000-4000-8000-0000000000a1", name: "Nia" };
const omar = { id: "00000000-0000-4000-8000-0000000000a2", name: "Omar" };
let browser: Browser;
let js: string;
beforeAll(async () => {
  const entry = resolve(web, "agenttalk-fixture.tsx");
  const config = {
    target: "browser", format: "iife", entrypoints: [entry],
    define: { "process.env": "{}", "process.env.NODE_ENV": '"production"' },
    files: { [entry]: `
      import { createRoot } from "react-dom/client";
      import AgentTalk from "./components/parts/agenttalk/AgentTalk";
      createRoot(document.querySelector("#root")).render(<AgentTalk on owner="walk" />);` },
  };
  const child = Bun.spawn([process.execPath, "-e", `
    const build = await Bun.build(await Bun.stdin.json());
    if (!build.success) throw new AggregateError(build.logs);
    await Bun.write(Bun.stdout, await build.outputs.find(({ path }) => path.endsWith(".js")).text());
  `], { stdin: Buffer.from(JSON.stringify(config)), stderr: "pipe", cwd: web });
  const [out, trouble] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
  if (await child.exited) throw Error(trouble);
  js = out;
  browser = await launchChrome({ headless: true, args: ["--no-sandbox", "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND"] });
});
afterAll(() => browser?.close());

const chat = ({ id, name }: typeof nia): Chat => ({ id: "chat-" + name, agentId: id, name, state: "waiting", round: 0, spent: 0, maxRounds: 8, maxCents: 100, lines: [] });
async function open(agents = [nia, omar]) {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const view: View = { revision: 1, agents, maxRounds: 8, maxCents: 100, rooms: [], chats: [chat(nia), chat(omar)] };
  const said: string[] = [];
  let release = () => {};
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname !== "/api/flow/agenttalk")
      return route.fulfill({ contentType: "text/html", body: '<!doctype html><meta charset="utf-8"><div id="root"></div>' });
    const input = route.request().postDataJSON();
    if (input.op === "say") {
      said.push(input.text);
      await new Promise<void>((done) => { release = done; });
      const talk = view.chats.find(({ id }) => id === input.id)!;
      talk.round++;
      talk.state = "answered";
      talk.lines.push({ id: "p" + talk.round, from: "person", name: "You", text: input.text, round: talk.round });
      view.revision++;
    }
    return route.fulfill({ json: view });
  });
  const start = async () => {
    await page.goto("https://talk.invalid/");
    await page.addScriptTag({ content: js });
  };
  await start();
  const turn = (name: string) => page.getByRole("button", { name: new RegExp("^Chat with " + name + ",") }).click();
  const field = page.getByLabel("Your words");
  const arrived = (text: string) => page.locator("li.line", { hasText: text }).waitFor();
  return { page, said, field, turn, start, arrived, release: () => release() };
}
const kept = (name: string) => `localStorage.getItem("tempo:agenttalk:walk:chat-${name}")`;

test("words typed while a message is on its way stay, in the field, on the device and after reopening", async () => {
  const { page, said, field, turn, start, arrived, release } = await open();
  await turn("Nia");
  await field.fill("Plan today");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await page.getByRole("button", { name: "Sending…" }).dispatchEvent("click");
  await field.fill("Also check Friday");
  release();
  await arrived("Plan today");
  expect(await field.inputValue()).toBe("Also check Friday");
  expect(await page.evaluate(kept("Nia"))).toBe("Also check Friday");
  // The second tap sent nothing twice.
  expect(said).toEqual(["Plan today"]);
  await start();
  await turn("Nia");
  expect(await field.inputValue()).toBe("Also check Friday");
  await page.close();
});

test("a sent message leaves the field, and words written behind it or in another talk stay", async () => {
  const { page, field, turn, arrived, release } = await open();
  await turn("Nia");
  await field.fill("Plan today");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await field.fill("Plan today\nAlso check Friday");
  await turn("Omar");
  await field.fill("Plan today");
  release();
  await page.getByRole("button", { name: "Chat with Nia, Answered" }).waitFor();
  expect(await field.inputValue()).toBe("Plan today");
  expect(await page.evaluate(kept("Omar"))).toBe("Plan today");
  await turn("Nia");
  expect(await field.inputValue()).toBe("Also check Friday");
  await field.fill("Just this");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await page.getByRole("button", { name: "Sending…" }).waitFor();
  release();
  await arrived("Just this");
  expect(await field.inputValue()).toBe("");
  expect(await page.evaluate(kept("Nia"))).toBeNull();
  await page.close();
});

test("an agent that is not connected is offered no message, and the words stay", async () => {
  const { page, field, turn } = await open([omar]);
  await turn("Nia");
  await field.fill("Plan today");
  await page.getByText("Nia is not connected and cannot answer here.").waitFor();
  expect(await page.getByRole("button", { name: "Send", exact: true }).count()).toBe(0);
  expect(await page.evaluate(kept("Nia"))).toBe("Plan today");
  await page.close();
});
