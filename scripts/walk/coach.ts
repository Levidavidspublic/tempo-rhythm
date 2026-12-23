// Browser steps of the coach area. scripts/tempo-walk.ts runs them at 1280 and 390, signed in as a tester.
// Run only this area: TEMPO_WALK_AREAS=coach bun scripts/tempo-walk.ts
import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import type { AreaStep, AreaWalk } from "../tempo-walk";

const title = (w: AreaWalk) => `Write the lighthouse report ${w.width}`;
const answers = (w: AreaWalk) => w.page.locator('.tp-msg[data-role="assistant"] .tp-msg__text');
const card = (w: AreaWalk, name: string) => w.page.locator(`[data-component="${name}"]`).last();
const live = (w: AreaWalk) =>
	w.rows`select id, content from memories where user_id = ${w.user.id} and deleted_at is null order by created_at`;

/** Nothing cut off and nothing that scrolls sideways. */
async function fits({ page }: AreaWalk) {
	if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw Error("overflow coach");
}
/** Sends one message and waits for its answer. */
async function say(w: AreaWalk, text: string) {
	const before = await answers(w).count();
	await w.page.locator("[data-component=Composer] textarea").fill(text);
	await w.button("Send").click();
	await expect(answers(w)).toHaveCount(before + 1);
	await fits(w);
	return (await answers(w).last().textContent()) ?? "";
}
async function newChat(w: AreaWalk) {
	await w.navigate("chat");
	await w.button("New chat").click();
	await expect(answers(w)).toHaveCount(0);
}
/** The minutes on the step that is shown. */
async function step(w: AreaWalk) {
	const shown = w.page.locator(".coach-step");
	await shown.waitFor();
	const minutes = Number(/About (\d+) minutes?\./.exec((await shown.textContent()) ?? "")?.[1]);
	assert(minutes >= 1 && minutes <= 2);
	return (await shown.locator("h2").textContent()) ?? "";
}

export const steps: AreaStep[] = [
	{
		name: "stuck",
		async run(w) {
			await w.rows`insert into tasks(user_id,title,status,priority,created_at,updated_at)
				values(${w.user.id},${title(w)},'todo','medium',1,1)`;
			await w.navigate("coach");
			await w.page.getByLabel("Which task?").selectOption({ label: title(w) });
			await w.button("I’m stuck").click();
			assert(await step(w));
			await fits(w);
		},
	},
	{
		name: "stuck done gives the next",
		needs: ["stuck"],
		async run(w) {
			const first = await step(w);
			await w.button("Done, next step").click();
			await expect(w.page.locator(".coach-step h2")).not.toHaveText(first);
			await step(w);
			await w.page.locator(".coach-stuck li").filter({ hasText: first }).waitFor();
			await expect(w.page.locator(".coach-step h2")).toBeFocused();
			await fits(w);
		},
	},
	{
		name: "stuck in chat",
		needs: ["stuck"],
		async run(w) {
			await newChat(w);
			const first = await say(w, `I'm stuck on the lighthouse report`);
			assert.match(first, /About [12] minutes?\. Say “done”/);
			const next = await say(w, "done");
			assert.match(next, /About [12] minutes?\. Say “done”/);
			assert.notEqual(first, next);
			const saved = await w.rows`select content from messages where user_id = ${w.user.id} and role = 'assistant' and content = ${next}`;
			assert.equal(saved.length, 1);
		},
	},
	{
		name: "tell a fact",
		async run(w) {
			await newChat(w);
			await say(w, "Remember that my dentist is Dr Levi");
			await card(w, "ProposalCard").getByText("My dentist is Dr Levi").or(card(w, "ProposalCard").getByText("my dentist is Dr Levi")).first().waitFor();
			assert.equal((await live(w)).length, 0);
			await card(w, "ProposalCard").getByRole("button", { name: "Accept", exact: true }).click();
			await expect(card(w, "ProposalCard")).toHaveAttribute("data-status", "accepted");
			assert.deepEqual((await live(w)).map((m: { content: string }) => m.content), ["my dentist is Dr Levi"]);
			await fits(w);
		},
	},
	{
		name: "a new chat uses it",
		needs: ["tell a fact"],
		async run(w) {
			await newChat(w);
			assert.match(await say(w, "Who is my dentist?"), /Dr Levi/);
		},
	},
	{
		name: "correct it on the memory screen",
		needs: ["a new chat uses it"],
		async run(w) {
			await w.navigate("memory");
			const field = w.page.getByLabel("Memory", { exact: true });
			await expect(field).toHaveValue("my dentist is Dr Levi");
			await field.fill("my dentist is Dr Cohen");
			await w.button("Save correction").click();
			await expect(w.page.locator(".saved")).toHaveText("Saved");
			await w.page.reload();
			await expect(field).toHaveValue("my dentist is Dr Cohen");
			await fits(w);
			const [old] = await w.rows`select o.content, o.valid_to, n.content as next from memories o
				join memories n on n.id = o.superseded_by where o.user_id = ${w.user.id}`;
			assert(old.content === "my dentist is Dr Levi" && old.valid_to && old.next === "my dentist is Dr Cohen");
			await newChat(w);
			const answer = await say(w, "Who is my dentist?");
			assert(answer.includes("Dr Cohen") && !answer.includes("Dr Levi"));
		},
	},
	{
		name: "correct it in chat",
		needs: ["correct it on the memory screen"],
		async run(w) {
			await newChat(w);
			await say(w, "Actually, my dentist is Dr Peretz");
			await card(w, "ProposalCard").getByText("This replaces: “my dentist is Dr Cohen”").waitFor();
			await card(w, "ProposalCard").getByRole("button", { name: "Accept", exact: true }).click();
			await expect(card(w, "ProposalCard")).toHaveAttribute("data-status", "accepted");
			assert.deepEqual((await live(w)).map((m: { content: string }) => m.content), ["my dentist is Dr Peretz"]);
			await newChat(w);
			const answer = await say(w, "Who is my dentist?");
			assert(answer.includes("Dr Peretz") && !/Cohen|Levi/.test(answer));
		},
	},
	{
		name: "memory other account",
		needs: ["correct it in chat"],
		async run(w) {
			const [mine] = await live(w);
			// The other tester's rows, asked for with this tester's session, and this tester's rows for the other one.
			const [theirs] = await w.rows`select flow_coach(${w.other.id},'remember',${JSON.stringify({ content: `Private harbour ${w.width}` })}::text::jsonb) as r`;
			const id = theirs.r.memory.id;
			const { data } = await w.api("coach", "context", { text: "Private harbour", u: w.other.id, userId: w.other.id });
			assert(!JSON.stringify(data).includes(`Private harbour ${w.width}`));
			assert.deepEqual(await w.api("coach", "remember", { content: "x", replaces: id }), { status: 404, data: { error: "missing" } });
			const [task] = await w.rows`insert into tasks(user_id,title,status,priority,created_at,updated_at)
				values(${w.other.id},'Private harbour task','done','low',1,1) returning id`;
			assert.deepEqual(await w.api("coach", "stuck", { taskId: task.id }), { status: 404, data: { error: "missing" } });
			const [seen] = await w.rows`select flow_coach(${w.other.id},'context','{"text":"Who is my dentist?"}'::text::jsonb) as r`;
			assert(!JSON.stringify(seen.r).includes(mine.content));
			await w.navigate("memory");
			await expect(w.page.getByText(`Private harbour ${w.width}`)).toHaveCount(0);
			// Leave the other account as it was for its own walk.
			await w.rows`update memories set deleted_at = 1 where id = ${id}`;
		},
	},
	{
		name: "forget it",
		needs: ["correct it in chat"],
		async run(w) {
			await newChat(w);
			await say(w, "Forget who my dentist is");
			assert.equal((await live(w)).length, 1);
			await w.button("Forget it").click();
			await expect(card(w, "ForgetCard")).toHaveAttribute("data-status", "gone");
			assert.equal((await live(w)).length, 0);
			await fits(w);
			// The same chat, then a new one. Old chats still hold the words, and none may reach an answer.
			for (const again of [false, true]) {
				if (again) await newChat(w);
				assert(!/Levi|Cohen|Peretz/.test(await say(w, "Who is my dentist?")));
			}
			const [found] = await w.rows`select source_context(${w.user.id},'dentist','{}'::text::jsonb) as r`;
			assert(!/Levi|Cohen|Peretz/.test(JSON.stringify(found.r)));
			await w.navigate("memory");
			await expect(w.page.getByLabel("Memory", { exact: true })).toHaveCount(0);
		},
	},
	{
		name: "a waiting card comes back",
		async run(w) {
			await newChat(w);
			await say(w, "Remember that I work best with music");
			await w.page.reload();
			await w.page.locator('button[title="Remember that I work best with music"]').first().click();
			await card(w, "ProposalCard").getByRole("button", { name: "Reject", exact: true }).click();
			await expect(card(w, "ProposalCard")).toHaveAttribute("data-status", "rejected");
			assert.equal((await live(w)).length, 0);
		},
	},
];
