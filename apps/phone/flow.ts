import { VERSION } from "../web/lib/first-words";
import {
	createFlow,
	fail,
	failureCodes,
	type Waiting,
	type Session,
	type FailureCode,
	type Send,
} from "../../packages/core";

// createFlow maps thrown transport errors to unavailable. Return guard failures
// as normal error responses so the session can distinguish reauthentication.
const refuse = (error: FailureCode) => ({
	ok: false,
	json: async () => ({ error }),
});

export function phoneFlow(
	current: () => Session,
	authorization: () => string | undefined,
	native: boolean,
	web: string,
	renew?: () => Promise<boolean>,
) {
	const guarded =
		(stillCurrent?: () => boolean): Send =>
		async (path, init) => {
			const original = current();
			const owner =
				original.status === "approved" ? original.account.user.id : undefined;
			async function send(retry: boolean): ReturnType<Send> {
				const session = current();
				if (
					session.status !== "approved" ||
					!session.account.profile?.onboardedAt
				)
					return refuse("approval");
				if (owner !== session.account.user.id) return refuse("session");
				if (stillCurrent && !stillCurrent()) return refuse("conflict");
				const bearer = authorization();
				if (!bearer?.startsWith("Bearer ")) return refuse("session");
				const headers = new Headers(init.headers);
				if (native)
					headers.set(
						"Cookie",
						"insforge_access_token=" + encodeURIComponent(bearer.slice(7)),
					);
				else headers.set("Authorization", bearer);
				const controller = new AbortController();
				const timer = setTimeout(() => controller.abort(), 45000);
				try {
					const response = await fetch((native ? web : "") + path, {
						...init,
						headers,
						signal: controller.signal,
						credentials: "omit",
						redirect: "error",
					});
					const body = await response.json().catch(() => null);
					if (current() !== session || bearer !== authorization())
						return fail("session");
					// Only a refusal at the authentication gate is safe to replay. Never
					// replay a timeout, lost response, business error or ambiguous write.
					if (
						response.status === 401 ||
						(response.status === 403 &&
							(!body?.error || body.error === "session"))
					) {
						if (retry && renew && (await renew())) return send(false);
						return refuse(
							current().status === "restricted" ? "approval" : "session",
						);
					}
					return { ok: response.ok, json: async () => body };
				} finally {
					clearTimeout(timer);
				}
			}
			return send(true);
		};
	const transport = guarded();
	const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	return {
		...createFlow(transport, zone),
		async notice(accept = false) {
			const session = current();
			if (session.status !== "approved") return fail("session");
			const owner = session.account.user.id;
			const response = await transport("/api/flow/coach", {
				method: "POST",
				headers: { "content-type": "application/json", "x-tempo-session": "1" },
				body: JSON.stringify({
					op: accept ? "accept_first_words" : "first_words",
					owner,
					version: VERSION,
				}),
			});
			const data = (await response.json()) as {
				owner?: string;
				version?: string;
				allowed?: boolean;
				error?: unknown;
			} | null;
			if (!response.ok)
				return fail(
					failureCodes.find((code) => data?.error === code) ?? "unavailable",
				);
			if (
				data?.owner !== owner ||
				data.version !== VERSION ||
				typeof data.allowed !== "boolean"
			)
				throw Error("notice");
			return data.allowed;
		},
		async reach<T>(
			op: "settings" | "remind",
			input: Record<string, unknown> = {},
		): Promise<T> {
			const response = await transport("/api/flow/reach", {
				method: "POST",
				headers: { "content-type": "application/json", "x-tempo-session": "1" },
				body: JSON.stringify({ op, ...input }),
			});
			if (!response.ok) {
				const data = (await response.json()) as { error?: unknown } | null;
				return fail(
					failureCodes.find((code) => data?.error === code) ?? "unavailable",
				);
			}
			return (await response.json()) as T;
		},
		// Check this decision again after renewal, without sharing state across requests.
		whileCurrent: (check: () => boolean) => createFlow(guarded(check), zone),
		async coachWaiting(): Promise<Waiting> {
			// Core waiting() lists Capture only. Coach uses the shared proposals operation.
			const response = await transport("/api/flow/coach", {
				method: "POST",
				headers: { "content-type": "application/json", "x-tempo-session": "1" },
				body: JSON.stringify({
					op: "proposals.list",
					status: "pending",
					from: { area: "coach" },
				}),
			});
			const data = (await response.json()) as
				| (Waiting & { error?: unknown })
				| null;
			if (!response.ok)
				return fail(
					failureCodes.find((code) => data?.error === code) ?? "unavailable",
				);
			if (!Array.isArray(data?.proposals)) return fail("unavailable");
			return {
				proposals: data.proposals.filter(
					(card) =>
						card.status === "pending" &&
						card.from?.area === "coach" &&
						!card.from.id?.startsWith("today:"),
				),
			};
		},
	};
}
