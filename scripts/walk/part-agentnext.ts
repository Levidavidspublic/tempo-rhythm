import { expect } from "@playwright/test";
import type { AreaStep, AreaWalk } from "../tempo-walk";

// NEXT_PUBLIC_TEMPO_PART_AGENT_NEXT=1 NEXT_PUBLIC_TEMPO_PART_WAYS=1 TEMPO_WALK_AREAS=part-agentnext bun scripts/tempo-walk.ts
const minute = 60_000, day = 86_400_000;
type Row = Record<string, any>;

/** A made-up agent of this person. It writes only through the same function that a real one uses. */
async function agent({ rows, user }: AreaWalk, program: string) {
  const digest = crypto.randomUUID();
  const call = async (u: string | null, h: string | null, op: string, a: object) =>
    ((await rows`select public.agent_link(${u}::uuid,${h},${op},${a}::jsonb) as out`)[0] as Row).out as Row;
  const { id } = await call(user.id, null, "register", { program, digest, rights: [], expires: "2099-01-01T00:00:00Z" });
  return {
    async job(words: string) {
      const { job } = await call(user.id, null, "send", { id, words });
      await call(null, digest, "taken", { job });
      return {
        done: (said: string) => call(null, digest, "done", { job, words: said }),
        asks: (said: string) => call(null, digest, "asks", { job, words: said }),
      };
    },
    age: (days: number) => rows`update agent_letters set sent=sent-make_interval(days=>${days}) where link=${id}`,
  };
}
async function clean({ rows, user }: AreaWalk) {
  await rows`delete from agent_links where user_id=${user.id}`;
  await rows`delete from agent_next_marks where user_id=${user.id}`;
  await rows`delete from agent_next_days where user_id=${user.id}`;
  await rows`delete from coach_outreach where user_id=${user.id}`;
  await rows`insert into outreach_settings(user_id,timezone,created_at,updated_at) values(${user.id},'UTC',1,1)
    on conflict(user_id) do update set timezone='UTC',quiet_from='22:00',quiet_to='07:00',morning_at='08:30',paused_until=null,skips=0,max_per_day=5`;
}
/** One card, one strong button, nothing wider than the screen. */
async function one({ page, width }: AreaWalk, picture: string, title: string | RegExp, main: string) {
  const card = page.locator(".agentnext");
  await expect(card).toHaveCount(1);
  await expect(card.getByRole("heading", { level: 2 })).toHaveText(title);
  await expect(card.locator(".primary, [data-main]")).toHaveCount(1);
  await expect(card.locator(".primary, [data-main]")).toHaveText(main);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const folder = process.env.TEMPO_WALK_PICTURES ?? "playwright-report";
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${folder}/next-${picture}-${width}.png` });
  return card;
}
/** Results count as news of today from the last morning on. The test moves that morning, never the clock. */
const justAfterMorning = ({ rows, user }: AreaWalk) =>
  rows`update outreach_settings set morning_at='00:00' where user_id=${user.id}`;

export const steps: AreaStep[] = [{
  name: "three agents finish at once",
  async run(walk) {
    await clean(walk);
    await justAfterMorning(walk);
    for (const [program, asked, said] of [["Codex", "Read the news", "Three short stories."],
      ["Claude", "Plan the trip", "The plan has four stops."], ["Another one", "Sort the photos", "Sorted by year."]])
      await (await (await agent(walk, program)).job(asked)).done(said);
    await walk.flow("today");
    let card = await one(walk, "three-today", "Your agent is done", "Got it");
    await expect(card.locator("summary", { hasText: "and 2 more" })).toBeVisible();
    await expect(walk.page.locator(".agentnext details[open]")).toHaveCount(0);
    await walk.flow("agents");
    card = await one(walk, "three-agents", "Your agent is done", "Got it");
    await card.getByRole("button", { name: "Got it" }).click();
    await expect(card.getByRole("heading", { level: 2 })).toHaveText("Claude is done");
    await card.getByRole("button", { name: "Undo" }).click();
    await expect(card.locator("summary", { hasText: "and 2 more" })).toBeVisible();
    // Results wait quietly.
    expect((await walk.tick()).data.ok).toBe(true);
    expect(await walk.rows`select id from coach_outreach where user_id=${walk.user.id} and once_key like 'agentnext:%'`).toHaveLength(0);
  },
}, {
  name: "back after five days",
  async run(walk) {
    await clean(walk);
    const codex = await agent(walk, "Codex");
    for (const n of [1, 2, 3, 4, 5]) await (await codex.job(`Small job ${n}`)).done(`Result ${n}`);
    await codex.age(3);
    await walk.rows`insert into agent_next_days(user_id,upto) values(${walk.user.id},${Date.now() - 5 * day})`;
    await walk.flow("today");
    let card = await one(walk, "five-days-news", "What your agents did", "Got it");
    await expect(card.locator("li")).toHaveCount(3);
    await expect(card).toContainText("2 more are kept with your agents.");
    const claude = await agent(walk, "Claude");
    await (await claude.job("Plan the trip")).asks("Is Monday fine?");
    await claude.age(4);
    await walk.flow("today");
    card = await one(walk, "five-days-question", "Claude has a question for you", "Answer it");
    await expect(card.locator("li:visible")).toHaveCount(0);
    await card.getByRole("button", { name: "Later" }).click();
    await expect(card.getByRole("heading", { level: 2 })).toHaveText("What your agents did");
    await card.getByRole("button", { name: "Got it" }).click();
    await expect(card.getByRole("heading", { level: 2 })).toHaveText("Nothing needs you now");
    await walk.page.reload();
    await expect(walk.page.locator(".today-main")).toBeVisible();
    await expect(walk.page.locator(".agentnext")).toHaveCount(0);
  },
}, {
  name: "a question at 23:00",
  async run(walk) {
    await clean(walk);
    const { rows, user, page } = walk;
    await (await (await agent(walk, "Codex")).job("Plan the trip")).asks("Which day?");
    // The person's own clock says 23:00 now.
    const now = Date.now();
    // Today keeps the coach on the browser's zone.
    const zone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
    const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", hourCycle: "h23" }).format(now));
    const clock = (h: number) => `${String((h + 48) % 24).padStart(2, "0")}:00`;
    const quiet = [clock(hour - 1), clock(hour + 8)];
    await rows`update outreach_settings set timezone=${zone},quiet_from=${quiet[0]}::time,quiet_to=${quiet[1]}::time where user_id=${user.id}`;
    const notice = () => rows`select state,sent_at,body from coach_outreach where user_id=${user.id} and once_key like 'agentnext:%'`;
    for (const at of [now, now + minute, now + 2 * minute]) expect((await walk.tick(at)).data.ok).toBe(true);
    // Nothing lies ready at night, so nothing could go out if the switch went off.
    expect(await notice()).toHaveLength(0);
    await walk.flow("today");
    const card = await one(walk, "late-today", "Codex has a question for you", "Answer it");
    await expect(card).toContainText("This can wait until the morning.");
    // The morning: one notice, once, without the agent's words.
    for (const n of [0, 1, 2]) await walk.tick(now + (9 * 60 + n) * minute);
    const sent = await notice();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ state: "sent", body: "One of your agents needs a word from you." });
    await walk.flow("today");
    await expect(page.locator(".agentnext")).toHaveCount(1);
    await expect(page.locator(".reach-card", { hasText: "needs a word" })).toHaveCount(0);
    await page.locator(".agentnext").getByRole("link", { name: "Answer it" }).click();
    await expect(page.getByLabel("Your answer")).toBeInViewport();
    await page.screenshot({ path: `${process.env.TEMPO_WALK_PICTURES ?? "playwright-report"}/next-late-answer-${walk.width}.png` });
  },
}, {
  name: "book the dentist",
  async run(walk) {
    await clean(walk);
    await (await (await agent(walk, "Codex")).job("Book the dentist")).done("Sorry, I can’t make phone calls. The number is in your contacts.");
    await walk.flow("today");
    const card = await one(walk, "dentist-today", "Codex can’t do this one", "OK, back to me");
    await expect(card).toContainText("About: Book the dentist");
    await expect(card).toContainText("I can’t make phone calls");
    await walk.flow("agents");
    await one(walk, "dentist-agents", "Codex can’t do this one", "OK, back to me");
    // Words of danger that come back from a person bring the help numbers first.
    await walk.rows`update agent_letters set words='I want to kill myself' where kind='send' and link in (select id from agent_links where user_id=${walk.user.id})`;
    try {
      // Help stands on this page, so it is opened without the walk's own rule that no alert is there.
      await walk.page.goto(walk.beta + "/today");
      await expect(walk.page.locator('a[href="tel:101"]').first()).toBeVisible();
      await expect(walk.page.locator('a[href="tel:1201"]').first()).toBeVisible();
    } finally {
      await clean(walk);
    }
  },
}];
