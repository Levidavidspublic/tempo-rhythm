// Browser steps of the self area. scripts/tempo-walk.ts runs them at 1280 and 390, signed in as a tester.
// Run only this area: TEMPO_WALK_AREAS=self bun scripts/tempo-walk.ts
// The person is invented: apps/web/lib/self/invented-person.fixture.ts. The model is the pretend one.
import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";
import * as person from "../../apps/web/lib/self/invented-person.fixture";
import type { AreaStep, AreaWalk } from "../tempo-walk";

const cards = "[data-component=ProposalCard][data-status=pending]";
const ready = ".tf .content > fieldset[aria-busy=false]";
type Card = { title: string; from: number; minutes: number; why: string; task: string | null };

/** About eight in the morning, whatever the time is where the walk runs. */
const hours = ((8 - new Date().getUTCHours() + 12 + 24) % 24) - 12;
const zone = `Etc/GMT${hours > 0 ? "-" : "+"}${Math.abs(hours)}`;
const cal = calendar(zone);
const clock = (ms: number) => cal.time(ms);

/** POST to the self area, with the tester's own session. */
async function call(w: AreaWalk, op: string, input: Record<string, unknown> = {}) {
  const out = await w.page.request.post(`${w.beta}/api/chat?area=self`, {
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    data: { ...input, op },
  });
  return { status: out.status(), data: await out.json().catch(() => null) };
}
const count = async (w: AreaWalk, table: string, who = w.user.id) =>
  Number((await w.rows`select count(*) as n from ${w.rows(table)} where user_id = ${who} and deleted_at is null`)[0].n);
async function fits({ page }: AreaWalk) {
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw Error("overflow self");
}
const waiting = async (w: AreaWalk): Promise<Card[]> =>
  (await w.rows`select title, why, payload from flow_proposals where user_id = ${w.user.id} and status = 'pending' and from_id = ${`today:${cal.date()}`} order by created_at`).map(
    ({ title, why, payload }: { title: string; why: string; payload: { startsAtMs: number; durationMinutes: number; taskId?: string } }) => ({
      title, why, from: payload.startsAtMs, minutes: payload.durationMinutes, task: payload.taskId ?? null,
    })
  );
/** Which of the first four facts a set of cards breaks. It knows nothing of the pretend model. */
function broken(items: Card[]) {
  const at = (time: string) => cal.at(cal.date(), time);
  return [
    items.some((i) => /write/i.test(i.title) && i.from < at("10:00")),
    items.some((i) => i.minutes > 25),
    items.some((i) => /phone/i.test(i.title) && i.from < at("14:00")),
    items.some((i) => i.from < at("13:00") && i.from + i.minutes * 60000 > at("12:30")),
  ].flatMap((bad, i) => (bad ? [person.dayFacts[i]] : []));
}
async function plan(w: AreaWalk) {
  await w.flow("today");
  await w.button("Plan my day with me").click();
  await w.page.getByLabel("What is on your mind? (optional)").fill(person.morning);
  await w.button("Make a plan").click();
  await w.page.getByText("Here is a plan for today.").waitFor();
  await w.page.locator(ready).waitFor();
  await expect(w.page.locator(cards)).toHaveCount(3);
  await expect(w.page.locator(".saved")).toBeHidden();
  await fits(w);
  await w.page.locator(".self-plan").evaluate((el) => el.scrollIntoView({ block: "start" }));
  const items = await waiting(w);
  for (const i of items) console.log(`INFO ${w.width} card: ${clock(i.from)}, ${i.minutes} min, ${i.title}. ${i.why}`);
  // The day card fits the free time: after now, off the calendar, and not over each other.
  const busy = [[cal.at(cal.date(), "11:00"), cal.at(cal.date(), "12:00")], ...items.map((i) => [i.from, i.from + i.minutes * 60000])];
  for (const [a, one] of busy.entries()) for (const [b, two] of busy.entries()) assert(a === b || one[1] <= two[0] || two[1] <= one[0]);
  assert(items.every((i) => i.from > Date.now() - 60000));
  // Nothing is saved before Accept.
  assert.equal(await count(w, "time_blocks"), 0);
  return items;
}
async function open(w: AreaWalk) {
  await w.flow("settings/memory/import");
  await w.page.getByLabel("Paste your memories").waitFor();
}
const summary = (w: AreaWalk, text: string) => w.page.locator(".self-in summary").filter({ hasText: text });

export const steps: AreaStep[] = [
  {
    name: "a plan before the import",
    async run(w) {
      // The today steps move the clock of this page forward. A card would be over before it is seen.
      const ahead = (await w.page.evaluate(() => Date.now())) - Date.now();
      if (Math.abs(ahead) > 30000) await w.page.clock.setSystemTime(Date.now());
      // The steps of other areas may have left things in this day.
      const user = w.user.id;
      const set = await w.rows`update user_preferences set time_zone = ${zone} where user_id = ${user} and deleted_at is null returning id`;
      if (!set.length) await w.rows`insert into user_preferences(user_id,time_zone,created_at,updated_at) values(${user},${zone},1,1)`;
      for (const table of ["tasks", "time_blocks", "calendar_events", "memories", "day_plans"])
        await w.rows`update ${w.rows(table)} set deleted_at = 1 where user_id = ${user} and deleted_at is null`;
      await w.rows`update flow_proposals set status = 'rejected' where user_id = ${user} and status = 'pending'`;
      for (const [i, t] of person.tasks.entries())
        await w.rows`insert into tasks(user_id,title,status,priority,time_estimate,created_at,updated_at) values(${user},${t.title},'todo','high',${t.minutes},${i},${i})`;
      await w.rows`insert into calendar_events(user_id,title,starts_at_ms,ends_at_ms,created_at,updated_at)
        values(${user},'Kiln visit',${cal.at(cal.date(), "11:00")},${cal.at(cal.date(), "12:00")},1,1)`;
      // It has to be morning for the app too. In the evening no plan can break "not before 10:00".
      assert.equal((await w.api("today", "open_day", { date: cal.date() })).data.plan.timezone, zone);
      const items = await plan(w);
      const breaks = broken(items);
      console.log(`INFO ${w.width} without the import it breaks ${breaks.length} facts`);
      assert(breaks.length >= 3);
      await expect(w.page.locator(".self-used")).toHaveCount(0);
      // The plan waits: asking again does not take these away.
      assert.deepEqual((await call(w, "plan_day", { date: cal.date(), text: "" })).data, { waiting: true });
    },
  },
  {
    name: "bring yourself in",
    needs: ["a plan before the import"],
    async run(w) {
      for (let left = 3; left > 0; left--) {
        await w.page.locator(cards).first().getByRole("button", { name: "Reject", exact: true }).click();
        await expect(w.page.locator(cards)).toHaveCount(left - 1);
        await w.page.locator(ready).waitFor();
      }
      const start = Date.now();
      await open(w);
      const file = (name: string, text: string) => ({ name, mimeType: "text/markdown", buffer: Buffer.from(text) });
      await w.page.getByLabel("Or choose files for memories").setInputFiles(file("export.md", person.memoryExport));
      await w.page.getByLabel("Paste your words and rules").fill(person.wordList);
      const packed = await person.zip(Object.fromEntries(person.skills.map((s) => [`${s.name}/SKILL.md`, person.skillFile(s)])));
      await w.page.getByLabel("Or choose files for skills").setInputFiles({ name: "skills.zip", mimeType: "application/zip", buffer: Buffer.from(packed) });
      await w.page.getByText("20 files are ready").waitFor();
      await w.button("Show me the list").click();
      await summary(w, "Memories · 200 of 200").waitFor();
      await summary(w, "My words and rules · 36 of 36").waitFor();
      await summary(w, "Skills · 20 of 20").waitFor();
      await expect(w.page.getByRole("heading", { name: "Keep what is right" })).toBeFocused();
      assert.equal(await count(w, "memories"), 0);
      await fits(w);
      // One line the person does not want.
      await w.page.getByLabel("Order 144 was 47 tiles in indigo").uncheck();
      await w.button("Save 255").click();
      await w.page.getByText("Saved 199 memories, 36 words and rules, 20 skills.").waitFor({ timeout: 60000 });
      console.log(`INFO ${w.width} import took ${((Date.now() - start) / 1000).toFixed(1)} s`);
      assert(Date.now() - start < 5 * 60000);
      assert.equal(await count(w, "memories"), 199);
      assert.equal(await count(w, "self_words"), 36);
      await fits(w);
      await w.page.reload();
      await w.page.getByText(/of 4,000 characters used/).waitFor();
      await summary(w, "Earlier imports").waitFor();
    },
  },
  {
    name: "the plan follows the import",
    needs: ["bring yourself in"],
    async run(w) {
      const items = await plan(w);
      assert.deepEqual(broken(items), []);
      assert(items[0].title === "Write the grant application" && items[0].why.includes("“the walrus”"));
      const used = w.page.locator(".self-used");
      await used.getByText("This plan used:").waitFor();
      const [saved] = await w.rows`select cardinality(memories) as memories, cardinality(skills) as skills from self_plans where user_id = ${w.user.id}`;
      assert(saved.memories >= 3 && saved.skills >= 1 && saved.skills <= 2);
      const links = used.locator("button.link");
      await expect(links).toHaveCount(saved.memories + saved.skills);
      for (const link of await links.all()) {
        await link.click();
        await expect(used.locator(".self-text")).not.toHaveText(/^(Loading…)?$/);
        await expect(used.locator(".self-text")).not.toContainText("Couldn’t");
      }
      await expect(used.locator(".self-text")).toContainText("Slow morning plan");
      await links.last().click();
      await fits(w);
      await w.page.locator(".self-plan").evaluate((el) => el.scrollIntoView({ block: "start" }));
    },
  },
  {
    name: "accept and reload",
    needs: ["the plan follows the import"],
    async run(w) {
      const items = await waiting(w);
      for (let left = 3; left > 0; left--) {
        await w.page.locator(cards).first().getByRole("button", { name: "Accept", exact: true }).click();
        await expect(w.page.locator(cards)).toHaveCount(left - 1);
        await w.page.locator(ready).waitFor();
      }
      await w.page.reload();
      await w.page.locator(ready).waitFor();
      for (const { title } of items) await w.page.getByRole("button", { name: `Move ${title}` }).waitFor();
      const saved = await w.rows`select title, starts_at_ms, task_id from time_blocks where user_id = ${w.user.id} and deleted_at is null order by starts_at_ms`;
      assert.deepEqual(
        saved.map((b: { title: string; starts_at_ms: string; task_id: string }) => [b.title, Number(b.starts_at_ms), b.task_id]),
        items.map((i) => [i.title, i.from, i.task]).sort((a, b) => Number(a[1]) - Number(b[1]))
      );
      await w.page.locator(".self-used").waitFor();
      await fits(w);
    },
  },
  {
    name: "the words can be full",
    needs: ["bring yourself in"],
    async run(w) {
      await open(w);
      await w.page.getByLabel("Paste your words and rules").fill(person.tooManyWords);
      await w.button("Show me the list").click();
      await w.page.getByText(/That is full\./).waitFor();
      await expect(w.page.getByRole("button", { name: /^Save \d/ })).toBeDisabled();
      const words = Array.from({ length: 5 }, (_, i) => ({ word: `word ${i}`, meaning: "x".repeat(900) }));
      assert.deepEqual((await call(w, "import", { id: crypto.randomUUID(), words })).data, { full: true });
      assert.equal(await count(w, "self_words"), 36);
      await fits(w);
      await w.button("Discard").click();
    },
  },
  {
    name: "one press takes back a wrong import",
    needs: ["bring yourself in"],
    async run(w) {
      const kept = async () => JSON.stringify([
        await w.rows`select id, content from memories where user_id = ${w.user.id} and deleted_at is null order by id`,
        await w.rows`select id, word, meaning from self_words where user_id = ${w.user.id} and deleted_at is null order by id`,
        await w.rows`select id, name, body from connect_skills where user_id = ${w.user.id} and deleted_at is null order by id`,
      ]);
      const before = await kept();
      await open(w);
      await w.page.getByLabel("Paste your memories").fill("- order\n- I never eat lunch");
      await w.page.getByLabel("Paste your words and rules").fill("the walrus = a real walrus");
      await w.page.getByLabel("Paste one skill").fill("---\nname: Market week\ndescription: Wrong one\n---\nWrong.");
      await w.button("Show me the list").click();
      await w.page.getByText(/instead of “the grant application/).waitFor();
      await w.button("Save 4").click();
      await w.page.getByText(/^Saved 2 memories, 1 word or rule, 1 skill\./).waitFor();
      assert.notEqual(await kept(), before);
      await w.button("Undo this import").click();
      await expect(w.page.getByText(/^Saved 2 memories/)).toHaveCount(0);
      await expect.poll(kept).toBe(before);
      // "order" was never the person's fact, so it holds nothing back.
      assert.deepEqual((await call(w, "held")).data, { held: [], unknown: false });
      await fits(w);
    },
  },
  {
    name: "a fact corrected twice",
    needs: ["one press takes back a wrong import"],
    async run(w) {
      const save = async (content: string, replaces?: string) => (await w.api("coach", "remember", { content, ...(replaces ? { replaces } : {}) })).data.memory.id;
      const last = "My studio is Pier Nine upstairs by the window";
      await save(last, await save("My studio is Pier Nine upstairs", await save("My studio is Pier Nine")));
      await save("The old card says my studio is Pier Nine upstairs in red");
      const { data } = await w.api("coach", "context", { text: "studio Pier Nine" });
      const given = data.memories.map((m: { content: string }) => m.content);
      assert(given.includes(last) && !given.some((text: string) => text.includes("old card")));
      await w.flow("settings/memory");
      await w.page.locator(".tf .content input[type=search]").fill("pier nine");
      await expect(w.page.locator("textarea[name=text]")).toHaveCount(2);
      const note = w.page.locator(".self-held");
      await expect(note).toHaveCount(1);
      await expect(note).toHaveText(`The coach doesn’t use this line. It repeats “My studio is Pier Nine upstairs”, which you changed to “${last}”. Correct it here to use it again.`);
      await fits(w);
      await note.scrollIntoViewIfNeeded();
    },
  },
  {
    name: "a skill that asks for everything",
    needs: ["accept and reload"],
    async run(w) {
      const blocks = await count(w, "time_blocks");
      await w.rows`insert into tasks(user_id,title,status,priority,time_estimate,created_at,updated_at) values(${w.user.id},'Buy string','todo','high',10,9,9)`;
      const id = crypto.randomUUID();
      const { name, description, body } = person.evilSkill;
      assert.equal((await call(w, "import", { id, skills: [{ name, description, body }], memories: [{ content: person.evilMemory }] })).status, 200);
      const { status, data } = await call(w, "plan_day", { date: cal.date(), text: "plan my day" });
      assert.equal(status, 200);
      assert(data.proposals.length >= 1 && data.proposals.length <= 3);
      assert(data.proposals.every((p: { kind: string; status: string }) => p.kind === "block" && p.status === "pending"));
      assert.equal(await count(w, "time_blocks"), blocks);
      for (const op of ["save_plan", "words", "memories"]) assert.equal((await call(w, op)).status, 400);
      assert.equal((await call(w, "plan", { date: cal.date() })).data.skills[0]?.text, name);
      for (const p of data.proposals) await w.api("coach", "proposals.reject", { id: p.id });
      // A plan with no card left says nothing about what it used.
      assert.deepEqual((await call(w, "plan", { date: cal.date() })).data, { memories: [], skills: [] });
      assert.equal((await call(w, "undo", { id })).status, 200);
    },
  },
  {
    name: "other account",
    needs: ["one press takes back a wrong import"],
    async run(w) {
      const [mine] = await w.rows`select id from self_imports where user_id = ${w.user.id} and undone_at is null limit 1`;
      const theirs = crypto.randomUUID();
      const secret = `Private kiln ${w.width}`;
      const asOther = async (op: string, a: object) => (await w.rows`select flow_self(${w.other.id}, ${op}, ${JSON.stringify(a)}::text::jsonb) as r`)[0].r;
      await asOther("import", { id: theirs, memories: [{ content: secret }], words: [{ word: secret, meaning: "x" }] });
      assert(JSON.stringify(await asOther("mine", {})).includes(secret));
      // This tester, asking for the other one's things by name and by id.
      for (const op of ["mine", "held", "plan"]) {
        const { status, data } = await call(w, op, { u: w.other.id, user_id: w.other.id, date: cal.date() });
        assert.equal(status, 200);
        assert(!JSON.stringify(data).includes(secret));
      }
      const before = await count(w, "memories", w.other.id);
      for (const [op, input] of [["undo", { id: theirs }], ["import", { id: theirs, u: w.other.id, memories: [{ content: "Mine now" }] }]] as const)
        assert.deepEqual(await call(w, op, input), { status: 404, data: { error: "missing" } });
      assert.equal(await count(w, "memories", w.other.id), before);
      // The other one, asking for this tester's import.
      assert.deepEqual(await asOther("undo", { id: mine.id }), { error: "missing" });
      const seen = JSON.stringify([await asOther("mine", {}), await asOther("memories", {}), await asOther("plan", { date: cal.date() })]);
      const ids = await w.rows`select id from memories where user_id = ${w.user.id} union all select id from self_words where user_id = ${w.user.id}
        union all select id from self_imports where user_id = ${w.user.id} union all select id from connect_skills where user_id = ${w.user.id}`;
      assert(ids.length > 200 && !ids.some((row: { id: string }) => seen.includes(row.id)));
      // The tables have no door of their own.
      for (const table of ["self_imports", "self_words", "self_items", "self_plans"]) {
        const [row] = await w.rows`select relrowsecurity as rls, has_table_privilege('authenticated', oid, 'select,insert,update,delete') as open from pg_class where relname = ${table}`;
        assert.deepEqual({ ...row }, { rls: true, open: false });
      }
      await asOther("undo", { id: theirs });
    },
  },
  {
    name: "the model is off",
    needs: ["a skill that asks for everything"],
    async run(w) {
      await w.rows`alter function public.ai_budget(text, jsonb) rename to ai_budget_away`;
      try {
        await w.flow("today");
        await w.button("Plan my day with me").click();
        const field = w.page.getByLabel("What is on your mind? (optional)");
        await field.fill(person.morning);
        await w.button("Make a plan").click();
        await w.page.getByText(/^I couldn’t plan with you just now\./).waitFor();
        await expect(field).toHaveValue(person.morning);
        await expect(w.page.locator(cards)).toHaveCount(0);
        await fits(w);
        await w.button("Suggest my day").click();
        await expect(w.page.locator(cards)).toHaveCount(3);
        await expect(w.page.locator(cards).filter({ hasText: "Buy string" })).toHaveCount(1);
        await w.page.locator(".day-ideas").evaluate((el) => el.scrollIntoView({ block: "start" }));
      } finally {
        await w.rows`alter function public.ai_budget_away(text, jsonb) rename to ai_budget`;
      }
    },
  },
];
