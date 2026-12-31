import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect as baseExpect, test, type Locator, type Page, type Request } from "@playwright/test";
import type { AreaWalk } from "../../scripts/tempo-walk";

const expect = baseExpect.configure({ timeout: 15_000 });
const button = (inView: Page | Locator, name: string) => inView.getByRole("button", { name, exact: true });
const card = (page: Page, title: string) =>
  page.locator(".proposal-card").filter({ has: page.getByRole("heading", { name: title, exact: true }) });

// The walk creates desktop Chromium contexts at both widths. Send two actual touch
// gestures at the same point even if the first one disables the button.
async function doubleTap(target: Locator) {
  await target.evaluate(el => el.scrollIntoView({ block: "center" }));
  const bounds = await target.boundingBox();
  if (!bounds) throw Error("Accept has no tap target");
  const point = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  const page = target.page();
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    for (let i = 0; i < 2; i++) {
      await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
      await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
  } finally {
    await session.detach();
  }
}

async function proposals({ page, beta, flow, rows, user }: AreaWalk) {
  const titles = ["Buy paper", "Wash pots", "Pack seeds", "Water plants", "Sort labels"];
  const [single, race, refused, ...drafts] = titles;
  await flow("brain-dump");
  await page.getByLabel("What’s on your mind?").fill(titles.join("\n"));
  await button(page, "Sort it for me").click();
  await expect(page.getByText("Sorted. Your cards are below.")).toBeVisible();
  const saved = async (title: string) =>
    [...await rows`select id from tasks where user_id=${user.id} and title=${title}`];
  const once = async (title: string) => {
    const found = await saved(title);
    expect(found).toHaveLength(1);
    expect([...await rows`select status,saved_id from flow_proposals where user_id=${user.id} and title=${title}`])
      .toEqual([{ status: "accepted", saved_id: found[0].id }]);
    return found[0].id;
  };

  const first = await page.context().newPage();
  await first.goto(beta + "/brain-dump");
  await button(card(first, single), "Accept").click();
  await expect(card(first, single)).toHaveAttribute("data-status", "accepted");
  const id = await once(single);
  await first.close();
  const tab = await page.context().newPage();
  await tab.goto(beta + "/tasks");
  await expect(button(tab, single)).toBeVisible();
  expect(await once(single)).toBe(id);
  await tab.goto(beta + "/brain-dump");

  // Hold both requests until the second tap has landed and both tabs have submitted.
  const accept = (p: Page) => button(card(p, race), "Accept");
  await expect(accept(tab)).toBeVisible();
  const path = "**/api/flow/capture";
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const requests = new Map<Page, Request>();
  await page.context().route(path, async route => {
    if (route.request().postDataJSON()?.op === "proposals.accept") {
      const source = route.request().frame().page();
      requests.set(source, route.request());
      await gate;
    }
    await route.continue();
  });
  try {
    await Promise.all([doubleTap(accept(page)), accept(tab).click()]);
    await expect.poll(() => requests.size).toBe(2);
  } finally {
    release();
    await page.context().unroute(path);
  }
  for (const p of [page, tab]) await expect(card(p, race)).toHaveAttribute("data-status", "accepted");
  const winner = await once(race);
  for (const request of requests.values()) {
    const response = await request.response();
    if (!response) throw Error("No approval response");
    expect(response.status()).toBe(200);
    expect((await response.json()).savedId).toBe(winner);
  }
  await tab.reload();
  await button(card(tab, refused), "Accept").waitFor();
  expect(await once(race)).toBe(winner);

  for (const name of drafts) {
    const item = card(page, name);
    await button(item, "Edit").click();
    await item.getByLabel("Title").fill(name + " before lunch");
    await item.getByLabel("Description").fill("First " + name + ", then check every tray.");
  }
  await page.reload();
  for (const name of drafts) {
    const item = card(page, name);
    await expect(item.getByLabel("Title")).toHaveValue(name + " before lunch");
    await expect(item.getByLabel("Description")).toHaveValue("First " + name + ", then check every tray.");
  }
  console.log(page.viewportSize()?.width, "single, concurrent and draft checks passed");

  await button(card(page, refused), "Reject").click();
  await expect(card(page, refused)).toHaveAttribute("data-status", "rejected");
  const reply = tab.waitForResponse(r => r.url().endsWith("/api/flow/capture") &&
    r.request().postDataJSON()?.op === "proposals.accept");
  await button(card(tab, refused), "Accept").click();
  expect((await reply).status()).toBe(409);
  expect(await saved(refused)).toHaveLength(0);
  expect([...await rows`select status,saved_id from flow_proposals where user_id=${user.id} and title=${refused}`])
    .toEqual([{ status: "rejected", saved_id: null }]);
  console.log(page.viewportSize()?.width, "stale approval blocked, no task saved");
  try {
    const said = card(tab, refused).locator("output");
    await expect(said).toBeVisible();
    expect(await said.innerText(), "Explain the rejection in the other tab").toMatch(/reject|declin|already said no|turned down/i);
    // The card is decided and the page says nothing else beside it.
    await expect(card(tab, refused)).toHaveAttribute("data-status", "rejected");
    for (const name of ["Accept", "Edit", "Reject"]) await expect(button(card(tab, refused), name)).toHaveCount(0);
    await expect(tab.locator("#flow-error")).toHaveCount(0);
  } finally {
    await tab.close();
  }
}

// There is a Stop per agent. Exercise both controls before advancing the scheduler.
async function stopAgents({ page, flow, tick, rows, user }: AreaWalk) {
  const goal = "Prepare the seed trays";
  await flow("jobs");
  await page.getByLabel("What should they work on?").fill(goal);
  await button(page, "Plan it for two").click();
  const job = page.locator(".job").filter({ has: page.getByRole("heading", { name: goal }) });
  await button(job, "Approve plan").click();
  const agents = ["Conductor", "Coach"];
  for (const agent of agents) await expect(button(job, "Stop " + agent)).toBeVisible();
  const runs = async () => [...await rows`select r.id,r.status,r.completed,r.version from harness_runs r
    left join harness_runs p on p.id=r.parent where r.user_id=${user.id} and coalesce(p.goal,r.goal)=${goal} order by r.id`];
  expect((await runs()).map(r => r.status)).toEqual(["running", "running", "running"]);
  for (const agent of agents) {
    await button(job, "Stop " + agent).click();
    await expect(button(job, "Resume " + agent)).toBeVisible();
  }
  const stopped = await runs();
  expect(stopped.map(r => r.status)).toEqual(["stopped", "stopped", "stopped"]);
  for (const minute of [10, 11, 12, 30]) expect((await tick(1800000000000 + minute * 60000)).status).toBe(200);
  await page.reload();
  for (const agent of agents) await expect(button(job, "Resume " + agent)).toBeVisible();
  expect(await runs()).toEqual(stopped);
  for (const { id } of stopped) {
    expect(await rows`select 1 from harness_steps where run_id=${id} and result is not null`).toHaveLength(0);
    expect(await rows`select 1 from flow_proposals where user_id=${user.id} and from_id=${id}`).toHaveLength(0);
  }
}

async function team(walk: AreaWalk) {
  const { page, flow, tick, rows, user } = walk;
  const { steps } = await import("../../scripts/walk/jobs");
  await steps.find(s => s.name === "a room for two agents")!.run(walk);
  const goal = "Plan the garden market";
  await flow("jobs");
  await page.getByLabel("What should they work on?").fill(goal);
  await button(page, "Plan it for two").click();
  const job = page.getByRole("region", { name: goal, exact: true }).first();
  await expect(button(job, "Approve plan")).toBeVisible();
  await page.reload();
  for (const [name, role] of [["Conductor", "Planner"], ["Coach", "Checker"]]) {
    await expect(job.getByRole("listitem", { name, exact: true })).toContainText(name + ", " + role);
  }
  await button(job, "Approve plan").click();
  await expect(button(job, "Stop Coach")).toBeVisible();
  const advance = async (...minutes: number[]) => {
    for (const n of minutes) expect((await tick(1800000000000 + n * 60000)).status).toBe(200);
  };
  await advance(1, 2, 3);
  await flow("jobs");
  await button(job, "Yes, do this step").click();
  await expect(button(job, "Stop Coach")).toBeVisible();
  await advance(4, 5, 6, 7);
  await flow("jobs");
  await button(job, "Edit").click();
  const body = job.locator("textarea[name=body]");
  const original = await body.inputValue();
  expect(original).toContain("1. Conductor (Planner)");
  expect(original).toContain("2. Coach (Checker)");
  expect(original).toContain("Look for useful details in your chats and sources; Put the steps in order");
  expect(original).toContain("Identify questions still to answer; Write a draft message for you to review");
  expect(original).toContain("Feel the top inch of soil.");
  const edited = "Open the east gate.\n\n" + original + "\n\nPack both blue crates.";
  const title = "Saturday garden checklist";
  await job.getByLabel("Title", { exact: true }).fill(title);
  await body.fill(edited);
  await button(job, "Save and accept").click();
  await expect.poll(async () => [...await rows`select status from flow_proposals where user_id=${user.id} and from_area='jobs'`])
    .toEqual([{ status: "accepted" }]);
  const notes = await rows`select id,body from notes where user_id=${user.id} and title=${title}`;
  expect(notes).toHaveLength(1);
  expect(notes[0].body).toBe(edited);
  await flow("notes/" + notes[0].id);
  await expect(page.locator(".editor-head input")).toHaveValue(title);
  const editor = page.locator(".milkdown .ProseMirror");
  // Markdown headings, the rule and list markers become elements in the editor.
  const words = edited.split("\n").filter(line => line !== "---")
    .map(line => line.replace(/^(## |- (?:[12]\. )?)/, "")).join("");
  await expect(editor).toHaveText(words);
}

// The walk owns the local server, fake model, disposable database and signed-in Chromium contexts.
// Add one step to this Bun process and select it with the runner's normal slice option.
async function runLocal() {
  const { steps } = await import("../../scripts/walk/jobs");
  const count = steps.push({
    name: "January approvals and jobs",
    async run(walk) {
      const failures: string[] = [];
      for (const check of [proposals, team, stopAgents]) {
        try {
          await check(walk);
          console.log(walk.width, check.name, "passed");
        } catch (error) {
          const line = /jan-jobs.spec.ts:(\d+)/.exec(String((error as Error).stack))?.[1];
          failures.push(check.name + " at line " + line);
          console.error(walk.width, failures.at(-1), (error as Error).message.split("\n")[0]);
        }
      }
      expect(failures).toEqual([]);
    },
  });
  process.env.TEMPO_WALK_AREAS = "jobs";
  process.env.TEMPO_WALK_SLICE = count + "/" + count;
  process.env.TEMPO_WALK_WIDTHS = "390,1280";
  await import("../../scripts/tempo-walk");
}

if (process.versions.bun) {
  void runLocal();
} else {
  test("local proposals and joined jobs survive competing decisions and reopening", async () => {
    test.setTimeout(600_000);
    const { stdout } = await promisify(execFile)("bun", ["tests/e2e/jan-jobs.spec.ts"]).catch(error => {
      throw Error([error.message, error.stdout].join("\n"));
    });
    for (const width of [390, 1280]) expect(stdout).toContain("PASS " + width + " jobs: January approvals and jobs");
  });
}
