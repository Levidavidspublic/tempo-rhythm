import { expect } from "@playwright/test";
import { presentZone } from "../../apps/web/lib/ai/now";
import type { AreaStep } from "../tempo-walk";

const goal = (width: number) => `Draft a garden checklist ${width}`;
const fixed = "I can use your Tempo chats and sources, draw on what I know, and write drafts for you to review. I can’t go online, use other apps, pay, send messages or open files you haven’t shared.";
const clock = 1800000000000;
export const steps: AreaStep[] = [
  {
    name: "review plan",
    async run({ page, flow, width, rows, user, tick }) {
      throw new Error("missing on purpose");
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
    async run({ page, beta, flow, tick, rows, user, width, api }) {
      const [run] = await rows`select id, version from harness_runs where user_id=${user.id} and goal=${goal(width)}`;
      await flow("today");
      const tab = await page.context().newPage();
      await tab.goto(beta + "/jobs");
      await tab.getByRole("region", { name: goal(width) }).getByRole("button", { name: "Approve plan" }).click();
      await tab.getByRole("button", { name: "Stop", exact: true }).waitFor();
      await tab.close();
      for (const answer of await Promise.all([tick(clock + 60000), tick(clock + 60000)]))
        expect(answer.status).toBe(200);
      await flow("jobs");
      await page.getByText("1 of 2 steps finished").first().waitFor();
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
        const [a] = await rows`select id from harness_runs where user_id=${other.id} and goal=${goal(1280)}`;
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
    async run({ page, width, tick }) {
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
];
