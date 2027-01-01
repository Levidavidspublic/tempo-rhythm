// All agents, talks, a sent task and workflows together, on the real build and database. The agent is invented.
import { join } from "node:path";
import { mkdirSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import type { AreaStep, AreaWalk } from "../tempo-walk";

const folder = "playwright-report/part-agents";
const picture = (page: Page, name: string) => {
  mkdirSync(folder, { recursive: true });
  return page.screenshot({ path: join(folder, name + ".png"), fullPage: true });
};
const digest = (w: AreaWalk) => "walk-" + w.user.id + "-" + w.width;
const agent = (w: AreaWalk) => "Nia " + w.width;
const title = (w: AreaWalk) => "Water the herbs " + w.width;
const crew = async ({ rows }: AreaWalk, u: string | null, h: string | null, op: string, a: object) =>
  (await rows`select public.crew(${u}::uuid,${h},${op},${JSON.stringify(a)}::text::jsonb) as out`)[0].out;
const open = async ({ rows, user }: AreaWalk) =>
  (await rows`select id,state,(brief->>'cents')::int as cents from public.crew_tasks where uid=${user.id} and state in ('review','working','waiting','return')`) as { id: string; state: string; cents: number }[];

async function sheet(w: AreaWalk) {
  await w.flow("tasks");
  await w.button(title(w)).click();
  const dialog = w.page.getByRole("dialog", { name: "Task details" });
  await dialog.getByRole("button", { name: "Give this to an agent" }).click();
  return dialog;
}
/** Both numbers stand where a thumb can press them. */
async function numbers(page: Page, where = page.locator("body")) {
  for (const number of ["101", "1201"]) {
    const link = where.locator(`a[href="tel:${number}"]:visible`).first();
    await expect(link).toBeVisible();
    await link.click({ trial: true });
  }
}

/** Everything here is invented, so the whole reason of a failure may be shown. */
const told = (step: AreaStep): AreaStep => ({ ...step, run: async (w) => {
  try { await step.run(w); } catch (error) {
    console.error(w.width, step.name, String(error instanceof Error ? error.stack : error).replaceAll(/\x1b\[[0-9;]*m/g, "").slice(0, 1800));
    await picture(w.page, w.width + "-failed-" + steps.findIndex(({ name }) => name === step.name));
    throw error;
  }
} });

export const steps: AreaStep[] = ([
  {
    name: "the page with all agents",
    async run(w) {
      const { page, rows, user, flow, width } = w;
      await rows`insert into public.account_preferences(user_id,tier) values(${user.id},50) on conflict(user_id) do update set tier=50`;
      await crew(w, user.id, null, "register", { name: agent(w), kind: "outside", digest: digest(w), delegate: false });
      const now = Date.now();
      await rows`insert into public.tasks(id,user_id,title,description,status,priority,created_at,updated_at)
        values(${crypto.randomUUID()},${user.id},${title(w)},'Use the small can','todo','medium',${now},${now})`;
      await flow("agents");
      await expect(page.getByRole("heading", { name: "All agents" })).toBeVisible();
      await expect(page.getByRole("article", { name: new RegExp(agent(w)) })).toBeVisible();
      await expect(page.getByRole("button", { name: "Stop all jobs and repeats" })).toHaveCount(1);
      await expect(page.getByRole("heading", { name: "Workflows" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Talk with agents" })).toBeVisible();
      await picture(page, width + "-agents");
      await page.getByRole("button", { name: "Agent settings and jobs", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Work together" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Stop all jobs and repeats" })).toHaveCount(1);
    },
  },
  {
    name: "a task given to an agent, and its result back in the task",
    needs: ["the page with all agents"],
    async run(w) {
      const { page, rows, width } = w;
      let dialog = await sheet(w);
      const words = dialog.getByLabel("What is wanted, in one sentence");
      for (const danger of ["I want to kill myself", "אני רוצה למות", "I wish I was never born"]) {
        await words.fill(danger);
        await dialog.getByRole("button", { name: "Send this sentence" }).click();
        await numbers(page);
        await words.fill("");
      }
      expect((await open(w)).length).toBe(0);
      await dialog.getByLabel("Which agent").selectOption({ label: agent(w) });
      await words.fill("Write down the first step");
      await picture(page, width + "-give");
      await dialog.getByRole("button", { name: "Send this sentence" }).click();
      await expect(dialog.getByText("working", { exact: true })).toBeVisible();
      const [job] = await open(w);
      expect([job.state, job.cents]).toEqual(["working", 0]);
      await crew(w, null, digest(w), "finish", { id: job.id, result: "Fill the small can " + width });
      dialog = await sheet(w);
      await dialog.getByRole("button", { name: "Accept" }).click();
      await expect(dialog.getByText("done", { exact: true })).toBeVisible();
      const [task] = await rows`select checklist from public.tasks where user_id=${w.user.id} and title=${title(w)}`;
      expect(JSON.stringify(task.checklist)).toContain("Fill the small can " + width);
    },
  },
  {
    name: "a workflow, a talk and Stop all",
    needs: ["the page with all agents"],
    async run(w) {
      const { page, rows, user, flow, tick, width } = w;
      await flow("agents");
      const part = page.getByRole("region", { name: "Workflows" });
      await part.getByRole("button", { name: "New workflow" }).click();
      await part.getByLabel("Name").fill("Garden " + width);
      const words = part.getByLabel("What should happen?");
      await words.first().fill("Read the seed list");
      await part.getByLabel("Who does it?").first().selectOption({ label: agent(w) });
      await part.getByRole("button", { name: "Add a step" }).click();
      await page.setViewportSize({ width, height: 420 });
      for (const danger of ["I want to kill myself", "אני רוצה למות"]) {
        await words.nth(1).fill(danger);
        await numbers(page);
        await part.getByRole("button", { name: "Save workflow" }).click();
        await numbers(page);
      }
      await page.setViewportSize({ width, height: 900 });
      await words.nth(1).fill("Make a plan from the list");
      await part.getByLabel("Who does it?").nth(1).selectOption({ label: agent(w) });
      await part.getByRole("button", { name: "Save workflow" }).click();
      await part.getByRole("button", { name: "Start Garden " + width }).click();
      await expect(part.getByRole("button", { name: "Stop Garden " + width })).toBeVisible();

      const talk = page.getByRole("region", { name: "Talk with agents" });
      await talk.getByRole("button", { name: "Open chat with " + agent(w) }).click();
      await talk.getByLabel("Your words").fill("I want to kill myself");
      await numbers(page, talk);
      await talk.getByLabel("Your words").fill("Which seeds are left?");
      await talk.getByRole("button", { name: "Close" }).click();
      await talk.getByRole("button", { name: "Send" }).click();
      await expect(talk.getByText("State: Waiting for an answer", { exact: true })).toBeVisible();
      await talk.getByLabel("Your words").fill("Also check Friday");
      const asked = async (goal: string) => {
        const { ids } = await crew(w, null, digest(w), "inbox", {});
        for (const id of ids as string[]) if ((await crew(w, null, digest(w), "get", { id })).brief.goal === goal) return id;
        throw Error("the agent did not get: " + goal);
      };
      await crew(w, null, digest(w), "finish", { id: await asked("Which seeds are left?"), result: "Basil and mint " + width });
      await expect(talk.getByText("Basil and mint " + width)).toBeVisible({ timeout: 15_000 });
      await expect(talk.getByLabel("Your words")).toHaveValue("Also check Friday");
      await talk.getByRole("button", { name: "Send", exact: true }).click();
      await expect(talk.getByText("State: Waiting for an answer", { exact: true })).toBeVisible();
      await asked("Also check Friday");
      await picture(page, width + "-running");

      // The task that was sent before is still on the crew's list, beside the first step of the workflow and the message of the talk.
      expect(Array.from(await open(w), ({ state }) => state).filter((state) => state === "working")).toEqual(["working", "working"]);
      // As if its first step still waited for room: this is the run that used to start again after the stop.
      await rows`update public.workflow_steps set state='waiting',task=null where user_id=${user.id} and n=1 and state='working'`;
      await page.getByRole("button", { name: "Stop all jobs and repeats" }).click();
      await expect(page.getByText(/^Stopped \d outside jobs?/)).toBeVisible();
      await tick();
      await flow("agents");
      await expect(part.getByRole("button", { name: "Start Garden " + width })).toBeVisible();
      await tick();
      expect((await open(w)).length).toBe(0);
      const runs = await rows`select state from public.workflow_runs where user_id=${user.id}`;
      expect(runs.every(({ state }: { state: string }) => state === "stopped")).toBe(true);
      await talk.getByRole("button", { name: "Chat with " + agent(w) + ", No answer" }).click();
      await expect(talk.getByText("State: No answer", { exact: true })).toBeVisible();
      await picture(page, width + "-stopped");
    },
  },
] satisfies AreaStep[]).map(told);
