import { conversationRoute, concern } from "../../../web/lib/ai/crisis";
import { tasksFor } from "../../../../packages/core";
import type {
	Session,
	Row,
} from "../../../../packages/utils/src/tempo-backend";

export type Daily = Awaited<ReturnType<ReturnType<typeof workspace>["load"]>>;
export type Kind = "tasks" | "notes" | "calendar_events";
export type Undo = () => Promise<unknown>;
export function localTime(day: string, time: string) {
	const value = new Date(day + "T" + time + ":00");
	const pad = (n: number) => String(n).padStart(2, "0");
	if (
		!/^\d{4}-\d\d-\d\d$/.test(day) ||
		!/^\d\d:\d\d$/.test(time) ||
		value.getDate() !== Number(day.slice(-2)) ||
		pad(value.getHours()) + ":" + pad(value.getMinutes()) !== time
	)
		throw Error("date");
	return value.getTime();
}

export function remaining(end: number, now: number) {
	return Math.max(0, Math.ceil((end - now) / 1000));
}

// Each closure belongs to one approved sign-in. DataClient rechecks the owner on every operation.
export function workspace(session: Session, uuid: () => string) {
	if (session.status !== "approved" || !session.account.profile?.onboardedAt)
		throw { code: "approval" };
	const tasks = tasksFor(session);
	const { client, account } = session;
	const uid = account.user.id;
	return {
		async load() {
			const [all, notes, events, blocks, prefs, alerts] = await Promise.all([
				tasks.list(),
				client.list(uid, "notes"),
				client.list(uid, "calendar_events"),
				client.list(uid, "focus_blocks"),
				client.list(uid, "user_preferences"),
				client.list(uid, "notifications"),
			]);
			return {
				tasks: all.filter((t) => t.status !== "cancelled"),
				notes,
				events,
				blocks,
				prefs: prefs[0],
				alerts,
			};
		},
		async add(
			kind: Kind,
			words: string,
			at?: number,
			id = uuid(),
		): Promise<Undo> {
			if (kind === "notes")
				await client.create(uid, kind, {
					id,
					title: words.trim().split("\n")[0].slice(0, 80),
					body: words,
					pageType: "brain-dump",
				});
			if (kind === "tasks")
				await client.create(uid, kind, {
					id,
					title: words,
					status: "todo",
					priority: "medium",
				});
			if (kind === "calendar_events") {
				if (!at) throw Error("date");
				await client.create(uid, kind, {
					id,
					title: words,
					startsAtMs: at,
					endsAtMs: at + 1800000,
				});
			}
			return () => client.archive(uid, kind, id, false);
		},
		async tick(task: Row<"tasks">): Promise<Undo> {
			await tasks.tick(task, Date.now());
			return () =>
				client.update(uid, "tasks", task._id, {
					status: task.status,
					completedAt: task.completedAt ?? null,
				});
		},
		focus(startedAtMs: number, durationMs: number, id: string) {
			return client.create(uid, "focus_blocks", {
				id,
				startedAtMs,
				durationMs,
				label: null,
				taskId: null,
			});
		},
		async settings(
			pref: Row<"user_preferences"> | undefined,
			enabled: boolean,
		) {
			const patch = { inAppNotifications: enabled };
			if (pref) await client.update(uid, "user_preferences", pref._id, patch);
			else await client.create(uid, "user_preferences", patch);
		},
		read: (id: string) => client.markNotificationRead(uid, id),
	};
}

export interface Coach {
	stream(text: string, earlier: string[]): AsyncIterable<string>;
}
export const exampleCoach: Coach = {
	async *stream(text, earlier) {
		if (concern(text, earlier)) return;
		const route = conversationRoute(text, earlier);
		if (route.own) {
			yield route.own;
			return;
		}
		const steps = /[א-ת]/.test(text)
			? ["אפשר להתחיל בקטן. ", "מה אפשר לעשות בשתי דקות?"]
			: ["Let’s make this smaller. ", "What could you do in two minutes?"];
		for (const step of steps) {
			yield step;
			await new Promise((resolve) => setTimeout(resolve, 300));
		}
	},
};
