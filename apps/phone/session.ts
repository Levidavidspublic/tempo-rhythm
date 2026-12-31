import type { createFlow, Proposal, Waiting } from "../../packages/core";
import { LINES } from "../web/lib/ai/dose-lines";
import { doseSentence } from "../web/lib/ai/dose";
import {
	concern,
	conversationDose,
	conversationRoute,
} from "../web/lib/ai/crisis";

type Mode = "coach" | "capture";
function phoneReply(answer: string) {
	if (answer === LINES.keep[0])
		return answer.replace(
			"On Today, type it under Quick add and press Add task.",
			"Open Capture and press Review.",
		);
	if (answer === LINES.keep[1])
		return answer.replace(
			"במסך Today כותבים את זה בשדה Quick add ולוחצים על Add task.",
			"פותחים את Capture ולוחצים על Review.",
		);
	return answer;
}

type Draft = Proposal & { edit?: string; duplicate?: string; twice?: boolean };
const normalized = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
export function duplicate(card: Draft, cards: Draft[]) {
	const title = normalized(card.edit ?? card.title);
	if (
		card.duplicate &&
		(title === normalized(card.title) || title === normalized(card.duplicate))
	)
		return card.duplicate;
	return cards.find(
		(other) =>
			other.id !== card.id &&
			other.kind === card.kind &&
			other.status === "accepted" &&
			normalized(other.title) === title,
	)?.title;
}
// A captured event may already be underway. Coach suggestions must still
// be ahead of us or exactly at their start. All-day ends are exclusive.
export function expiresAt(card: Proposal) {
	if (
		card.status !== "pending" ||
		(card.kind !== "block" && card.kind !== "event")
	)
		return Infinity;
	const { startsAtMs, endsAtMs, startDate, endDate } = card.payload;
	const capture = card.from.area === "capture";
	if (typeof startsAtMs === "number") {
		if (capture && typeof endsAtMs === "number") return endsAtMs;
		return startsAtMs + 1;
	}
	if (typeof startDate !== "string") return 0;
	if (capture && typeof endDate === "string")
		return new Date(endDate + "T00:00").getTime();
	const day = new Date(startDate + "T00:00");
	return day.setDate(day.getDate() + 1);
}

const expired = (card: Proposal) => !(Date.now() < expiresAt(card));
const keepCard = (card: Proposal) =>
	card.from.area === "capture" || !expired(card);

function mergeCards(cards: Draft[], incoming: Waiting) {
	const all = new Map(cards.map((card) => [card.id, card]));
	for (const card of incoming.proposals) {
		const match = incoming.already?.find((item) => item.id === card.id);
		all.set(card.id, {
			...card,
			edit: all.get(card.id)?.edit,
			duplicate: match?.title,
			twice: match?.twice,
		});
	}
	return [...all.values()].filter(keepCard);
}

// The server names the earlier title, not its ID. Release only the first
// matching repeat when its last earlier source disappears. Keep unrelated
// warnings and any later copies blocked until their own turn.
function afterDecision(cards: Draft[], original: Draft, proposal: Proposal) {
	const title = normalized(original.title);
	const updated: Draft[] = cards.map((item) =>
		item.id === original.id ? proposal : item,
	);
	if (proposal.status === "accepted" && normalized(proposal.title) === title)
		return updated;
	let present = updated.some(
		(item) =>
			item.status === "accepted" &&
			item.kind === original.kind &&
			normalized(item.title) === title,
	);
	return updated.map((item) => {
		if (item.kind !== original.kind || item.status !== "pending") return item;
		if (!present && item.duplicate && normalized(item.duplicate) === title) {
			present = true;
			return { ...item, duplicate: undefined, twice: undefined };
		}
		if (normalized(item.title) === title) present = true;
		return item;
	});
}

type Workspace = {
	capture: string;
	coach: string;
	answer: string;
	cards: Draft[];
	later: string[];
	verbatim?: string;
	sending?: { mode: Mode; text: string };
	notice?: Mode;
	warning?: Mode;
	allowed?: Mode;
	reviewed: string;
	captureReply: string;
	coachReply: string;
	chatId: string | null;
	question: string;
	earlier: string[];
};
const blank: Workspace = {
	verbatim: undefined,
	notice: undefined,
	sending: undefined,
	warning: undefined,
	allowed: undefined,
	reviewed: "",
	captureReply: "",
	coachReply: "",
	capture: "",
	coach: "",
	answer: "",
	cards: [],
	later: [],
	chatId: null,
	question: "",
	earlier: [],
};

export type Task = { id: string; title: string; done: boolean };
type Screen =
	| "offline"
	| "email"
	| "code"
	| "name"
	| "waiting"
	| "today"
	| "retry";
type State = Workspace & {
	reminderWarning?: string;
	screen: Screen;
	busy: boolean;
	name: string;
	email: string;
	error: string;
	tasks: Task[];
};
export type Phone = {
	notice?(accept?: boolean): Promise<boolean>;
	owner?(): string | undefined;
	waiting?(): Promise<Waiting>;
	coachWaiting?(): Promise<Waiting>;
	flow?: ReturnType<typeof createFlow> & {
		whileCurrent?(check: () => boolean): ReturnType<typeof createFlow>;
	};
	resume?(): Promise<boolean | { name: string } | null>;
	request(email: string): Promise<void>;
	verify(email: string, code: string): Promise<boolean | { name: string }>;
	start(name: string): Promise<void>;
	today(): Promise<Task[]>;
	tick(id: string, done: boolean): Promise<void>;
	signOut(): Promise<void>;
};

const initial: State = {
	...blank,
	screen: "email",
	name: "",
	email: "",
	busy: false,
	error: "",
	tasks: [],
};

export function createSession(
	phone: Phone,
	storage?: (owner: string) => {
		read(): {
			compose?: Pick<
				Workspace,
				| "capture"
				| "coach"
				| "reviewed"
				| "question"
				| "coachReply"
				| "verbatim"
				| "earlier"
				| "chatId"
			>;
			edits?: Record<string, string>;
		};
		patch(values: Record<string, unknown>): void;
		clear(): void;
	},
	clearReminders?: ((keep?: boolean, leaving?: string) => Promise<void>) & {
		retry?(): Promise<void>;
		restore?(owner: string): Promise<void>;
	},
) {
	let consent = false;
	let reminderWarning = "";
	async function cleanup(action: () => Promise<void> | undefined) {
		try {
			await action();
			reminderWarning = "";
		} catch {
			reminderWarning =
				"This phone couldn’t clear all reminders. You may still get a check-in. We’ll try again the next time you open Tempo.";
		}
	}
	async function leave(keep = true) {
		consent = false;
		checking.clear();
		await cleanup(() => clearReminders?.(keep, owner));
	}
	async function needsNotice(mode: Mode) {
		if (!phone.notice || consent) return false;
		consent = await phone.notice();
		if (!consent) update({ notice: mode });
		return !consent;
	}
	let state = initial;
	let owner: string | undefined;
	let held:
		| {
				owner: string;
				capture: string;
				coach: string;
				edits: Map<string, string>;
		  }
		| undefined;
	const listeners = new Set<() => void>();
	function update(patch: Partial<State>) {
		state = { ...state, ...patch, reminderWarning };
		if (owner && storage && state.screen === "today") {
			const {
				capture,
				coach,
				reviewed,
				question,
				coachReply,
				verbatim,
				earlier,
				chatId,
			} = state;
			const edits = new Map(held?.edits);
			for (const card of state.cards) {
				if (card.edit !== undefined) edits.set(card.id, card.edit);
				else if (card.status !== "pending") edits.delete(card.id);
			}
			try {
				storage(owner).patch({
					compose: {
						capture,
						coach,
						reviewed,
						question,
						coachReply,
						verbatim,
						earlier,
						chatId,
					},
					edits: Object.fromEntries(edits),
				});
			} catch {
				state.error =
					"Keep Tempo open. We couldn’t save your draft on this phone.";
			}
		}
		for (const notify of listeners) notify();
	}
	async function handleFailure(error: unknown, message: string) {
		const code =
			error && typeof error === "object" && "code" in error ? error.code : null;
		if (code === "approval" || code === "session" || code === "expired")
			await leave();
		if (code === "approval") {
			owner = held = undefined;
			update({ ...initial, screen: "waiting" });
		} else if (code === "session" || code === "expired") {
			if (owner) {
				const edits = new Map(held?.edits);
				for (const card of state.cards)
					if (card.edit !== undefined) edits.set(card.id, card.edit);
				held = { owner, capture: state.capture, coach: state.coach, edits };
			}
			owner = undefined;
			update({ ...initial, error: "Please sign in again." });
		} else if (code === "invalid-code")
			update({ error: "That code didn’t work. Try again or ask for another." });
		else update({ error: message });
	}
	function timePassed() {
		update({
			cards: state.cards.filter(keepCard),
			error: "That time has passed. Choose another time.",
		});
	}
	async function run(action: () => Promise<void>, message: string) {
		if (state.busy) return;
		update({ busy: true, error: "" });
		try {
			await action();
		} catch (error) {
			await handleFailure(error, message);
		} finally {
			update({ busy: false, sending: undefined });
		}
	}
	async function load() {
		try {
			update({ screen: "today", tasks: await phone.today() });
		} catch (error) {
			update({ screen: "retry", tasks: [] });
			await handleFailure(error, "We couldn’t open Today. Try again.");
		}
	}
	async function enter(result: boolean | { name: string }) {
		owner = phone.owner?.();
		if (held?.owner !== owner || result === false) held = undefined;
		if (result === false) {
			await leave();
			update({ ...initial, screen: "waiting" });
			return;
		}
		if (result !== true) {
			update({ screen: "name", name: result.name });
			return;
		}
		if (owner && clearReminders?.restore) {
			if (reminderWarning) await cleanup(() => clearReminders.retry?.());
			if (!reminderWarning) {
				try {
					await clearReminders.restore(owner);
				} catch {
					reminderWarning =
						"This phone couldn’t restore your check-ins. We’ll try again the next time you open Tempo.";
				}
			}
		}
		if (owner && storage) {
			const { compose, edits } = storage(owner).read();
			if (compose) {
				update(compose);
				held = {
					owner,
					capture: compose.capture,
					coach: compose.coach,
					edits: new Map(Object.entries(edits ?? {})),
				};
			}
		}
		if (held) update({ capture: held.capture, coach: held.coach });
		await reload();
	}
	async function reload() {
		await load();
		if (state.screen !== "today") return;
		let failed = false;
		for (const area of ["capture", "coach"] as const) {
			if (area === "capture" ? !phone.waiting : !phone.coachWaiting) continue;
			try {
				const incoming =
					area === "capture"
						? await phone.waiting?.()
						: await phone.coachWaiting?.();
				if (!incoming) continue;
				const ids = new Set(incoming.proposals.map((card) => card.id));
				const retained = state.cards.filter(
					(card) =>
						card.from.area !== area ||
						card.status !== "pending" ||
						ids.has(card.id),
				);
				const cards = mergeCards(retained, incoming).map((card) =>
					card.status === "pending" &&
					card.edit === undefined &&
					held?.edits.has(card.id)
						? { ...card, edit: held.edits.get(card.id) }
						: card,
				);
				update({ cards });
			} catch (error) {
				failed = true;
				await handleFailure(
					error,
					"We couldn’t load your waiting cards. Reload Today to try again.",
				);
				if (state.screen !== "today") return;
			}
		}
		if (!failed) held = undefined;
	}
	const checking = new Set<string>();
	return {
		write(mode: Mode, text: string) {
			if (state.screen === "today" && state[mode] !== text)
				update({ [mode]: text, warning: undefined, allowed: undefined });
		},
		closeHelp(mode: Mode) {
			if (!state.busy && state.warning === mode) {
				update({
					warning: undefined,
					allowed: mode,
					answer: "",
					...(mode === "capture" ? { captureReply: "" } : { coachReply: "" }),
				});
			}
		},
		dismissNotice() {
			if (!state.busy) update({ notice: undefined, error: "" });
		},
		acceptNotice() {
			if (!state.notice || state.screen !== "today") return;
			return run(async () => {
				if (!(await phone.notice?.(true))) throw Error("notice");
				consent = true;
				update({ notice: undefined });
			}, "We couldn’t confirm your choice. Reload this page or try again.");
		},
		send(mode: Mode) {
			const flow = phone.flow;
			const original = state[mode];
			const text = original.trim();
			if (
				!flow ||
				state.screen !== "today" ||
				!text ||
				(mode === "capture" && state.reviewed === text)
			)
				return;
			return run(async () => {
				const risk = concern(text, mode === "coach" ? state.earlier : []);
				if (risk === "clear" || (risk === "maybe" && state.allowed !== mode)) {
					const answer = doseSentence("emergency", text);
					update({
						verbatim: undefined,
						answer,
						warning: risk === "maybe" ? mode : undefined,
						allowed: undefined,
						...(mode === "capture"
							? { captureReply: answer }
							: {
									coachReply: answer,
									question: text,
									earlier:
										risk === "clear"
											? [...state.earlier, text, answer].slice(-6)
											: state.earlier,
								}),
					});
					return;
				}
				update({
					warning: undefined,
					allowed: undefined,
					sending: { mode, text },
				});
				if (mode === "capture") {
					const kind = conversationDose(text);
					const fixed = kind && doseSentence(kind, text);
					if (fixed) {
						update({ answer: fixed, captureReply: fixed });
						// Only short, unambiguous missed-dose statements need no review.
						// Capture protects medicine sentences whole, including any errands.
						if (
							/^(?:i )?(?:missed|forgot)(?: to take)? (?:my )?(?:pills?|meds?|medicine|medication|dose)[.!?]*$/i.test(
								normalized(text),
							)
						)
							return;
					}
					if (await needsNotice(mode)) return;
					const result = await flow.split(text);
					const answer =
						fixed ||
						result.help ||
						(result.proposals.length
							? "Review each card before you save it."
							: "Try one thought at a time.");
					update({
						cards: mergeCards(state.cards, result),
						later: result.later,
						answer,
						captureReply: answer,
						reviewed: result.proposals.length ? text : "",
					});
					return;
				}
				const fixed = conversationRoute(text, state.earlier).own;
				if (!fixed && (await needsNotice(mode))) return;
				const result = fixed
					? null
					: await flow.ask({ text, cards: true, chatId: state.chatId });
				if (result && "error" in result) {
					if (String(result.code) === "first_words") {
						consent = false;
						update({ notice: mode });
						return;
					}
					throw Error();
				}
				const verbatim = fixed ?? result?.text ?? "";
				const answer = phoneReply(verbatim);
				update({
					verbatim,
					question: text,
					answer,
					coachReply: answer,
					coach: state.coach === original ? "" : state.coach,
					chatId: result?.chatId ?? state.chatId,
					earlier: [...state.earlier, text, answer].slice(-6),
					cards: mergeCards(state.cards, {
						proposals: result?.proposals ?? [],
					}),
				});
			}, "Check your connection. Your words are still here.");
		},
		edit(id: string, title: string) {
			if (!state.busy && state.screen === "today")
				update({
					cards: state.cards.map((card) =>
						card.id === id ? { ...card, edit: title } : card,
					),
				});
		},
		decide(id: string, action: "accept" | "reject" | "undo") {
			const flow = phone.flow;
			const card = state.cards.find((item) => item.id === id);
			if (
				!flow ||
				state.screen !== "today" ||
				!card ||
				card.status !== (action === "undo" ? "accepted" : "pending")
			)
				return;
			const area = card.from.area;
			if (area !== "capture" && area !== "coach") return;
			if (action === "accept" && expired(card)) return timePassed();
			const title = card.edit?.trim();
			if (
				action === "accept" &&
				((title !== undefined && !title) || duplicate(card, state.cards))
			)
				return;
			return run(async () => {
				if (action === "accept" && checking.has(id)) {
					const pending = await (area === "capture"
						? phone.waiting?.()
						: phone.coachWaiting?.());
					if (!pending) throw Error();
					if (
						!pending.proposals.some(
							(item) => item.id === id && item.status === "pending",
						)
					) {
						update({ cards: state.cards.filter((item) => item.id !== id) });
						await load();
						return;
					}
				}
				if (action === "accept") checking.add(id);
				const guarded =
					action === "accept"
						? flow.whileCurrent?.(() => !expired(card))
						: undefined;
				const decision =
					action === "accept"
						? await (guarded ?? flow)
								.accept(
									area,
									id,
									title ? { ...card.payload, title } : undefined,
								)
								.catch((error) => {
									if (error?.code === "conflict" && expired(card)) return null;
									throw error;
								})
						: await flow[action](area, id);
				if (!decision) return timePassed();
				const { proposal } = decision;
				if (proposal.id !== id) throw Error();
				checking.delete(id);
				const changed = afterDecision(state.cards, card, proposal);
				const recheck =
					phone.waiting &&
					state.cards.some(
						(item, index) =>
							item.duplicate && item.id !== id && !changed[index].duplicate,
					);
				update({
					cards: recheck
						? state.cards.map((item) => (item.id === id ? proposal : item))
						: changed,
				});
				if (action !== "reject" && card.kind === "task") await load();
				if (state.screen === "today" && recheck && phone.waiting) {
					const waiting = await phone.waiting();
					update({ cards: mergeCards(state.cards, waiting) });
				}
			}, "We couldn’t confirm that change. Reload Today to check.");
		},
		resume() {
			if (state.screen !== "email" && state.screen !== "offline") return;
			return run(async () => {
				update({ screen: "offline" });
				if (clearReminders?.retry)
					await cleanup(() => clearReminders.retry?.());
				const result = await phone.resume?.();
				if (result == null) {
					await leave();
					update(initial);
				} else await enter(result);
			}, "We couldn’t reconnect. Check your connection and try again.");
		},
		state: () => state,
		subscribe(notify: () => void) {
			listeners.add(notify);
			return () => {
				listeners.delete(notify);
			};
		},
		back() {
			if (!state.busy && state.screen === "code") update(initial);
		},
		request(email: string) {
			if (state.screen !== "email" && state.screen !== "code") return;
			return run(async () => {
				await phone.request(email.trim());
				update({ email: email.trim(), screen: "code" });
			}, "We couldn’t send a code. Check your email address and try again.");
		},
		verify(code: string) {
			if (state.screen !== "code") return;
			return run(async () => {
				const result = await phone.verify(state.email, code.trim());
				await enter(result);
			}, "We couldn’t sign you in. Check your connection and try again.");
		},
		rename(name: string) {
			if (!state.busy && state.screen === "name") update({ name, error: "" });
		},
		start() {
			if (state.screen !== "name" || !state.name.trim()) return;
			return run(async () => {
				await phone.start(state.name.trim());
				update({ name: "" });
				await enter(true);
			}, "We couldn’t confirm your name. Try again.");
		},
		refresh() {
			if (state.screen === "today" || state.screen === "retry")
				return run(reload, "Try again.");
		},
		tick(id: string, inList = false) {
			const row = state.tasks.find((task) => task.id === id);
			if (state.screen !== "today" || !row) return;
			return run(async () => {
				try {
					await phone.tick(id, !row.done);
					if (inList) {
						update({ tasks: await phone.today() });
						return;
					}
				} catch (error) {
					if (!inList) update({ screen: "retry", tasks: [] });
					throw error;
				}
				await load();
			}, "We couldn’t confirm the change. Reload to check.");
		},
		signOut(preserveDrafts = false) {
			return run(async () => {
				await leave(preserveDrafts);
				const leaving = owner;
				owner = held = undefined;
				if (leaving && !preserveDrafts) storage?.(leaving).clear();
				update({ ...blank, tasks: [], screen: "retry" });
				try {
					await phone.signOut();
					update(initial);
				} catch (error) {
					// The local session has already been removed before contacting the server.
					if (
						error &&
						typeof error === "object" &&
						"code" in error &&
						error.code === "unconfirmed"
					) {
						update({
							...initial,
							error:
								"Signed out on this phone. We couldn’t confirm sign-out with the server.",
						});
						return;
					}
					throw error;
				}
			}, "We couldn’t sign out. Try again.");
		},
	};
}
