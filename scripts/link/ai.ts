import { VERSION } from "../../apps/web/lib/first-words";
// Which model the link uses, and the proof that the daily limit holds before a real one is allowed.
import { join } from "node:path";

export const KEY_NAME = "DEEPINFRA_API_KEY";
export const REAL_MODEL = "deepseek-ai/DeepSeek-V4.1-Flash-1214";
export const DAILY_USD = 5;
/** The chat's model menu and the line under each answer show this name. */
export const FAKE_MODEL = "fake model";

type Env = Record<string, string | undefined>;
/** Asks only whether the name is set and not empty. What the key holds is never looked at. */
export const hasRealModel = (env: Env) => KEY_NAME in env && env[KEY_NAME] !== "";

/** The AI settings for the web server. The key goes to that one process and nowhere else. */
export function aiEnv(env: Env): Record<string, string> {
	return hasRealModel(env)
		? { [KEY_NAME]: env[KEY_NAME]!, TEMPO_DEFAULT_MODEL: REAL_MODEL, TEMPO_AI_DAILY_BUDGET_USD: String(DAILY_USD) }
		: { AI_PROVIDER: "fake", TEMPO_DEFAULT_MODEL: FAKE_MODEL };
}

/**
 * Spends invented money through the served tree's own budget code until it refuses. No network: `fetch`
 * is a stand-in and the key is not a real one. Throws when the limit does not hold, so the link stays shut.
 */
export async function proveBudget(tree: string) {
	const { chatWithBudget, BudgetError } = await import(join(tree, "apps/web/lib/ai/budget.ts"));
	const started = DAILY_USD - 0.02;
	let spent = started;
	let calls = 0;
	const ledger = {
		readReceipt: async (owner: string) => ({ owner, version: VERSION, accepted: 1 }),
		spentToday: async () => spent,
		record: async (row: { costUsd: number }) => {
			spent += row.costUsd;
		},
	};
	const deps = {
		// NODE_ENV is left out: with "test" the app would use its fake model and skip the budget.
		env: { ...aiEnv({ [KEY_NAME]: "invented-not-a-key" }) },
		fetch: async () => {
			calls++;
			return Response.json({ choices: [{ message: { content: "ok" } }], usage: { prompt_tokens: 100, completion_tokens: 800 } });
		},
		sleep: async () => {},
	};
	const input = { userId: "00000000-0000-4000-8000-000000000001", intensity: "fast", messages: [{ role: "user", content: "hi" }] };
	for (let i = 0; i < 1000; i++) {
		const before = calls;
		try {
			await chatWithBudget(input, { ledger, deps });
		} catch (error) {
			if (!(error instanceof BudgetError)) throw error;
			if (calls !== before || calls === 0 || spent <= started || spent > DAILY_USD) break;
			return { calls, spent };
		}
	}
	throw Error("the daily AI limit did not hold, so the real model stays off");
}
