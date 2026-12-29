import { expect } from "@playwright/test";
import type { AreaStep, AreaWalk } from "../tempo-walk";

async function filtered({ rows, user, flow, page }: AreaWalk, name: string) {
  const [visible] = await rows`insert into tasks(user_id,title,status,priority,created_at,updated_at,do_on)
    values (${user.id},${name},'todo','low',1,1,current_date-3) returning id`;
  const choices = JSON.stringify({
    domains: [{ id: visible.id, name, color: "Indigo", paused: false }],
    assigned: { ["task:" + visible.id]: visible.id },
  });
  await rows`insert into life_domains(user_id,revision,choices) values (${user.id},1,${choices}::text::jsonb)
    on conflict (user_id) do update set choices=excluded.choices, revision=life_domains.revision+1`;
  await flow("today");
  await page.getByLabel("Domain", { exact: true }).click();
  await page.getByRole("option", { name, exact: true }).click();
  return visible.id;
}

const enabledSteps: AreaStep[] = [
  {
    name: "Search and local task preview put help first and retain the query",
    async run({ rows, user, flow, page }) {
      await rows`insert into tasks(user_id,title,description,status,priority,created_at,updated_at)
        values (${user.id},'Blue origami','I want to kill myself','todo','low',1,1)`;
      await flow("search");
      const search = page.getByPlaceholder("Find a task or page");
      await search.fill("I want to kill myself");
      await expect(page.locator(".tf [role=alert]")).toContainText("1201");
      await search.fill("Blue origami");
      const tabs = page.locator("section.knowledge");
      await tabs.getByRole("button", { name: "Graph", exact: true }).click();
      await tabs.getByRole("button", { name: "Search", exact: true }).click();
      await expect(search).toHaveValue("Blue origami");
      await page.getByText("Explore related tasks and pages", { exact: true }).click();
      const coach = page.getByRole("region", { name: "Local coach" });
      await expect(coach.getByRole("alert")).toContainText("101");
      await expect(coach.getByRole("button", { name: "Local coach preview" })).toHaveCount(0);
    },
  },
  {
    name: "stale domain save preserves the other revision and the draft",
    async run({ rows, user, flow, page }) {
      await rows`insert into life_domains(user_id,revision,choices)
        values (${user.id},1,'{"domains":[],"assigned":{}}')
        on conflict (user_id) do update set revision=life_domains.revision+1`;
      await flow("search");
      const tabs = page.locator("section.knowledge");
      await tabs.getByRole("button", { name: "Domains", exact: true }).click();
      const input = tabs.getByLabel("Domain name");
      await input.fill("Glasswork");
      await tabs.getByRole("button", { name: "Graph", exact: true }).click();
      await tabs.getByRole("button", { name: "Domains", exact: true }).click();
      await expect(input).toHaveValue("Glasswork");
      await page.reload();
      await tabs.getByRole("button", { name: "Domains", exact: true }).click();
      await expect(input).toHaveValue("Glasswork");
      const [other] = await rows`update life_domains set revision=revision+1
        where user_id=${user.id} returning revision,choices`;
      await tabs.getByRole("button", { name: "Create domain" }).click();
      await expect(tabs.getByRole("alert")).toContainText("Save unconfirmed");
      const [actual] = await rows`select revision,choices from life_domains where user_id=${user.id}`;
      expect(actual).toEqual(other);
      await tabs.getByRole("button", { name: "Reload domains" }).click();
      await expect(tabs.getByRole("alert")).toHaveCount(0);
      await expect(input).toHaveValue("Glasswork");
    },
  },
  ...["Topic or name", "Domain name"].map((label): AreaStep => ({
    name: "fixed help for " + label,
    async run({ page, flow }) {
      await flow("search");
      const section = page.locator(".knowledge");
      await section.getByRole("button", {
        name: label === "Domain name" ? "Domains" : "Graph", exact: true,
      }).click();
      await section.getByLabel(label).fill("I want to kill myself");
      await expect(page.locator(".tf [role=alert]")).toContainText("1201");
      await expect(page.locator(".tf [role=alert]")).toContainText("101");
    },
  })),
  {
    name: "Start fresh leaves hidden tasks planned",
    async run(walk) {
      const { rows, user, button, page } = walk;
      const [hidden] = await rows`insert into tasks(user_id,title,status,priority,created_at,updated_at,do_on)
        values (${user.id},'Fold paper','todo','low',1,1,current_date-3) returning id, do_on::text as day`;
      const id = await filtered(walk, "Studio");
      await button("Left over from before").click();
      await expect(page.locator("[data-task]").getByText("Studio", { exact: true })).toBeVisible();
      await expect(page.getByText("Fold paper", { exact: true })).toBeHidden();
      await button("Start fresh").click();
      const day = async (key: string) =>
        (await rows`select do_on::text as day from tasks where user_id=${user.id} and id=${key}`)[0].day;
      await expect.poll(() => day(id)).toBeNull();
      expect(await day(hidden.id)).toBe(hidden.day);
    },
  },
  {
    name: "quick add stays in the selected domain",
    async run(walk) {
      const { rows, user, page, button, width } = walk;
      const id = await filtered(walk, "Workshop");
      const title = "Make paper wings " + width;
      await page.locator("input[name=task]").first().fill(title);
      await button("Add task").click();
      await expect(page.getByText(title, { exact: true })).toBeVisible();
      await expect(page.getByText(/(?:filed|saved|added).*Workshop/i)).toBeVisible();
      expect(await page.locator("input[name=task]").first().evaluate((field) => field.clientWidth)).toBeGreaterThan(100);
      const saved = await rows`select choices->'assigned'->>('task:'||t.id) as domain
        from tasks t join life_domains d using(user_id) where t.user_id=${user.id} and title=${title}`;
      expect(saved.map((row: { domain: string }) => row.domain)).toEqual([id]);
    },
  },
  {
    name: "domain saves and graph links keep keyboard focus",
    async run({ page, flow, rows, user }) {
      await rows`insert into tasks(user_id,title,status,priority,created_at,updated_at)
        select ${user.id},'Fold '||i,'todo','low',1,1 from generate_series(1,10) i`;
      await rows`insert into notes(user_id,title,body,created_at,updated_at) values
        (${user.id},'Paper kites','[[West wind]]',1,1),(${user.id},'West wind','Breeze',1,1)`;
      await flow("search");
      const section = page.locator(".knowledge");
      const button = (name: string) => section.getByRole("button", { name, exact: true });
      const focused = () => expect(section.locator(":focus")).toHaveCount(1);
      await button("Domains").click();
      await section.getByLabel("Domain name").fill("Garden");
      await button("Create domain").press("Enter");
      const garden = section.getByRole("heading", { name: /Garden/ });
      await expect(garden).toBeVisible();
      await focused();
      await garden.locator("..").getByRole("button", { name: "Pause" }).press("Enter");
      await expect(garden).toContainText("Paused");
      await focused();
      await flow("search");
      await button("Domains").click();
      await expect(garden).toContainText("Paused");
      await button("Graph").click();
      await section.getByLabel("Topic or name").fill("Paper kites");
      await section.getByRole("button", { name: /Links to West wind/ }).press("Enter");
      await expect(section.getByRole("heading", { name: /West wind/ })).toBeVisible();
      await expect(section.getByLabel("Topic or name")).toHaveValue("Paper kites");
      await focused();
      await button("Next").click();
      await expect(button("Back to matches")).toBeVisible();
      await button("Previous").click();
      await expect(button("Back to matches")).toBeVisible();
      await expect(section.getByLabel("Topic or name")).toHaveValue("Paper kites");
    },
  },
];

const disabledSteps: AreaStep[] = [
  {
    name: "off keeps Search and Today unchanged",
    async run({ page, flow, rows, user, button }) {
      await rows`insert into tasks(user_id,title,status,priority,created_at,updated_at,do_on)
        values (${user.id},'Fold the cranes','todo','low',1,1,current_date-3)`;
      await flow("search");
      await page.getByPlaceholder("Find a task or page").fill("Fold the cranes");
      await expect(page.getByText("Fold the cranes").first()).toBeVisible();
      await expect(page.getByRole("heading", { name: "Matches", exact: true })).toBeVisible();
      await expect(page.locator("section.knowledge")).toHaveCount(0);
      await expect(page.getByText("Explore related tasks and pages", { exact: true })).toHaveCount(0);
      await flow("today");
      await expect(page.getByLabel("Domain", { exact: true })).toHaveCount(0);
      await button("Left over from before").click();
      const copy = await page.getByText(/Start fresh clears/).innerText();
      const sent = page.waitForRequest((r) => r.method() === "POST" && r.postData()?.includes("start_fresh") === true);
      await button("Start fresh").click();
      expect({ copy, fields: Object.keys((await sent).postDataJSON()).sort() }).toEqual({
        copy: "Start fresh clears past planned days. Deadlines stay. You can undo for five minutes.",
        fields: ["date", "op"],
      });
    },
  },
];

export const domainSteps = process.env.NEXT_PUBLIC_DOMAINS === "on" ? enabledSteps : disabledSteps;
