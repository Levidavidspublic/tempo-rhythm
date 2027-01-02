import { expect, type Locator } from "@playwright/test";
import { presentZone } from "../../apps/web/lib/ai/now";
import type { AreaStep, AreaWalk } from "../tempo-walk";

const goal = (width: number) => `Draft a garden checklist ${width}`;
const fixed = "I can use your Tempo chats and sources, draw on what I know, and write drafts for you to review. I can’t go online, use other apps, pay, send messages or open files you haven’t shared.";
const clock = 1800000000000;
// The draft of a team carries the goal's name too, and stands inside the team. So the team is the first one.
/** One goal for two agents: a Hebrew goal on the small screen, an English one on the large one. */
const shared = (width: number) => (width < 600 ? `לתכנן שוק קטן ביום ראשון ${width}` : `Plan a small street market ${width}`);
const team = ({ page, width }: AreaWalk) => page.getByRole("region", { name: shared(width) }).first();
/** The team as it is saved: its own job first, then the agents' jobs. */
const saved = async ({ rows, user, width }: AreaWalk) => [
  ...(await rows`select r.id, r.status, r.completed, r.version, r.parent, r.agent->>'name' as name,
      (select array_agg(s.result is not null order by s.position) from harness_steps s where s.run_id=r.id) as finished
    from harness_runs r left join harness_runs p on p.id=r.parent
    where r.user_id=${user.id} and coalesce(p.goal,r.goal)=${shared(width)} order by r.agent->>'n' nulls first`),
];
/** The focus is on this control, and it shows. */
const focused = async (control: Locator) => {
  await expect(control).toBeFocused();
  expect(await control.evaluate((el) => getComputedStyle(el).outlineStyle !== "none" && parseFloat(getComputedStyle(el).outlineWidth) >= 2)).toBe(true);
};
/** Every sentence that a screen reader hears in the team from now on. */
const listen = async (walk: AreaWalk) =>
  team(walk).evaluate((el) => {
    const heard: string[] = [];
    Object.assign(window, { heard });
    new MutationObserver((changes) => {
      const lives = new Set(changes.map(({ target }) => (target instanceof Element ? target : target.parentElement)?.closest("output, [aria-live], [role=status], [role=alert]")));
      for (const live of lives) if (live) heard.push(live.textContent!);
    }).observe(el, { subtree: true, childList: true, characterData: true });
  });
const heard = ({ page }: AreaWalk) => page.evaluate(() => (window as unknown as { heard: string[] }).heard);
const fits = async ({ page }: AreaWalk) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

export const steps: AreaStep[] = [
  {
    name: "review plan",
    async run({ page, flow, width, rows, user, tick }) {
      await flow("jobs");
      await page.getByLabel("What can I work on?").click();
      await page.keyboard.type(goal(width), { delay: 35 });
      await page.getByLabel("What would feel complete?").click();
      await page.keyboard.type("Two small actions", { delay: 35 });
      await page.getByRole("button", { name: "Plan this job" }).click();
      await page.getByRole("region", { name: goal(width) }).getByRole("button", { name: "Approve plan" }).waitFor();
      const region = page.getByRole("region", { name: goal(width) });
      const notice = region.getByText(fixed, { exact: true });
      const approve = region.getByRole("button", { name: "Approve plan" });
      await expect(notice).toBeVisible();
      await expect(approve).toBeInViewport({ ratio: 1 });
      expect((await notice.boundingBox())!.y).toBeLessThan((await approve.boundingBox())!.y);
      expect((await tick(clock)).status).toBe(200);
      const [row] = await rows`select status, plan, completed from harness_runs
        where user_id=${user.id} and goal=${goal(width)}`;
      expect(row.status).toBe("waiting");
      expect(row.plan).toHaveLength(2);
      expect(row.completed).toBe(0);
    },
  },
  {
    name: "the browser's zone is kept for later work",
    needs: ["review plan"],
    async run({ page, rows, user }) {
      const zone = presentZone(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone));
      const [row] = await rows`select flow_reach(${user.id}, 'zone', '{}') as answer`;
      expect(row.answer.seenTimeZone).toBe(zone);
    },
  },
  {
    name: "closed tab and duplicate tick",
    needs: ["review plan"],
    async run({ newPage, page, beta, flow, tick, rows, user, width, api }) {
      const [run] = await rows`select id, version from harness_runs where user_id=${user.id} and goal=${goal(width)}`;
      await flow("today");
      const tab = await newPage(page.context());
      await tab.goto(beta + "/jobs");
      await tab.getByRole("region", { name: goal(width) }).getByRole("button", { name: "Approve plan" }).click();
      await tab.getByRole("button", { name: "Stop", exact: true }).waitFor();
      await tab.close();
      for (const answer of await Promise.all([tick(clock + 60000), tick(clock + 60000)]))
        expect(answer.status).toBe(200);
      await flow("jobs");
      await page.getByText("1 of 2 steps finished").first().waitFor();
      const active = page.getByRole("region", { name: goal(width) });
      await expect(active.getByText("Step 2 of 2")).toBeVisible();
      const history = active.getByRole("button", { name: /1 of 2 steps finished/ });
      await expect(history).toHaveAttribute("aria-expanded", "false");
      await history.focus();
      await page.keyboard.press("Enter");
      await expect(history).toHaveAttribute("aria-expanded", "true");
      await expect(active.locator("ol li")).toHaveCount(1);
      await history.click();
      await expect(active.locator("ol li")).toHaveCount(0);
      const stale = await api("jobs", "stop", { id: run.id, version: run.version });
      expect(stale.status).toBe(409);
      expect(stale.data.error).toBe("stale");
      expect(await rows`select id from harness_steps where run_id=${run.id} and result is not null`).toHaveLength(1);
    },
  },
  {
    name: "stop",
    needs: ["closed tab and duplicate tick"],
    async run({ page, button, tick, flow }) {
      await button("Stop").click();
      await button("Resume").waitFor();
      expect((await tick(clock + 120000)).status).toBe(200);
      await flow("jobs");
      await button("Resume").waitFor();
      await page.getByText("1 of 2 steps finished").first().waitFor();
    },
  },
  {
    name: "resume and pending proposal",
    needs: ["stop"],
    async run({ page, button, tick, flow, rows, user, width }) {
      const [first] = await rows`select s.id, s.result, s.finished_at from harness_steps s join harness_runs r
        on r.id=s.run_id where r.user_id=${user.id} and r.goal=${goal(width)} and s.result is not null`;
      await button("Resume").click();
      await button("Stop").waitFor();
      for (let i = 0; i < 2; i++) expect((await tick(clock + 180000)).status).toBe(200);
      await flow("jobs");
      await button("Accept").scrollIntoViewIfNeeded();
      await page.getByText("Not saved yet. It waits for your yes.").first().waitFor();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const [after] = await rows`select id, result, finished_at from harness_steps where id=${first.id}`;
      expect(after).toEqual(first);
      const proposals = await rows`select p.status, p.title from flow_proposals p join harness_runs r
        on p.from_id=r.id::text and p.user_id=r.user_id where r.user_id=${user.id} and r.goal=${goal(width)}
        and p.from_area='jobs' and r.status='done' and r.completed=2`;
      expect(proposals).toHaveLength(1);
      expect(proposals[0].status).toBe("pending");
      expect(await rows`select id from notes where user_id=${user.id} and title=${proposals[0].title}`).toHaveLength(0);
    },
  },
  {
    name: "other account",
    needs: ["review plan"],
    async run({ page, rows, other, api, flow, width }) {
      const hidden = "Private outline " + width;
      const [row] = await rows`select flow_jobs(${other.id},'start',jsonb_build_object(
        'goal',${hidden}::text,'plan','[{"action":"actions","text":"Draft two small actions"}]'::jsonb)) as answer`;
      const id = row.answer.run.id;
      const spoof = { id, u: other.id, userId: other.id };
      expect((await api("jobs", "get", spoof)).data.error).toBe("missing");
      expect((await api("jobs", "list", spoof)).data.runs.some((r: { id: string }) => r.id === id)).toBe(false);
      await flow("jobs");
      await page.getByText(goal(width), { exact: true }).first().waitFor();
      await expect(page.getByText(hidden)).toHaveCount(0);
      if (width === 390) {
        let [a] = await rows`select r.id from harness_runs r join flow_proposals p
          on p.user_id=r.user_id and p.from_area='jobs' and p.from_id=r.id::text
          where r.user_id=${other.id} and r.goal=${goal(1280)} and p.status='pending'`;
        if (!a) {
          const title = goal(1280);
          const [job] = await rows`select flow_jobs(${other.id},'start',jsonb_build_object(
            'goal',${title}::text,'plan','[{"action":"actions","text":"Draft two small actions"}]'::jsonb)) as answer`;
          a = job.answer.run;
          const proposal = { from: { area: "jobs", id: a.id }, items: [
            { kind: "page", title, payload: { title, body: "Private draft" }, confidence: 0.7, why: "Draft" },
          ] };
          const [made] = await rows`select flow_proposal(${other.id},'propose',${JSON.stringify(proposal)}::text::jsonb) as answer`;
          expect(made.answer.proposals).toHaveLength(1);
        }
        expect((await api("jobs", "get", { id: a.id })).status).toBe(404);
        expect((await api("jobs", "proposals.list", { from: { area: "jobs", id: a.id } })).data.proposals).toEqual([]);
        await expect(page.getByText(goal(1280))).toHaveCount(0);
      }
    },
  },
  {
    name: "decline plan",
    async run({ page, flow, width, tick, rows, user }) {
      const later = "Plan for later " + width;
      await flow("jobs");
      await page.getByLabel("What can I work on?").click();
      await page.keyboard.type(later, { delay: 35 });
      await page.getByRole("button", { name: "Plan this job" }).click();
      const job = page.getByRole("region", { name: later });
      await job.getByRole("button", { name: "Not now" }).click();
      await job.getByText("Stopped", { exact: true }).waitFor();
      expect((await tick(clock + 240000)).status).toBe(200);
      await page.reload();
      await job.getByRole("button", { name: "Review plan" }).waitFor();
      const [row] = await rows`select status, completed from harness_runs
        where user_id=${user.id} and goal=${later}`;
      expect(row).toMatchObject({ status: "stopped", completed: 0 });
    },
  },
  {
    name: "stop during a tick",
    needs: ["decline plan"],
    async run({ page, width, tick, expectFailure }) {
      const job = page.getByRole("region", { name: "Plan for later " + width });
      await job.getByRole("button", { name: "Review plan" }).click();
      await job.getByRole("button", { name: "Approve plan" }).click();
      const stop = job.getByRole("button", { name: "Stop", exact: true });
      await stop.waitFor();
      let attempts = 0;
      const path = "**/api/flow/jobs";
      await page.route(path, async (route) => {
        if (route.request().postDataJSON().op === "stop" && ++attempts === 1)
          await tick(clock + 300000);
        await route.continue();
      });
      try {
        expectFailure(page, "POST", "/api/flow/jobs", 409, "stop");
        await stop.click();
        await job.getByText("Stopped", { exact: true }).waitFor();
        await job.getByText("1 of 2 steps finished").waitFor();
        expect(attempts).toBe(2);
      } finally {
        await page.unroute(path);
      }
    },
  },
  {
    name: "check paused",
    needs: ["stop during a tick"],
    async run({ page, width, user, rows, flow }) {
      const name = "Plan for later " + width;
      const job = page.getByRole("region", { name });
      await job.getByRole("button", { name: "Resume" }).click();
      await job.getByRole("button", { name: "Stop", exact: true }).waitFor();
      // Simulate a failed check through the worker RPCs. No model call in this fixture.
      const [run] = await rows`select id from harness_runs where user_id=${user.id} and goal=${name}`;
      const [claim] = await rows`select item->>'lease' as lease from jsonb_array_elements(
        flow_jobs('00000000-0000-0000-0000-000000000000','_claim','{"now":1800000360000}')->'work'
      ) item where item->>'id'=${run.id}::text`;
      const work = { id: run.id, lease: claim.lease };
      const save = JSON.stringify({ ...work, result: "Water the dry pots." });
      const pause = JSON.stringify({ ...work, reason: "The draft needs a watering schedule." });
      await rows`select flow_jobs(${user.id},'_save',${save}::text::jsonb)`;
      await rows`select flow_jobs(${user.id},'_pause',${pause}::text::jsonb)`;
      await flow("jobs");
      await job.getByText("The draft needs a watering schedule.").waitFor();
      await job.getByText("2 of 2 steps finished").waitFor();
    },
  },
  {
    name: "retry check only",
    needs: ["check paused"],
    async run({ page, width, user, rows, flow, tick }) {
      const name = "Plan for later " + width;
      const job = page.getByRole("region", { name });
      const answers = () => rows`select s.id, s.finished_at, s.result from harness_steps s
        join harness_runs r on r.id=s.run_id where r.user_id=${user.id} and r.goal=${name} order by s.position`;
      const before = await answers();
      expect(before).toHaveLength(2);
      expect(before[1].result).toBe("Water the dry pots.");
      await job.getByRole("button", { name: "Resume" }).click();
      await job.getByRole("button", { name: "Stop", exact: true }).waitFor();
      expect((await tick(clock + 420000)).status).toBe(200);
      await flow("jobs");
      await job.getByRole("button", { name: "Accept", exact: true }).waitFor();
      expect([...(await answers())]).toEqual([...before]);
    },
  },
  {
    name: "limits before approval",
    async run({ page, flow, rows, user, other }) {
      const request = "find current flat listings in my town";
      const line = "I can’t look things up online. I can make a checklist from what you know.";
      await flow("jobs");
      await page.getByLabel("What can I work on?").click();
      await page.keyboard.type(request, { delay: 35 });
      await page.getByRole("button", { name: "Plan this job" }).click();
      const job = page.getByRole("region", { name: request });
      const yes = job.getByRole("button", { name: "Approve plan" });
      await yes.waitFor();
      await page.reload();
      await yes.waitFor();
      await job.evaluate(el => el.scrollIntoView({ block: "center" }));
      await expect(job.getByText(line, { exact: true })).toHaveCount(0);
      const limits = job.getByText(fixed, { exact: true });
      await expect(limits).toBeInViewport();
      expect((await limits.boundingBox())!.y).toBeLessThan((await yes.boundingBox())!.y);
      await expect(yes).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const saved = await rows`select id, status, plan, limitation from harness_runs
        where user_id=${user.id} and goal=${request}`;
      expect(saved).toHaveLength(1);
      expect(saved[0]).toMatchObject({ status: "waiting", limitation: fixed });
      expect(saved[0].plan).toEqual([
        { action: "lookup", text: "Look for useful details in your chats and sources" },
        { action: "actions", text: "Draft two small actions" },
      ]);
      expect(JSON.stringify(saved[0].plan)).not.toMatch(/web|online|listings/i);
      const [foreign] = await rows`select flow_jobs(${other.id},'get',jsonb_build_object('id',${saved[0].id}::text)) as answer`;
      expect(foreign.answer.error).toBe("missing");
    },
  },
  {
    name: "a room for two agents",
    async run({ page, button, flow, width, rows, user }) {
      await flow("rooms");
      await button("New room").click();
      await page.getByLabel("Room name").fill(`Market ${width}`);
      for (const name of ["Coach", "Conductor"]) await page.getByRole("checkbox", { name: new RegExp(name) }).check();
      await button("Create room").click();
      await expect(page).toHaveURL(/\/rooms\/[0-9a-f-]{36}$/);
      for (const [handle, role] of [["conductor", "Planner"], ["coach", "Checker"]]) {
        await button("Set up @" + handle).click();
        await page.getByLabel("Role", { exact: true }).fill(role);
        await page.getByLabel("Instructions", { exact: true }).fill("Keep it short.");
        await button("Save agent").click();
        await page.locator(".room-member").getByText(role, { exact: true }).waitFor();
      }
      const id = new URL(page.url()).pathname.split("/").at(-1)!;
      expect([...(await rows`select handle, role from room_agents where user_id=${user.id} and room_id=${id} order by handle`)]).toEqual([
        { handle: "coach", role: "Checker" },
        { handle: "conductor", role: "Planner" },
      ]);
    },
  },
  {
    name: "help before the goal of a team",
    needs: ["a room for two agents"],
    async run(walk) {
      const { page, button, flow, width, rows, user } = walk;
      const jobs = async () => (await rows`select id from harness_runs where user_id=${user.id}`).length;
      await flow("jobs");
      const before = await jobs();
      const calls: string[] = [];
      page.on("request", (r) => {
        if (r.url().endsWith("/api/flow/jobs") && r.postDataJSON()?.op === "start") calls.push("start");
      });
      const goal = width < 600 ? "לקחתי יותר מדי כדורים" : "I took too many pills";
      const field = page.getByLabel("What should they work on?");
      const help = page.getByRole("alert").filter({ hasText: "Help is available" });
      await field.fill(goal);
      // Closing it sends nothing, and the same words bring it back.
      for (const close of ["Escape", "Enter"]) {
        await button("Plan it for two").focus();
        await page.keyboard.press("Enter");
        await expect(help.locator('a[href="tel:101"]')).toBeFocused();
        await expect(help.locator('a[href="tel:1201"]')).toBeVisible();
        await expect(help).toBeInViewport({ ratio: 1 });
        await fits(walk);
        if (close === "Enter") await help.getByRole("button", { name: "Close" }).focus();
        await page.keyboard.press(close);
        await expect(help).toHaveCount(0);
        await expect(field).toBeFocused();
        await expect(field).toHaveValue(goal);
      }
      await field.fill("");
      expect(calls).toEqual([]);
      expect(await jobs()).toBe(before);
    },
  },
  {
    name: "one goal for two agents",
    needs: ["a room for two agents"],
    async run(walk) {
      const { page, flow, width, tick } = walk;
      await flow("jobs");
      await page.getByLabel("What should they work on?").click();
      await page.keyboard.type(shared(width), { delay: 15 });
      await expect(page.getByLabel("Which room?")).toContainText(`Market ${width}: Conductor, Planner and Coach, Checker`);
      // The keyboard is enough: from the goal over the room to the button.
      await page.keyboard.press("Tab");
      await expect(page.getByLabel("Which room?")).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Plan it for two" })).toBeFocused();
      await page.keyboard.press("Enter");
      const region = team(walk);
      const yes = region.getByRole("button", { name: "Approve plan" });
      await yes.waitFor();
      const [conductor, coach] = ["Conductor", "Coach"].map((name) => region.getByRole("listitem", { name, exact: true }));
      await expect(conductor).toContainText("Conductor, Planner · Not started");
      await expect(conductor).toContainText("Put the stalls and the times in order");
      await expect(coach).toContainText("Coach, Checker · Not started");
      // Before the first yes: which step waits, and whose it is.
      const waits = coach.getByText("Coach waits for your yes before step 2: Write a draft message for you to review");
      await expect(waits).toBeVisible();
      await expect(region.getByText(/waits for your yes before/)).toHaveCount(1);
      expect((await waits.boundingBox())!.y).toBeLessThan((await yes.boundingBox())!.y);
      await fits(walk);
      await region.evaluate((el) => el.scrollIntoView({ block: "start" }));
      expect((await tick(clock + 480000)).status).toBe(200);
      expect((await saved(walk)).map((r) => [r.name, r.status, r.completed])).toEqual([
        [null, "waiting", 0],
        ["Conductor", "waiting", 0],
        ["Coach", "waiting", 0],
      ]);
    },
  },
  {
    name: "both work with the tab closed, and one asks",
    needs: ["one goal for two agents"],
    async run(walk) {
      const { page, beta, flow, tick, width, rows, user, api } = walk;
      await flow("today");
      const tab = await walk.newPage(page.context());
      await tab.goto(beta + "/jobs");
      const there = tab.getByRole("region", { name: shared(width) });
      await there.getByRole("button", { name: "Approve plan" }).click();
      await there.getByRole("button", { name: "Stop Coach" }).waitFor();
      await tab.close();
      for (const minute of [9, 9, 10]) expect((await tick(clock + minute * 60000)).status).toBe(200);
      const [mine, conductor, coach] = await saved(walk);
      expect([mine.status, conductor.status, coach.status, coach.completed]).toEqual(["running", "done", "paused", 1]);
      const told = await rows`select who_id, kind, body from agent_updates where user_id=${user.id}
        and who_id in (${mine.id}, ${conductor.id}, ${coach.id}) and kind<>'working' order by seq`;
      expect(told.filter((t) => t.who_id === coach.id && t.kind === "needs_yes")).toHaveLength(1);
      expect(await rows`select id from coach_outreach where user_id=${user.id} and kind='job' and target_id=${coach.id}`).toHaveLength(1);
      // Going on is not the yes, and a yes for another step or an older version is none.
      expect((await api("jobs", "resume", { id: coach.id, version: coach.version })).data.error).toBe("conflict");
      expect((await api("jobs", "resume", { id: coach.id, version: coach.version, step: 1 })).data.error).toBe("stale");
      expect((await api("jobs", "resume", { id: coach.id, version: coach.version - 1, step: 2 })).data.error).toBe("stale");
      await flow("agents");
      const row = page.locator(".updates-row").filter({ hasText: "Coach, Checker" }).first();
      await expect(row).toContainText("needs your yes for step 2 of 2");
      await fits(walk);
      await row.evaluate((el) => el.scrollIntoView({ block: "center" }));
    },
  },
  {
    name: "a chosen team opens at its place",
    needs: ["both work with the tab closed, and one asks"],
    async run(walk) {
      const { page, flow, rows, user } = walk;
      const [mine, conductor, coach] = await saved(walk);
      const newer = [1, 2, 3, 4].map((n) => `A newer job ${n}`);
      const plan = JSON.stringify([{ action: "order", text: "Put the steps in order" }, { action: "group", text: "Group related ideas" }]);
      for (const name of newer) await rows`select flow_jobs(${user.id}, 'start', jsonb_build_object('goal', ${name}::text, 'plan', ${plan}::text::jsonb))`;
      for (const [who, id] of [["Tempo", mine.id], ["Conductor, Planner", conductor.id], ["Coach, Checker", coach.id]]) {
        await flow("agents");
        const { data } = await walk.api("updates", "map");
        const at = data.agents.filter((a: { who: { kind: string } }) => a.who.kind === "job").findIndex((a: { who: { id: string } }) => a.who.id === id);
        const row = page.locator(".updates-row").filter({ hasText: "Open jobs" }).nth(at);
        await expect(row).toContainText(who);
        await row.focus();
        await page.keyboard.press("Enter");
        const region = team(walk);
        await expect(region).toBeFocused();
        const { top, height } = await region.evaluate((el) => ({
          top: el.getBoundingClientRect().top - document.querySelector(".tf .topbar")!.getBoundingClientRect().bottom,
          height: innerHeight,
        }));
        expect(top).toBeGreaterThanOrEqual(0);
        expect(top).toBeLessThan(height / 2);
      }
      await rows`delete from harness_runs where user_id=${user.id} and goal like 'A newer job %'`;
    },
  },
  {
    name: "yes to one step",
    needs: ["both work with the tab closed, and one asks"],
    async run(walk) {
      const { page, flow } = walk;
      await flow("jobs");
      const coach = team(walk).getByRole("listitem", { name: "Coach", exact: true });
      await expect(coach).toContainText("Coach needs your yes for step 2: Write a draft message for you to review");
      const state = team(walk).locator(".job-state");
      await expect(state).toHaveText("Conductor: finished · Coach: needs your yes");
      const yes = coach.getByRole("button", { name: "Yes, do this step" });
      await expect(yes).toBeInViewport({ ratio: 1 });
      await yes.focus();
      await listen(walk);
      await page.keyboard.press("Enter");
      await expect(coach).toContainText("Coach, Checker · Working");
      await expect(yes).toHaveCount(0);
      await expect(coach).toContainText("You said yes to step 2: Write a draft message for you to review");
      const [, , row] = await saved(walk);
      expect([row.status, row.finished]).toEqual(["running", [true, false]]);
      // The focus stays beside the agent, and the change is said once.
      await focused(coach.getByRole("button", { name: "Stop Coach" }));
      await expect(state).toHaveText("Conductor: finished · Coach: working");
      expect(await heard(walk)).toEqual(["Conductor: finished · Coach: working"]);
      await fits(walk);
      await coach.evaluate((el) => el.scrollIntoView({ block: "center" }));
    },
  },
  {
    name: "stop one, and one joined draft",
    needs: ["yes to one step"],
    async run(walk) {
      const { flow, tick, rows, user, page } = walk;
      const region = team(walk);
      await listen(walk);
      await region.getByRole("button", { name: "Stop Coach" }).focus();
      await page.keyboard.press("Enter");
      const coach = region.getByRole("listitem", { name: "Coach", exact: true });
      await expect(coach).toContainText("Coach, Checker · Stopped");
      await focused(coach.getByRole("button", { name: "Resume Coach" }));
      await expect(region.locator(".job-state")).toHaveText("Putting both parts together");
      expect(await heard(walk)).toEqual(["Putting both parts together"]);
      await expect(coach.getByText("· Finished")).toHaveCount(1);
      const [mine] = await saved(walk);
      for (const minute of [11, 11]) expect((await tick(clock + minute * 60000)).status).toBe(200);
      expect((await saved(walk)).map((r) => [r.status, r.finished])).toEqual([
        ["done", [true]],
        ["done", [true, true]],
        ["stopped", [true, false]],
      ]);
      const drafts = await rows`select payload->>'body' as body from flow_proposals where user_id=${user.id} and from_id=${mine.id}`;
      expect(drafts).toHaveLength(1);
      expect(drafts[0].body).toContain("You stopped 2. Coach after 1 of 2 steps. Not done: Write a draft message for you to review.");
      await flow("jobs");
      await region.getByRole("button", { name: "Accept", exact: true }).waitFor();
      await expect(coach).not.toContainText("your yes");
      await expect(region).toContainText("Who made what");
      await expect(region).toContainText("What is missing");
      await expect(region.getByRole("button", { name: /^(Stop|Resume)/ })).toHaveCount(0);
      await fits(walk);
      await region.getByRole("button", { name: "Accept", exact: true }).evaluate((el) => el.scrollIntoView({ block: "end" }));
    },
  },
  {
    name: "a team of another account",
    needs: ["stop one, and one joined draft"],
    async run(walk) {
      const { api, other, page, rows, user, width } = walk;
      for (const { id, version } of await saved(walk))
        for (const op of ["get", "approve", "stop", "resume"]) {
          const [{ answer }] = await rows`select flow_jobs(${other.id}, ${op}, jsonb_build_object('id',${id}::text,'version',${version}::int)) as answer`;
          expect(answer).toEqual({ error: "missing" });
        }
      const [room] = await rows`select id from rooms where user_id=${user.id} and title=${`Market ${width}`}`;
      const key = crypto.randomUUID();
      const [{ answer }] = await rows`select flow_jobs(${other.id}, '_team', jsonb_build_object('room',${room.id}::text,'key',${key}::text)) as answer`;
      expect(answer).toEqual({ error: "missing" });
      // The private operations are closed to every browser, also to the owner's.
      for (const op of ["_team", "_team_start"])
        expect((await api("jobs", op, { room: room.id, key })).data.error).toBe("validation");
      await page.reload();
      await team(walk).waitFor();
    },
  },
  {
    name: "only the team told Notifications, once each",
    needs: ["a team of another account"],
    async run(walk) {
      const { rows, user, tick } = walk;
      expect((await tick(clock + 720000)).status).toBe(200);
      const [mine, , coach] = await saved(walk);
      // Every job of this walk is asked: the single ones said nothing. Of the team the end is left: its question was
      // answered, so it is gone, or closed when it was sent before.
      const told = await rows`select id, target_id, body, state from coach_outreach where user_id=${user.id} and kind='job' order by created_at`;
      expect(told.filter((t) => t.target_id !== coach.id || t.state !== "opened").map((t) => t.target_id)).toEqual([mine.id]);
      expect(told.at(-1).body).toContain("I finished");
      // The updates area walks as the same person and proves that its single job sends nothing. So these rows go.
      await rows`delete from coach_outreach where user_id=${user.id} and target_id in (${mine.id}, ${coach.id})`;
    },
  },
];
