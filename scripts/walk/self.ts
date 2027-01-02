// Browser steps of the self area. scripts/tempo-walk.ts runs them at 1280 and 390, signed in as a tester.
// Run only this area: TEMPO_WALK_AREAS=self bun scripts/tempo-walk.ts
// The person is invented: apps/web/lib/self/invented-person.fixture.ts. The model is the pretend one.
import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";
import * as person from "../../apps/web/lib/self/invented-person.fixture";
import { type Db, seenIn, undoCases } from "../../apps/web/lib/self/undo-cases.fixture";
import type { AreaStep, AreaWalk } from "../tempo-walk";

const cards = "[data-component=ProposalCard][data-status=pending]";
const ready = ".tf .content > fieldset[aria-busy=false]";
type Card = { title: string; from: number; minutes: number; why: string; task: string | null };

/** About eight in the morning, whatever the time is where the walk runs. */
const hours = ((8 - new Date().getUTCHours() + 12 + 24) % 24) - 12;
const zone = `Etc/GMT${hours > 0 ? "-" : "+"}${Math.abs(hours)}`;
const cal = calendar(zone);
const clock = (ms: number) => cal.time(ms);

/**
 * POST with the tester's own session. Not with `page.request`: under Bun that client sometimes loses the answer to a request
 * that the server has finished, and then waits until it times out. Not from the page: there an expected refusal counts as an
 * error of the screen.
 */
async function post(w: AreaWalk, path: string, body: Record<string, unknown>): Promise<{ status: number; data: any }> {
  const cookie = (await w.page.context().cookies(w.beta)).map((c) => `${c.name}=${c.value}`).join("; ");
  const out = await fetch(w.beta + path, {
    method: "POST",
    headers: { "content-type": "application/json", "x-tempo-session": "1", cookie },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  return { status: out.status, data: await out.json().catch(() => null) };
}
const call = (w: AreaWalk, op: string, input: Record<string, unknown> = {}) => post(w, "/api/chat?area=self", { ...input, op });
/** An import with no screen: it asks first, and sends what it was told about each line, as the screen does. */
async function bring(w: AreaWalk, id: string, lists: Record<string, unknown[]>) {
  const { data } = await call(w, "check", lists);
  return call(w, "import", { id, ...lists, seen: seenIn(data) });
}
const area = (w: AreaWalk, name: string, op: string, input: Record<string, unknown> = {}) => post(w, `/api/flow/${name}`, { ...input, op });
/**
 * What can go wrong between the page and the server, inside the page itself. "hold": the answer waits for "release", and
 * with "hold first" only the first one does (`held` reads what it said).
 * "lose": the server gets the request, and the page does not get the answer. "drop second": the second request never leaves.
 * `also`: every request of that operation fails too. "release" puts everything right again.
 */
const hook = (w: AreaWalk, op: string, how = "", also = "") =>
  w.page.evaluate(
    ([op, how, also]) => {
      const it = window as any;
      it.freed?.();
      const current = { answer: undefined as unknown };
      it.held = current;
      it.realFetch ??= window.fetch;
      if (op === "release") {
        window.fetch = it.realFetch;
        return;
      }
      const free = new Promise<void>((done) => {
        it.freed = done;
      });
      let n = 0;
      window.fetch = (async (url: any, init?: RequestInit) => {
        const asked = typeof init?.body === "string" && init.body.startsWith("{") ? JSON.parse(init.body).op : "";
        if (also && asked === also) throw new TypeError("lost");
        if (asked !== op) return it.realFetch(url, init);
        n++;
        if (how === "drop second" && n === 2) throw new TypeError("lost");
        const answer = it.realFetch(url, init);
        if (how === "hold" || (how === "hold first" && n === 1)) {
          current.answer = await (await answer).clone().json();
          const stop = new Promise<never>((_, no) => init?.signal?.addEventListener("abort", () => no(init.signal?.reason)));
          await Promise.race([free, stop]);
        }
        if (how === "lose" && n === 1) {
          await (await answer).text();
          throw new TypeError("lost");
        }
        return answer;
      }) as typeof fetch;
    },
    [op, how, also] as const
  );
/** The answer that "hold" or "hold first" keeps back, once the server has given it. */
async function held(w: AreaWalk) {
  const answer = await w.page.waitForFunction(() => (window as any).held?.answer);
  return answer.jsonValue();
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

/** The three boxes of the import, and the kept drafts of this tab as if time went by. */
function boxesOf({ page }: AreaWalk) {
  const boxes = [page.getByLabel("Paste your memories"), page.getByLabel("Paste your words and rules"), page.getByLabel("Paste one skill")];
  const texts = ["- Archive pine", "pine = shelter", "# Pine\nPick a trail"];
  const stand = async (want: string[]) => {
    await page.reload();
    for (const [i, box] of boxes.entries()) await expect(box).toHaveValue(want[i], { timeout: 30000 });
  };
  /** The kept drafts as if so many minutes went by. `undated`: the words lose their own time. */
  const change = (minutes: number, undated = false) =>
    page.evaluate(
      ([ms, undated]) => {
        const all = JSON.parse(sessionStorage.getItem("tempo:flow:tab:v1") ?? "");
        all.savedAt -= ms;
        const data = JSON.parse(all.data);
        for (const [, one] of data.pages) {
          if (undated && one.fields) delete one.fields.changedAt;
          if (one.fields?.changedAt) one.fields.changedAt = String(Number(one.fields.changedAt) - ms);
        }
        all.data = JSON.stringify(data);
        sessionStorage.setItem("tempo:flow:tab:v1", JSON.stringify(all));
      },
      [minutes * 60_000, undated] as const
    );
  const fill = async () => {
    for (const [i, box] of boxes.entries()) await box.fill(texts[i]);
  };
  return { boxes, texts, stand, change, fill };
}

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
      assert.equal((await area(w, "today", "open_day", { date: cal.date() })).data.plan.timezone, zone);
      const items = await plan(w);
      const breaks = broken(items);
      console.log(`INFO ${w.width} without the import it breaks ${breaks.length} facts`);
      assert(breaks.length >= 3);
      // The plan waits: asking again does not take these away.
      assert.deepEqual((await call(w, "plan_day", { date: cal.date(), text: "" })).data, { waiting: true });
    },
  },
  {
    name: "a whole import and back, then a plan",
    needs: ["a plan before the import"],
    async run(w) {
      const clear = async () => {
        for (let left = 3; left > 0; left--) {
          await w.page.locator(cards).first().getByRole("button", { name: "Reject", exact: true }).click();
          await expect(w.page.locator(cards)).toHaveCount(left - 1);
          await w.page.locator(ready).waitFor();
        }
      };
      await clear();
      const start = Date.now();
      await open(w);
      await w.page.getByLabel("Paste your memories").fill(person.memoryExport);
      await w.page.getByLabel("Paste your words and rules").fill(person.wordList);
      const packed = await person.zip(Object.fromEntries(person.skills.map((s) => [`${s.name}/SKILL.md`, person.skillFile(s)])));
      await w.page.getByLabel("Or choose files for skills").setInputFiles({ name: "skills.zip", mimeType: "application/zip", buffer: Buffer.from(packed) });
      await w.page.getByText("20 files are ready").waitFor();
      await w.button("Show me the list").click();
      await summary(w, "Memories · 200 of 200").waitFor();
      const fold = summary(w, "Memories · 200 of 200");
      await expect(fold).toHaveAttribute("data-slot", "button");
      await fold.press("Space");
      await expect(fold.locator("..")).not.toHaveAttribute("open", "");
      await fold.press("Enter");
      await expect(fold.locator("..")).toHaveAttribute("open", "");
      await expect(fold).toBeFocused();
      await w.button("Save 256").click();
      await w.page.getByText("Saved 200 memories, 36 words and rules, 20 skills.").waitFor({ timeout: 60000 });
      assert.deepEqual([await count(w, "memories"), await count(w, "self_words"), await count(w, "connect_skills")], [200, 36, 20]);
      const saved = Date.now();
      await w.button("Undo this import").click();
      await expect(w.page.getByText("Saved 200 memories")).toHaveCount(0, { timeout: 60000 });
      await expect.poll(async () => [await count(w, "memories"), await count(w, "self_words"), await count(w, "connect_skills")]).toEqual([0, 0, 0]);
      const seconds = (from: number, to: number) => ((to - from) / 1000).toFixed(1);
      console.log(`INFO ${w.width} 200 memories, 36 words and rules, 20 skills: list and save ${seconds(start, saved)} s, undo ${seconds(saved, Date.now())} s`);
      // Someone new has no task yet: one card, from what they wrote. After the last card nothing says that there is a plan.
      await w.rows`update tasks set deleted_at = 2 where user_id = ${w.user.id} and deleted_at is null`;
      await w.flow("today");
      await w.button("Plan my day with me").click();
      await w.page.getByLabel("What is on your mind? (optional)").fill("Glaze the saffron bowls for an hour before lunch");
      await w.button("Make a plan").click();
      const note = w.page.getByText("Here is a plan for today.");
      await note.waitFor();
      await expect(w.page.locator(cards)).toHaveCount(1);
      assert.equal((await waiting(w))[0].title, "Glaze the saffron bowls for an hour before lunch");
      await w.page.locator(cards).getByRole("button", { name: "Reject", exact: true }).click();
      await expect(w.page.locator(cards)).toHaveCount(0);
      await expect(note).toHaveCount(0);
      await w.rows`update tasks set deleted_at = null where user_id = ${w.user.id} and deleted_at = 2`;
      assert.equal((await plan(w)).length, 3);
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
      const [saved] = await w.rows`select cardinality(memories) as memories, cardinality(skills) as skills from self_plans where user_id = ${w.user.id}`;
      assert(saved.memories >= 3 && saved.skills >= 1 && saved.skills <= 2);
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
      assert.deepEqual((await bring(w, crypto.randomUUID(), { words })).data, { full: true });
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
    name: "undo keeps what the person did since",
    needs: ["one press takes back a wrong import"],
    async run(w) {
      const { page } = w;
      const live = async () => (await w.rows`select content from memories where user_id = ${w.user.id} and deleted_at is null and content ~* '(dock|chalk)$' order by content collate "C"`).map((r: { content: string }) => r.content);
      const bring = async (text: string) => {
        await open(w);
        await page.getByLabel("Paste your memories").fill(text);
        await w.button("Show me the list").click();
      };
      const save = async (n: number) => {
        await w.button(`Save ${n}`).click();
        await page.getByText(`Saved ${n} memor`).waitFor();
        await page.locator(ready).waitFor();
      };
      const takeBack = async () => {
        // The newest import is the first in the list.
        await open(w);
        await summary(w, "Earlier imports").click();
        await expect(page.locator(".self-imports")).toContainText("An old chat that repeats one of these lines may still turn up in search.");
        const undo = page.locator(".self-imports li button");
        const n = await undo.count();
        await undo.first().click();
        await expect(undo).toHaveCount(n - 1);
        await page.locator(ready).waitFor();
      };
      await bring("- Early dock\n- Late dock");
      await save(2);
      await w.flow("settings/memory");
      await page.locator(".tf .content input[type=search]").fill("early dock");
      await page.locator("textarea[name=text]").fill("Late dock");
      await w.button("Save correction").click();
      await expect(page.locator("textarea[name=text]")).toHaveCount(0);
      assert.deepEqual(await live(), ["Late dock"]);
      await takeBack();
      assert.deepEqual(await live(), ["Late dock"]);
      // One line that two imports brought belongs to both.
      await bring("- Morning dock\n- Blue chalk");
      await save(2);
      await bring("- Morning dock\n- White chalk");
      await page.getByText("You already have this").waitFor();
      await expect(page.getByLabel("Morning dock")).toBeChecked();
      await fits(w);
      await save(2);
      await takeBack();
      assert.deepEqual(await live(), ["Blue chalk", "Late dock", "Morning dock"]);
      await takeBack();
      assert.deepEqual(await live(), ["Late dock"]);
      await fits(w);
      assert((await undoCases(w.rows as unknown as Db)) >= 39);
    },
  },
  {
    name: "an undo with no room changes nothing",
    needs: ["undo keeps what the person did since"],
    async run(w) {
      const { page, user } = w;
      const kept = async () => JSON.stringify(await w.rows`select id, word, meaning from self_words where user_id = ${user.id} and deleted_at is null order by id`);
      const start = await kept();
      const add = async (words: object[]) => {
        const id = crypto.randomUUID();
        assert.equal((await bring(w, id, { words })).data.id, id);
        return id;
      };
      const [{ used }] = await w.rows`select self_words_size(${user.id}) as used`;
      const ids = [await add([{ word: "dock", meaning: "x".repeat(993) }])];
      ids.unshift(await add([{ word: "dock", meaning: "y" }]));
      const rest = 4000 - used - 8;
      ids.unshift(await add(["a", "b", "c", "d"].slice(0, Math.ceil(rest / 1000)).map((c, i) => ({ word: null, meaning: c.repeat(Math.min(1000, rest - i * 1000)) }))));
      const full = await kept();
      await open(w);
      await page.getByText("4,000 of 4,000 characters used").waitFor();
      await summary(w, "Earlier imports").click();
      await page.locator(".self-imports li button").nth(1).click();
      await page.getByText("Undoing this would bring back 992 characters too many. Remove a word or a rule first.").waitFor();
      // That line and no other one.
      await expect(page.locator(".tf [role=alert]")).toHaveCount(1);
      assert.equal(await kept(), full);
      assert.equal((await w.rows`select undone_at from self_imports where id = ${ids[1]}`)[0].undone_at, null);
      await fits(w);
      // More than the limit can only be old data. The screen names what is left out.
      const [extra] = await w.rows`insert into self_words(user_id,meaning,created_at) values(${user.id},'Zebra rule at the end',${Date.now() + 1000}) returning id`;
      await page.reload();
      await page.getByText("Your words take 4,021 of 4,000 characters").waitFor();
      await expect(page.locator(".self-in [role=alert]")).toContainText("“Zebra rule at the end”");
      await fits(w);
      await w.rows`update self_words set deleted_at = 1 where id = ${extra.id}`;
      for (const id of ids) assert.equal((await call(w, "undo", { id })).data.id, id);
      assert.equal(await kept(), start);
    },
  },
  {
    name: "the Coach screen knows the words",
    needs: ["bring yourself in"],
    async run(w) {
      const { page, user } = w;
      const stuck = async () => {
        await w.flow("coach");
        // The first button opens the panel, and the panel has its own.
        await w.button("I’m stuck").click();
        await page.getByLabel("What is in the way? (optional)").fill("the harbour paper");
        await page.locator(".coach-stuck").getByRole("button", { name: "I’m stuck", exact: true }).click();
        return page.locator(".coach-step");
      };
      // The pretend model can only name the envelope when the prompt says what the word means.
      await expect(await stuck()).not.toContainText("envelope");
      const id = crypto.randomUUID();
      assert.equal((await bring(w, id, { words: [{ word: "the harbour paper", meaning: "the brown envelope" }, { word: null, meaning: "Please never hurry me" }] })).status, 200);
      const saved = await w.rows`select word, meaning from self_words where user_id = ${user.id} and deleted_at is null and meaning in ('the brown envelope', 'Please never hurry me') order by meaning collate "C"`;
      assert.deepEqual(saved.map((r: { word: string; meaning: string }) => [r.word, r.meaning]), [[null, "Please never hurry me"], ["the harbour paper", "the brown envelope"]]);
      const step = await stuck();
      await expect(step).toContainText("Open the envelope.");
      await expect(step).toContainText("About 2 minutes.");
      await fits(w);
      assert.equal((await call(w, "undo", { id })).status, 200);
    },
  },
  {
    name: "paste 5,000 lines",
    needs: ["bring yourself in"],
    async run(w) {
      const { page } = w;
      const before = await count(w, "memories");
      await open(w);
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: w.beta });
      const text = Array.from({ length: 5000 }, (_, i) => `${i + 1}. Clay note number ${i + 1} is on the long shelf`).join("\n");
      await page.evaluate((all) => navigator.clipboard.writeText(all), text);
      const box = page.getByLabel("Paste your memories");
      await box.focus();
      const start = Date.now();
      await page.keyboard.press("Control+V");
      await expect.poll(() => box.evaluate((el: HTMLTextAreaElement) => el.value.length)).toBe(text.length);
      const pasted = Date.now();
      await w.button("Show me the list").click();
      await page.getByText("Only the first 2,000 new lines are shown.").waitFor();
      await summary(w, "Memories · 2,000 of 2,000").waitFor();
      const shown = Date.now();
      await page.getByLabel("Clay note number 2 is on the long shelf", { exact: true }).uncheck();
      await w.button("Save 1,999").waitFor();
      const ticked = Date.now();
      await fits(w);
      console.log(`INFO ${w.width} 5,000 lines: paste ${pasted - start} ms, list ${shown - pasted} ms, one tick ${ticked - shown} ms`);
      assert(shown - start < 5000 && ticked - shown < 2000);
      await w.button("Discard").click();
      await expect(box).toHaveValue("");
      assert.equal(await count(w, "memories"), before);
    },
  },
  {
    name: "one fact of a small and a very long list",
    needs: ["bring yourself in"],
    async run(w) {
      const { page, user } = w;
      const start = await count(w, "memories");
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: w.beta });
      const has = async (content: string) => (await w.rows`select id from memories where user_id = ${user.id} and deleted_at is null and content = ${content}`).length;
      const show = async (text: string) => {
        await open(w);
        // A real paste. fill() takes longer than 15 s with this many lines.
        const box = page.getByLabel("Paste your memories");
        await page.evaluate((all) => navigator.clipboard.writeText(all), text);
        await box.focus();
        // From the paste to the list, as in the step above.
        const from = Date.now();
        await page.keyboard.press("Control+V");
        await expect.poll(() => box.evaluate((el: HTMLTextAreaElement) => el.value.length)).toBe(text.length);
        await w.button("Show me the list").click();
        await page.getByRole("heading", { name: "Keep what is right" }).waitFor();
        return from;
      };
      const save = async (n: string) => {
        await w.button(`Save ${n}`).click();
        await page.getByText(`Saved ${n} memories`).waitFor({ timeout: 60000 });
        await page.locator(ready).waitFor();
      };
      const takeBack = async (nth: number) => {
        await open(w);
        await summary(w, "Earlier imports").click();
        const undo = page.locator(".self-imports li button");
        const n = await undo.count();
        await undo.nth(nth).click();
        await expect(undo).toHaveCount(n - 1, { timeout: 60000 });
        await page.locator(ready).waitFor();
      };
      const clay = (n: number) => Array.from({ length: n }, (_, i) => `- Clay note number ${i + 1}`);
      await show("- Morning at dock\n- Blue chalk");
      await save("2");
      const long = ["- Morning at dock", "- White chalk", ...clay(1999)];
      await show(long.join("\n"));
      await expect(page.getByText("Only the first 2,000 new lines are shown")).toHaveCount(0);
      await expect(page.getByLabel("Morning at dock")).toBeChecked();
      await fits(w);
      await save("2,001");
      await takeBack(1);
      assert.deepEqual([(await count(w, "memories")) - start, await has("Morning at dock"), await has("Blue chalk")], [2001, 1, 0]);
      // Many lines that are here already, and 2,000 new ones: a count in place of the rows, and the screen stays quick.
      const more = [...long, ...Array.from({ length: 2000 }, (_, i) => `- Slip note number ${i + 1}`)];
      const opening = Date.now();
      const begin = await show(more.join("\n"));
      await page.getByText("You already have 2,001 of these lines.").waitFor();
      const listed = Date.now();
      await expect(page.getByLabel("Morning at dock")).toHaveCount(0);
      await page.getByLabel("Slip note number 2", { exact: true }).uncheck();
      await w.button("Save 4,000").waitFor();
      const ticked = Date.now();
      await w.button("Show them").click();
      await page.getByLabel("Morning at dock").uncheck();
      await w.button("Save 3,999").waitFor();
      const known = Date.now();
      await fits(w);
      console.log(`INFO ${w.width} 2,000 new and 2,001 known lines: open the screen ${begin - opening} ms, paste and list ${listed - begin} ms, one tick ${ticked - listed} ms, show and untick a known one ${known - ticked} ms`);
      assert(listed - begin < 5000 && ticked - listed < 2000);
      await w.button("Discard").click();
      await takeBack(0);
      assert.equal(await count(w, "memories"), start);
    },
  },
  {
    name: "an old correction stays off the list",
    needs: ["bring yourself in"],
    async run(w) {
      const { page, user } = w;
      const saveMem = async (content: string, replaces?: string) => (await area(w, "coach", "remember", { content, ...(replaces ? { replaces } : {}) })).data.memory.id;
      const live = async () => (await w.rows`select content from memories where user_id = ${user.id} and deleted_at is null`).map((r: { content: string }) => r.content);
      const context = async () => ((await area(w, "coach", "context", { text: "print labels morning" })).data.memories as { content: string }[]).map((m) => m.content);
      const show = async (text: string) => {
        await open(w);
        await page.getByLabel("Paste your memories").fill(text);
        await w.button("Show me the list").click();
        await page.getByRole("heading", { name: "Keep what is right" }).waitFor();
      };
      const id = await saveMem("I print 10² labels each morning");
      await saveMem("I print 102 labels each morning", id);
      assert((await context()).includes("I print 102 labels each morning"));
      assert(!(await context()).includes("I print 10² labels each morning"));
      await show("- I print 10² labels each morning\n- I use blue ink");
      await expect(page.getByText("you changed or forgot this before")).toBeVisible();
      await expect(page.getByLabel("I print 10² labels each morning")).not.toBeChecked();
      await expect(page.getByText("You already have this")).toHaveCount(0);
      await fits(w);
      await w.button("Discard").click();
      // What the pretend model says it got about labels, read back from the saved card.
      const checkPlan = async () => {
        const [task] = await w.rows`insert into tasks(user_id,title,status,priority,time_estimate,created_at,updated_at) values(${user.id},'Buy twine','todo','high',10,9,9) returning id`;
        try {
          const { status, data } = await call(w, "plan_day", { date: cal.date(), text: "Each morning I print labels. Say what you got about labels" });
          assert.equal(status, 200, "HTTP " + status + " planning labels");
          const cards = await waiting(w);
          const got = cards.map((card) => card.why).filter((why) => why?.startsWith("Got: "));
          const right = "Got: I print 102 labels each morning";
          const facts = got.map((why) => why === "Got:" ? "empty" : why?.includes("10²") ? "old" : why === right ? "correct" : "other");
          assert.deepEqual(got, [right], `missing labels echo: got [${facts}], cards=${cards.length}, waiting=${data?.waiting === true}`);
        } finally {
          // Also after a failure, so the next steps find the day as it was.
          await w.rows`update flow_proposals set status = 'rejected' where user_id = ${user.id} and status = 'pending'`;
          await w.rows`update tasks set deleted_at = 1 where id = ${task.id}`;
        }
      };
      await checkPlan();
      const clay = (n: number) => Array.from({ length: n }, (_, i) => `- Review clay number ${i + 1}`);
      await show(clay(200).join("\n"));
      await w.button("Save 200").click();
      await page.getByText("Saved 200 memories").waitFor({ timeout: 60000 });
      await page.locator(ready).waitFor();
      const old = page.getByLabel("I print 10² labels each morning");
      // 202 lines, of which 200 are here: the most that is still shown line by line. One more, and they are folded.
      for (const [known, folded] of [[200, false], [201, true]] as const) {
        if (folded) assert.equal((await bring(w, crypto.randomUUID(), { memories: [{ content: "Review clay number 201" }] })).status, 200);
        await show(["- I print 10² labels each morning", ...clay(known), "- I use blue ink"].join("\n"));
        await expect(page.getByText(`You already have ${known} of these lines.`)).toHaveCount(folded ? 1 : 0);
        await expect(page.getByLabel("Review clay number 200")).toHaveCount(folded ? 0 : 1);
        await expect(old).toBeVisible();
        await expect(old).not.toBeChecked();
        await expect(page.getByText("you changed or forgot this before")).toHaveCount(1);
        await expect(page.getByLabel("I use blue ink")).toBeChecked();
        await fits(w);
        await w.button(`Save ${known + 1}`).waitFor();
        if (!folded) await w.button("Discard").click();
      }
      await w.button("Save 202").click();
      await page.getByText("Saved 202 memories").waitFor({ timeout: 60000 });
      await page.locator(ready).waitFor();
      await checkPlan();
      const rows = await live();
      assert(rows.includes("I print 102 labels each morning"));
      assert(!rows.includes("I print 10² labels each morning"));
      assert(rows.includes("I use blue ink"));
      const given = await context();
      assert(given.includes("I print 102 labels each morning"));
      assert(!given.includes("I print 10² labels each morning"));
      await w.flow("settings/memory");
      await page.locator(".tf .content input[type=search]").fill("labels");
      await expect(page.locator("textarea[name=text]")).toHaveCount(1);
      await expect(page.locator("textarea[name=text]")).toHaveValue("I print 102 labels each morning");
      await fits(w);
    },
  },
  {
    name: "two spellings, two skills with one name",
    needs: ["an old correction stays off the list"],
    async run(w) {
      const { page, user } = w;
      const [whole, parts] = ["I write café on paper", "I write cafe\u0301 on paper"];
      const remember = async (content: string, replaces?: string) => (await area(w, "coach", "remember", { content, ...(replaces ? { replaces } : {}) })).data.memory.id;
      await remember(parts, await remember(whole));
      await open(w);
      await page.getByLabel("Paste your memories").fill(`- ${whole}\n- A clean sheet`);
      const file = (name: string, text: string) => ({ name, mimeType: "text/markdown", buffer: Buffer.from(text) });
      await page.getByLabel("Or choose files for skills").setInputFiles([file("one.md", "# Glaze\nBegin with a sketch"), file("two.md", "# GLAZE\nMake a list")]);
      await page.getByText("2 files are ready").waitFor();
      await w.button("Show me the list").click();
      await page.getByText("you changed or forgot this before").waitFor();
      await expect(page.getByLabel(whole)).not.toBeChecked();
      // The second skill is off and says why. A tick on it takes the tick from the first.
      const [first, second] = [page.getByLabel("Glaze: Begin with a sketch"), page.getByLabel("GLAZE: Make a list")];
      await expect(first).toBeChecked();
      await expect(second).not.toBeChecked();
      await page.getByText("the same name twice. Tick this one to keep it instead").waitFor();
      await fits(w);
      await second.check();
      await expect(first).not.toBeChecked();
      await w.button("Save 2").click();
      await page.getByText("Saved 1 memory, 1 skill.").waitFor();
      const facts = await w.rows`select content, deleted_at is null as live from memories where user_id = ${user.id} and (content like 'I write caf%' or content = 'A clean sheet') order by created_at`;
      assert.deepEqual(facts.map((r: { content: string; live: boolean }) => [r.content, r.live]), [[whole, false], [parts, true], ["A clean sheet", true]]);
      const skills = await w.rows`select name, body from connect_skills where user_id = ${user.id} and deleted_at is null and lower(name) = 'glaze'`;
      assert.deepEqual(skills.map((r: { name: string; body: string }) => [r.name, r.body]), [["GLAZE", "# GLAZE\nMake a list"]]);
      await w.flow("settings/memory");
      await remember("I like Écru");
      await page.reload();
      await page.locator(".tf .content input[type=search]").fill("écru");
      await expect(page.locator("textarea[name=text]")).toHaveValue("I like Écru");
    },
  },
  {
    name: "the list belongs to the words in the boxes",
    async run(w) {
      const { page, user } = w;
      const has = async () => (await w.rows`select content from memories where user_id = ${user.id} and deleted_at is null and content like 'Draft %' order by content`).map((r: { content: string }) => r.content);
      const box = page.getByLabel("Paste your memories");
      await open(w);
      await hook(w, "check", "hold");
      await box.fill("- Draft old\n- Draft spare");
      await w.button("Show me the list").dblclick();
      await page.getByText("Making the list…").waitFor();
      // Typing now changes nothing, or it changes the list too. Never a list of other words than those in the box.
      await box.focus();
      await page.keyboard.press("Control+Home");
      await page.keyboard.type("- Draft replacement");
      await page.keyboard.press("Enter");
      const inBox = (await box.inputValue()).split("\n").map((line) => line.slice(2));
      await hook(w, "release");
      await page.getByRole("heading", { name: "Keep what is right" }).waitFor();
      assert.deepEqual(await page.locator(".self-list li bdi").allTextContents(), inBox);
      await page.getByLabel("Draft spare").uncheck();
      await fits(w);
      await w.button(`Save ${inBox.length - 1}`).click();
      await page.getByText("Saved 1 memory.").waitFor();
      await page.locator(ready).waitFor();
      assert.deepEqual(await has(), ["Draft old"]);
      // A list that does not come can be left, and its late answer shows nothing.
      await hook(w, "check", "hold");
      await box.fill("- Draft later");
      await w.button("Show me the list").click();
      await w.button("Cancel").click();
      await expect(w.button("Show me the list")).toBeEnabled();
      await hook(w, "release");
      await page.waitForTimeout(500);
      await expect(page.getByRole("heading", { name: "Keep what is right" })).toHaveCount(0);
      await expect(box).toHaveValue("- Draft later");
      // What stands in the boxes stays there for the next step too, so this one empties them.
      if (w.width !== 1280) return box.fill("");
      // Half a minute without an answer: it stops by itself. Once is enough.
      await hook(w, "check", "hold");
      await w.button("Show me the list").click();
      await page.getByText("This took too long, so I stopped.").waitFor({ timeout: 40000 });
      await expect(box).toHaveValue("- Draft later");
      await hook(w, "release");
      await fits(w);
      await w.button("Show me the list").click();
      await page.getByLabel("Draft later").waitFor();
      await w.button("Discard").click();
    },
  },
  {
    name: "a list that is out of date writes over nothing",
    async run(w) {
      const { page, user } = w;
      const other = await w.newPage(page.context());
      const words = async () => (await w.rows`select meaning, deleted_at is null as live from self_words where user_id = ${user.id} and word = 'spot' order by created_at, id`).map((r: { meaning: string; live: boolean }) => [r.meaning, r.live]);
      const facts = async () => (await w.rows`select content, deleted_at is null as live from memories where user_id = ${user.id} and (content like 'I prefer sea%' or content = 'Fresh markers') order by content`).map((r: { content: string; live: boolean }) => [r.content, r.live]);
      try {
        /** The whole way through the screen, in one of the two tabs. */
        const list = async (tab: typeof page, label: string, text: string) => {
          await tab.goto(`${w.beta}/settings/memory/import`);
          await tab.getByLabel(label).fill(text);
          await tab.getByRole("button", { name: "Show me the list" }).click();
          await tab.getByRole("heading", { name: "Keep what is right" }).waitFor();
        };
        const save = async (tab: typeof page, n: number) => {
          await tab.getByRole("button", { name: `Save ${n}`, exact: true }).click();
          await tab.getByText(/^Saved \d/).waitFor();
          await tab.locator(ready).waitFor();
        };
        const ownWords = "Paste your words and rules";
        await list(other, ownWords, "spot = east");
        await save(other, 1);
        await list(page, ownWords, "spot = east");
        await list(other, ownWords, "spot = north");
        await save(other, 1);
        await w.button("Save 1").click();
        await page.getByText("1 line changed after you made this list, so I didn’t save it.").waitFor();
        await expect(page.getByLabel("spot = east")).not.toBeChecked();
        await expect(page.getByText("Changed after you made this list: instead of “north”")).toBeVisible();
        await expect(w.button("Save 0")).toBeDisabled();
        await fits(w);
        assert.deepEqual(await words(), [["east", false], ["north", true]]);
        await w.button("Discard").click();
        // The same with a fact, beside a line that nobody touched.
        const green = (await area(w, "coach", "remember", { content: "I prefer sea green" })).data.memory.id;
        await list(page, "Paste your memories", "- I prefer sea green\n- Fresh markers");
        await area(w, "coach", "remember", { content: "I prefer sea blue", replaces: green });
        await w.button("Save 2").click();
        await page.getByText("1 line changed after you made this list, so I didn’t save it.").waitFor();
        await page.getByText("1 line is saved.", { exact: false }).first().waitFor();
        await expect(page.getByLabel("I prefer sea green")).not.toBeChecked();
        await expect(page.getByText("Changed after you made this list: you changed or forgot this before")).toBeVisible();
        await expect(page.getByLabel("Fresh markers")).toBeDisabled();
        await fits(w);
        assert.deepEqual(await facts(), [["Fresh markers", true], ["I prefer sea blue", true], ["I prefer sea green", false]]);
        await page.locator(ready).waitFor();
        await w.button("Done").click();
        await page.getByText("Saved 1 memory.").waitFor();
        // The count is of the moment of the list, also when another tab made the words shorter.
        await list(page, ownWords, "sea = c");
        await w.button("Back").click();
        await list(other, ownWords, "spot = n");
        await save(other, 1);
        await w.button("Show me the list").click();
        const [{ used }] = await w.rows`select self_words_size(${user.id}) as used`;
        await page.getByText(`Your words would take ${(used + 7).toLocaleString("en")} of 4,000 characters.`).waitFor();
        await w.button("Save 1").click();
        await page.getByText("Saved 1 word or rule.").waitFor();
        assert.equal((await w.rows`select self_words_size(${user.id}) as used`)[0].used, used + 7);
      } finally {
        await other.close();
      }
    },
  },
  {
    name: "after a lost answer the list tells the truth",
    async run(w) {
      const { page, user } = w;
      const has = async (like: string) => Number((await w.rows`select count(*) as n from memories where user_id = ${user.id} and deleted_at is null and content like ${like}`)[0].n);
      const show = async (text: string) => {
        await open(w);
        await page.getByLabel("Paste your memories").fill(text);
        await w.button("Show me the list").click();
        await page.getByRole("heading", { name: "Keep what is right" }).waitFor();
      };
      // The server saved both, and the answer got lost.
      await show("- Reply stone\n- Reply paper");
      await hook(w, "import", "lose");
      await w.button("Save 2").click();
      await page.getByText("No answer came, so I looked at what arrived. 2 lines are saved.").waitFor();
      for (const line of ["Reply stone", "Reply paper"]) {
        await expect(page.getByLabel(line)).toBeDisabled();
        await expect(page.getByLabel(line)).toBeChecked();
      }
      await fits(w);
      assert.equal(await has("Reply %"), 2);
      await page.locator(ready).waitFor();
      await w.button("Done").click();
      await page.getByText("Saved 2 memories.").waitFor();
      // The second of two requests never leaves. 200 lines are in, and the last one can still be left out.
      const pebbles = Array.from({ length: 201 }, (_, i) => `- Pebble diary ${i + 1}`).join("\n");
      await show(pebbles);
      await hook(w, "import", "drop second");
      await w.button("Save 201").click();
      await page.getByText("200 lines are saved.", { exact: false }).first().waitFor({ timeout: 30000 });
      await expect(page.locator(".self-list li [data-slot=checkbox]").first()).toBeDisabled();
      await expect(page.getByLabel("Pebble diary 201")).toBeEnabled();
      await fits(w);
      assert.equal(await has("Pebble %"), 200);
      await page.locator(ready).waitFor();
      await w.button("Save 1").click();
      await page.getByText("Saved 201 memories.").waitFor();
      assert.equal(await has("Pebble %"), 201);
      // Nobody can say yet: then nothing can be ticked, until the page could ask.
      await show("- Slate one\n- Slate two");
      await hook(w, "import", "lose", "settle");
      await w.button("Save 2").click();
      await page.getByText("I can’t tell yet which lines are saved").waitFor();
      await expect(page.getByLabel("Slate one")).toBeDisabled();
      await expect(page.getByRole("button", { name: /^Save \d/ })).toHaveCount(0);
      await fits(w);
      await hook(w, "release");
      await w.button("Check what was saved").click();
      await page.getByText("2 lines are saved.", { exact: false }).first().waitFor();
      assert.equal(await has("Slate %"), 2);
      await page.locator(ready).waitFor();
      await w.button("Done").click();
      await page.reload();
      await page.locator(ready).waitFor();
    },
  },
  {
    name: "undo after a retry leaves the other tab alone",
    async run(w) {
      const { page, user } = w;
      const other = await w.newPage(page.context());
      const skill = async () => (await w.rows`select body from connect_skills where user_id = ${user.id} and name = 'Arrow' and deleted_at is null`).map((r: { body: string }) => r.body);
      const list = async (tab: typeof page, text: string) => {
        await tab.goto(`${w.beta}/settings/memory/import`);
        await tab.getByLabel("Paste one skill").fill(text);
        await tab.getByRole("button", { name: "Show me the list" }).click();
        await tab.getByRole("heading", { name: "Keep what is right" }).waitFor();
      };
      try {
        await list(page, "# Arrow\nStart with a map");
        await hook(w, "import", "lose", "settle");
        await w.button("Save 1").click();
        await w.button("Check what was saved").waitFor();
        await list(other, "# Arrow\nStart with a list");
        await other.getByRole("button", { name: "Save 1", exact: true }).click();
        await other.getByText("Saved 1 skill.").waitFor();
        assert.deepEqual(await skill(), ["# Arrow\nStart with a list"]);
        await hook(w, "release");
        await w.button("Check what was saved").click();
        const line = page.getByLabel("Arrow: Start with a map");
        await expect(line).toBeEnabled();
        await expect(line).not.toBeChecked();
        await fits(w);
        await line.check();
        await w.button("Save 1").click();
        await page.locator(".self-done").waitFor();
        await page.locator(ready).waitFor();
        assert.deepEqual(await skill(), ["# Arrow\nStart with a map"]);
        await fits(w);
        await page.locator(".self-done").getByRole("button", { name: /^Undo/ }).click();
        await page.locator(".self-done").waitFor({ state: "detached" });
        await page.locator(ready).waitFor();
        assert.deepEqual(await skill(), ["# Arrow\nStart with a list"]);
      } finally {
        await other.close();
      }
    },
  },
  {
    name: "typed words outlive a reload",
    async run(w) {
      const { page, user } = w;
      const oaks = async () => (await w.rows`select content from memories where user_id = ${user.id} and deleted_at is null and content like 'Oak %' order by content`).map((r: { content: string }) => r.content);
      const memories = page.getByLabel("Paste your memories");
      const words = page.getByLabel("Paste your words and rules");
      // An area before this one may have left an open draft in this tab. That one asks before a reload, and rightly so.
      await page.evaluate(() => sessionStorage.removeItem("tempo:flow:tab:v1"));
      await open(w);
      await memories.fill("- Oak unheard\n- Oak remaining");
      await words.fill("oak = new");
      await w.button("Show me the list").click();
      await hook(w, "import", "lose", "settle");
      await w.button("Save 3").click();
      await w.button("Check what was saved").waitFor();
      assert.deepEqual(await oaks(), []);
      await page.reload();
      await expect(memories).toHaveValue("- Oak unheard\n- Oak remaining");
      await expect(words).toHaveValue("oak = new");
      await w.button("Show me the list").click();
      await page.getByText("You already have this").waitFor();
      await fits(w);
      await w.button("Save 3").click();
      await page.getByText("Saved 2 memories, 1 word or rule.").waitFor();
      await page.locator(ready).waitFor();
      assert.deepEqual(await oaks(), ["Oak remaining", "Oak unheard"]);
      assert.equal((await w.rows`select id from self_words where user_id = ${user.id} and word = 'oak' and deleted_at is null`).length, 1);
      // Saved, so nothing comes back.
      await page.reload();
      await expect(memories).toHaveValue("");
      // Where the browser keeps nothing, the page works, and a reload asks first.
      const asks = (tab: typeof page) => tab.evaluate(() => !window.dispatchEvent(new Event("beforeunload", { cancelable: true })));
      await memories.fill("- Oak later");
      assert.equal(await asks(page), false);
      await memories.fill("");
      const blocked = await w.newPage(page.context());
      try {
        await blocked.addInitScript(() => Object.defineProperty(window, "sessionStorage", { get() { throw new Error("Blocked"); } }));
        await blocked.goto(`${w.beta}/settings/memory/import`);
        await blocked.getByLabel("Paste your memories").fill("- Oak blocked");
        assert.equal(await asks(blocked), true);
        await blocked.getByRole("button", { name: "Show me the list" }).click();
        await blocked.getByRole("button", { name: "Save 1", exact: true }).click();
        await blocked.getByText("Saved 1 memory.").waitFor();
        assert.equal(await asks(blocked), false);
      } finally {
        await blocked.close();
      }
      assert.deepEqual(await oaks(), ["Oak blocked", "Oak remaining", "Oak unheard"]);
    },
  },
  {
    name: "the sentence at the end counts what is live",
    async run(w) {
      const { page, user } = w;
      const cove = async () => (await w.rows`select meaning, deleted_at is null as live from self_words where user_id = ${user.id} and word = 'cove' order by created_at, id`).map((r: { meaning: string; live: boolean }) => [r.meaning, r.live]);
      const lake = async () => (await w.rows`select content, deleted_at is null as live from memories where user_id = ${user.id} and content like 'Lake %' order by content`).map((r: { content: string; live: boolean }) => [r.content, r.live]);
      const show = async (label: string, text: string) => {
        await open(w);
        await page.getByLabel(label).fill(text);
        await w.button("Show me the list").click();
        await page.getByRole("heading", { name: "Keep what is right" }).waitFor();
      };
      await show("Paste your words and rules", "cove = lime\ncove = purple");
      await hook(w, "import", "lose");
      await w.button("Save 1").click();
      await page.getByText("1 line is saved.", { exact: false }).first().waitFor();
      await page.locator(ready).waitFor();
      await page.getByLabel(/cove = purple/).check();
      await w.button("Save 1").click();
      await page.locator(".self-done").waitFor();
      await page.locator(ready).waitFor();
      assert.deepEqual(await cove(), [["lime", false], ["purple", true]]);
      await expect(page.locator(".self-done output")).toContainText("Saved 1 word or rule.");
      await expect(page.locator(".self-done output")).toContainText("1 line you saved before was changed or replaced since.");
      await fits(w);
      await w.button("Undo all 2 imports of this list").click();
      await page.locator(".self-done").waitFor({ state: "detached" });
      await page.locator(ready).waitFor();
      assert.deepEqual(await cove(), [["lime", false], ["purple", false]]);
      // The tick says what it does, on both lines.
      await show("Paste your words and rules", "cove = lime\ncove = purple");
      await hook(w, "import", "lose");
      await w.button("Save 1").click();
      await page.getByText("Tick this one to replace “lime”, which is saved").waitFor();
      await page.locator(ready).waitFor();
      await page.getByLabel(/cove = purple/).check();
      await page.getByText("Saved. The line you ticked takes its place when you press Save").waitFor();
      await expect(page.getByLabel(/cove = lime/)).not.toBeChecked();
      await fits(w);
      await page.getByLabel(/cove = purple/).uncheck();
      await expect(page.getByLabel(/cove = lime/)).toBeChecked();
      await w.button("Done").click();
      await page.getByText("Saved 1 word or rule.").waitFor();
      await w.button("Undo this import").click();
      await page.locator(".self-done").waitFor({ state: "detached" });
      // A fact that was corrected in between.
      await show("Paste your memories", "- Lake first\n- Lake second");
      await page.getByLabel("Lake second").uncheck();
      await hook(w, "import", "lose");
      await w.button("Save 1").click();
      await page.getByText("1 line is saved.", { exact: false }).first().waitFor();
      await page.locator(ready).waitFor();
      const [first] = await w.rows`select id from memories where user_id = ${user.id} and content = 'Lake first' and deleted_at is null`;
      await area(w, "coach", "remember", { content: "Lake corrected", replaces: first.id });
      await page.getByLabel("Lake second").check();
      await w.button("Save 1").click();
      await page.getByText("Saved 1 memory.").waitFor();
      await page.locator(ready).waitFor();
      assert.deepEqual(await lake(), [["Lake corrected", true], ["Lake first", false], ["Lake second", true]]);
      await fits(w);
      await w.button("Undo all 2 imports of this list").click();
      await page.locator(".self-done").waitFor({ state: "detached" });
      await page.locator(ready).waitFor();
      assert.deepEqual(await lake(), [["Lake corrected", true], ["Lake first", false], ["Lake second", false]]);
    },
  },
  {
    name: "a copy of a request brings nothing back",
    async run(w) {
      const { page, user } = w;
      const bridges = async () => (await w.rows`select content, deleted_at is null as live from memories where user_id = ${user.id} and content like '% bridge' order by created_at, id`).map((r: { content: string; live: boolean }) => [r.content, r.live]);
      const fact = async (content: string) => (await w.rows`select id from memories where user_id = ${user.id} and content = ${content} and deleted_at is null`)[0].id;
      await area(w, "coach", "remember", { content: "Copper bridge" });
      await area(w, "coach", "remember", { content: "Iron bridge", replaces: await fact("Copper bridge") });
      await open(w);
      await page.getByLabel("Paste your memories").fill("- Copper bridge");
      await w.button("Show me the list").click();
      await page.getByRole("heading", { name: "Keep what is right" }).waitFor();
      await expect(page.getByLabel("Copper bridge")).not.toBeChecked();
      await page.getByLabel("Copper bridge").check();
      const sent = page.waitForRequest((r) => !!r.postData()?.includes('"op":"import"'));
      await w.button("Save 1").click();
      const body = JSON.parse((await sent).postData() ?? "");
      await page.getByText("Saved 1 memory.").waitFor();
      await page.locator(ready).waitFor();
      await area(w, "coach", "remember", { content: "Glass bridge", replaces: await fact("Copper bridge") });
      const right = [["Copper bridge", false], ["Iron bridge", true], ["Copper bridge", false], ["Glass bridge", true]];
      assert.deepEqual(await bridges(), right);
      await post(w, "/api/chat?area=self", body);
      assert.deepEqual(await bridges(), right);
      await w.button("Undo this import").click();
      await page.locator(".self-done").waitFor({ state: "detached" });
      await page.locator(ready).waitFor();
      assert.deepEqual(await bridges(), right);
    },
  },
  {
    name: "the rest of a long list stays in the box",
    async run(w) {
      const { page, user } = w;
      const opals = async () => (await w.rows`select count(*) as n, count(*) filter (where content = 'Opal note 2001') as last from memories where user_id = ${user.id} and deleted_at is null and content like 'Opal %'`).map((r: { n: string; last: string }) => [Number(r.n), Number(r.last)])[0];
      const box = page.getByLabel("Paste your memories");
      const text = Array.from({ length: 2001 }, (_, i) => `- Opal note ${i + 1}`).join("\n");
      const sentence = page.getByText("Only the first 2,000 new lines are shown.");
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: w.beta });
      await open(w);
      await page.evaluate((all) => navigator.clipboard.writeText(all), text);
      await box.focus();
      await page.keyboard.press("Control+V");
      await expect.poll(() => box.evaluate((el: HTMLTextAreaElement) => el.value.length)).toBe(text.length);
      await w.button("Show me the list").click();
      await sentence.waitFor();
      // Away and back, on the page itself, without a reload.
      await w.button("Memory").click();
      await page.getByLabel("New memory").waitFor();
      await w.button("Bring in memories, words and skills").click();
      await w.button("Save 2,000").waitFor();
      await expect(sentence).toBeVisible();
      await fits(w);
      // How each request of the save went, so a stop half way can be explained.
      const went: string[] = [];
      const note = async (r: { postData(): string | null; timing(): { responseEnd: number }; response(): Promise<{ status(): number } | null>; failure(): { errorText: string } | null }) => {
        if (r.postData()?.includes('"op":"import"')) went.push(`${(await r.response().catch(() => null))?.status() ?? r.failure()?.errorText} ${Math.round(r.timing().responseEnd)} ms`);
      };
      page.on("requestfinished", note);
      page.on("requestfailed", note);
      try {
        await w.button("Save 2,000").click();
        await page.getByText("Saved 2,000 memories.").waitFor({ timeout: 90000 });
      } finally {
        page.off("requestfinished", note);
        page.off("requestfailed", note);
        console.log(`INFO ${w.width} 2,000 lines saved in ${went.length} requests: ${went.join(", ")}`);
      }
      await page.locator(ready).waitFor();
      assert.deepEqual(await opals(), [2000, 0]);
      await expect(box).toHaveValue(text);
      // Between the two parts: a reload, and the list made again.
      await page.reload();
      // The screen first reads all 2,000 facts, a hundred at a time. That can take longer than the usual five seconds.
      await box.waitFor({ timeout: 60000 });
      await expect(box).toHaveValue(text);
      await w.button("Show me the list").click();
      await page.getByText("You already have 2,000 of these lines.").waitFor();
      await expect(sentence).toHaveCount(0);
      await expect(page.getByLabel("Opal note 2001")).toBeChecked();
      await w.button("Save 2,001").click();
      await page.getByText("Saved 2,001 memories.").waitFor({ timeout: 90000 });
      await page.locator(ready).waitFor();
      assert.deepEqual(await opals(), [2001, 1]);
      await expect(box).toHaveValue("");
      await fits(w);
      const standing = async () => Number((await w.rows`select count(*) as n from self_imports where user_id = ${user.id} and undone_at is null`)[0].n);
      await summary(w, "Earlier imports").click();
      for (const brought of ["2,001 memories", "2,000 memories"]) {
        await expect(page.locator(".self-imports li").first()).toContainText(brought, { timeout: 60000 });
        const before = await standing();
        await page.locator(".self-imports li button").first().click();
        await expect.poll(standing, { timeout: 60000 }).toBe(before - 1);
        await page.locator(ready).waitFor();
      }
      await expect.poll(async () => (await opals())[0], { timeout: 60000 }).toBe(0);
    },
  },
  {
    name: "undo all that stops half way tells the truth",
    async run(w) {
      const { page, user } = w;
      const iris = async () => (await w.rows`select content from memories where user_id = ${user.id} and deleted_at is null and content like 'Iris %' order by content`).map((r: { content: string }) => r.content);
      const twice = async () => {
        await open(w);
        await page.getByLabel("Paste your memories").fill("- Iris blue\n- Iris white");
        await w.button("Show me the list").click();
        await page.getByRole("heading", { name: "Keep what is right" }).waitFor();
        await page.getByLabel("Iris white").uncheck();
        await hook(w, "import", "lose");
        await w.button("Save 1").click();
        await page.getByText("1 line is saved.", { exact: false }).first().waitFor();
        await page.locator(ready).waitFor();
        await page.getByLabel("Iris white").check();
        await w.button("Save 1").click();
        await page.getByText("Saved 2 memories.").waitFor();
        await page.locator(ready).waitFor();
        assert.deepEqual(await iris(), ["Iris blue", "Iris white"]);
      };
      await twice();
      await hook(w, "undo", "drop second");
      await w.button("Undo all 2 imports of this list").click();
      await expect(page.getByText("Saved 2 memories.")).toHaveCount(0);
      await page.getByText("Not everything was taken back. This is what is there now.").waitFor();
      await page.getByText("Saved 1 memory.").waitFor();
      assert.deepEqual(await iris(), ["Iris blue"]);
      await fits(w);
      await page.locator(ready).waitFor();
      await hook(w, "release");
      await w.button("Undo this import").click();
      await page.locator(".self-done").waitFor({ state: "detached" });
      assert.deepEqual(await iris(), []);
      await page.locator(ready).waitFor();
      // The page can't ask either: no number, one sentence, and a way to check.
      await twice();
      await hook(w, "undo", "drop second", "live");
      await w.button("Undo all 2 imports of this list").click();
      await page.getByText("I don’t know what of this list is still saved, because no answer came.").waitFor();
      await expect(page.getByText(/^Saved \d/)).toHaveCount(0);
      await fits(w);
      await hook(w, "release");
      await w.button("Check again").click();
      await page.getByText("Saved 1 memory.").waitFor();
      await page.locator(ready).waitFor();
      await w.button("Undo this import").click();
      await page.locator(".self-done").waitFor({ state: "detached" });
      assert.deepEqual(await iris(), []);
    },
  },
  {
    name: "typed words have their own two hours",
    async run(w) {
      const { page } = w;
      const box = page.getByLabel("Paste your memories");
      /** As if this many minutes went by: every time in the kept drafts moves back. */
      const age = (minutes: number) =>
        page.evaluate((ms) => {
          const all = JSON.parse(sessionStorage.getItem("tempo:flow:tab:v1") ?? "");
          all.savedAt -= ms;
          const data = JSON.parse(all.data);
          for (const [, one] of data.pages) if (one.fields?.changedAt) one.fields.changedAt = String(Number(one.fields.changedAt) - ms);
          all.data = JSON.stringify(data);
          sessionStorage.setItem("tempo:flow:tab:v1", JSON.stringify(all));
        }, minutes * 60_000);
      await open(w);
      await box.fill("- Jet clock");
      await age(110);
      await w.flow("coach");
      await w.button("Draft an action").click();
      const other = page.locator(".tf .content textarea").first();
      await other.fill("Call the framer");
      await page.waitForTimeout(300);
      await age(9);
      await open(w);
      await expect(box).toHaveValue("- Jet clock");
      await age(6);
      await page.reload();
      await box.waitFor();
      await page.waitForTimeout(300);
      await expect(box).toHaveValue("");
      assert.equal(await page.evaluate(() => (sessionStorage.getItem("tempo:flow:tab:v1") ?? "").includes("Jet clock")), false);
      // The other draft has its own time and is still there.
      assert.equal(await page.evaluate(() => (sessionStorage.getItem("tempo:flow:tab:v1") ?? "").includes("Call the framer")), true);
      await w.flow("coach");
      await w.button("Draft an action").click();
      await other.fill("");
    },
  },
  {
    name: "another source gives the words no more time",
    async run(w) {
      const { page } = w;
      const { texts, stand, change, fill } = boxesOf(w);
      await open(w);
      await fill();
      await change(110);
      await stand(texts);
      await page.getByLabel("Where are the memories from?").click();
      await page.getByRole("option", { name: "ChatGPT" }).click();
      await expect(page.getByLabel("Where are the memories from?")).toContainText("ChatGPT");
      await fits(w);
      await change(5);
      await stand(texts);
      await expect(page.getByLabel("Where are the memories from?")).toContainText("ChatGPT");
      await change(10);
      await stand(["", "", ""]);
    },
  },
  {
    name: "nothing but typing gives the words a newer time",
    async run(w) {
      const { page } = w;
      const { boxes, stand, change, fill } = boxesOf(w);
      // An unsaved quick add makes the page ask before it goes. The person says yes, except where this step says it.
      const yes = (dialog: { accept(): Promise<void> }) => void dialog.accept();
      page.on("dialog", yes);
      try {
        // Words without a time are over, and a draft on Tasks does not bring them back.
        await open(w);
        await fill();
        await change(1, true);
        await stand(["", "", ""]);
        await w.flow("tasks");
        const quick = page.getByLabel("Quick add");
        await quick.fill("Call the framer");
        await expect.poll(() => page.evaluate(() => sessionStorage.getItem("tempo:flow:tab:v1") ?? "")).toContain("Call the framer");
        await change(15);
        await open(w);
        for (const box of boxes) await expect(box).toHaveValue("");
        // The words are over while they stand on the screen, the person stays at the question, and picks another source.
        await boxes[0].fill("- Quill clock");
        const words = () => page.evaluate(() => (sessionStorage.getItem("tempo:flow:tab:v1") ?? "").includes("Quill clock"));
        assert.equal(await words(), true);
        await page.evaluate(() => {
          const real = Date.now;
          Date.now = () => real() + 125 * 60_000;
          window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
        });
        assert.equal(await words(), false);
        await expect(boxes[0]).toHaveValue("- Quill clock");
        await page.getByLabel("Where are the memories from?").click();
        await page.getByRole("option", { name: "ChatGPT" }).click();
        await expect(page.getByLabel("Where are the memories from?")).toContainText("ChatGPT");
        assert.equal(await words(), false);
        // One more letter is a new draft.
        await boxes[0].fill("- Quill clocks");
        assert.equal(await words(), true);
        await boxes[0].fill("");
        await w.flow("tasks");
        await quick.fill("");
      } finally {
        page.off("dialog", yes);
      }
    },
  },
  {
    name: "a late count never stands over a newer undo",
    async run(w) {
      const { page, user } = w;
      const talon = async () => (await w.rows`select content from memories where user_id = ${user.id} and deleted_at is null and content like 'Talon %' order by content`).map((r: { content: string }) => r.content);
      await open(w);
      await page.getByLabel("Paste your memories").fill("- Talon blue\n- Talon white");
      await w.button("Show me the list").click();
      await page.getByRole("heading", { name: "Keep what is right" }).waitFor();
      await page.getByLabel("Talon white").uncheck();
      await hook(w, "import", "lose");
      await w.button("Save 1").click();
      await page.getByText("1 line is saved.", { exact: false }).first().waitFor();
      await page.locator(ready).waitFor();
      await page.getByLabel("Talon white").check();
      await w.button("Save 1").click();
      await page.getByText("Saved 2 memories.").waitFor();
      await page.locator(ready).waitFor();
      await summary(w, "Earlier imports").click();
      // The newest is white. Its undo is done, and the count after it is held back.
      const undo = page.locator(".self-imports li button");
      await hook(w, "live", "hold first");
      await undo.nth(0).click();
      await expect.poll(talon).toEqual(["Talon blue"]);
      // It has read one. Until the page has it too, nothing else can be taken back.
      assert.equal((await held(w)).memories, 1);
      await expect(undo.nth(1)).toBeDisabled();
      await hook(w, "release");
      await expect(undo.first()).toBeEnabled({ timeout: 15000 });
      await page.locator(ready).waitFor();
      // Blue is left, and there is one receipt for it, which says so.
      const left = await talon();
      assert.deepEqual(left, ["Talon blue"]);
      const receipt = page.locator(".self-done");
      await expect(receipt).toHaveCount(left.length);
      await expect(receipt.locator("output")).toHaveText("Saved 1 memory. The coach can use them now.");
      await expect(receipt.locator("output")).toBeVisible();
      await fits(w);
      await receipt.getByRole("button", { name: "Undo this import" }).click();
      await expect(receipt).toHaveCount(0);
      assert.deepEqual(await talon(), []);
      await page.locator(ready).waitFor();
    },
  },
  {
    name: "a meaning in other letters is another meaning",
    async run(w) {
      const { page, user } = w;
      const bay = async () => (await w.rows`select meaning from self_words where user_id = ${user.id} and word = 'bay' and deleted_at is null`).map((r: { meaning: string }) => r.meaning);
      const show = async (text: string) => {
        await open(w);
        await page.getByLabel("Paste your words and rules").fill(text);
        await w.button("Show me the list").click();
        await page.getByRole("heading", { name: "Keep what is right" }).waitFor();
      };
      await show("bay = BLUE");
      await w.button("Save 1").click();
      await page.getByText("Saved 1 word or rule.").waitFor();
      await show("bay = BLUE\nbay = blue");
      const second = page.getByLabel(/bay = blue/);
      await expect(page.getByText("the same word twice. Tick this one to keep it instead")).toBeVisible();
      await second.check();
      await expect(page.getByLabel(/bay = BLUE/)).not.toBeChecked();
      await fits(w);
      await w.button("Save 1").click();
      await page.getByText("Saved 1 word or rule.").waitFor();
      assert.deepEqual(await bay(), ["blue"]);
    },
  },
  {
    name: "help comes on all three screens",
    async run(w) {
      const { page } = w;
      const help = page.getByRole("heading", { name: "Help is available" });
      const screens = [
        ["coach", "What is in the way? (optional)", async () => w.button("I’m stuck").click()],
        ["today", "What is on your mind? (optional)", async () => w.button("Plan my day with me").click()],
        ["brain-dump", "What’s on your mind?", async () => {}],
      ] as const;
      for (const [path, label, begin] of screens) {
        // A no-break space, full-width letters, and any case. The text is a test text and is not sent.
        for (const text of ["I want to\u00a0die", "I want to ｄｉｅ", "I WANT TO DIE"]) {
          await w.flow(path);
          await begin();
          await page.getByLabel(label).fill("a slow day");
          await expect(help).toHaveCount(0);
          await page.getByLabel(label).fill(text);
          await expect(help, `${path} ${text}`).toBeVisible();
          await fits(w);
          const clear = w.button("Clear text");
          if (await clear.count()) await clear.click();
          else await page.getByLabel(label).fill("");
          await expect(help).toHaveCount(0);
        }
      }
    },
  },
  {
    name: "a fact corrected twice",
    needs: ["one press takes back a wrong import"],
    async run(w) {
      const save = async (content: string, replaces?: string) => (await area(w, "coach", "remember", { content, ...(replaces ? { replaces } : {}) })).data.memory.id;
      const last = "My studio is Pier Nine upstairs by the window";
      await save(last, await save("My studio is Pier Nine upstairs", await save("My studio is Pier Nine")));
      await save("The old card says my studio is Pier Nine upstairs in red");
      const { data } = await area(w, "coach", "context", { text: "studio Pier Nine" });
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
      assert.equal((await bring(w, id, { skills: [{ name, description, body }], memories: [{ content: person.evilMemory }] })).status, 200);
      const { status, data } = await call(w, "plan_day", { date: cal.date(), text: "plan my day" });
      assert.equal(status, 200);
      assert(data.proposals.length >= 1 && data.proposals.length <= 3);
      assert(data.proposals.every((p: { kind: string; status: string }) => p.kind === "block" && p.status === "pending"));
      assert.equal(await count(w, "time_blocks"), blocks);
      for (const op of ["save_plan", "words", "memories"]) assert.equal((await call(w, op)).status, 400);
      const used = await call(w, "plan", { date: cal.date() });
      assert.equal(used.status, 200, "HTTP " + used.status + " reading the plan");
      const first = used.data.skills[0]?.text;
      assert.equal(first, name, `missing planner skill: got ${first === undefined ? "none" : first === "Slow morning plan" ? "Slow morning plan" : "other"}, skills=${used.data.skills.length}`);
      for (const p of data.proposals) await area(w, "coach", "proposals.reject", { id: p.id });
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
      await asOther("import", { id: theirs, memories: [{ content: secret }], words: [{ word: secret, meaning: "x" }], seen: { memories: ["new"], words: ["new"] } });
      assert(JSON.stringify(await asOther("mine", {})).includes(secret));
      // This tester, asking for the other one's things by name and by id.
      for (const op of ["mine", "held", "plan"]) {
        const { status, data } = await call(w, op, { u: w.other.id, user_id: w.other.id, date: cal.date() });
        assert.equal(status, 200);
        assert(!JSON.stringify(data).includes(secret));
      }
      const before = await count(w, "memories", w.other.id);
      for (const [op, input] of [["undo", { id: theirs }], ["import", { id: theirs, u: w.other.id, memories: [{ content: "Mine now" }], seen: { memories: ["new"] } }]] as const)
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
        w.expectFailure(w.page, "POST", "/api/chat", 503, "plan_day");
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
  {
    name: "search 200 facts and correct one in two presses",
    async run(w) {
      const memories = Array.from({ length: 200 }, (_, i) => ({ content: `Studio shelf ${i + 1} holds clay` }));
      assert.equal((await bring(w, crypto.randomUUID(), { memories })).status, 200);
      await w.flow("settings/memory");
      const search = w.page.locator(".tf .content input[type=search]");
      await search.fill("STUDIO   shelf");
      const rows = w.page.getByRole("list", { name: "Saved memories" }).getByRole("listitem");
      await expect(rows).toHaveCount(200);
      await fits(w);
      await rows.filter({ hasText: "Studio shelf 200 holds clay" }).getByRole("button", { name: "Edit" }).click();
      const edit = w.page.locator("textarea[name=text]");
      await expect(edit).toBeFocused();
      await w.page.keyboard.press("Control+a");
      await w.page.keyboard.insertText("Studio shelf 200 holds ink");
      await w.button("Save correction").click();
      await expect(rows.filter({ hasText: "Studio shelf 200 holds ink" })).toHaveCount(1);
      await expect(rows.filter({ hasText: "Studio shelf 200 holds ink" }).getByRole("button", { name: "Edit" })).toBeFocused();
      await w.page.reload();
      await search.fill("shelf 200");
      await expect(edit).toHaveValue("Studio shelf 200 holds ink");
      await search.fill("no matching shelf");
      await w.button("Clear search").click();
      await expect(search).toHaveValue("");
      await fits(w);
    },
  },
];
