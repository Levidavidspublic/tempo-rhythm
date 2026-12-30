import { createClient } from "@insforge/sdk";
import { signIn, tasksFor, todayThree, type Task } from "../../packages/core";
import {
	createTempoBackend,
	type Session,
} from "../../packages/utils/src/tempo-backend";
import { vault, type Vault } from "./vault";
import { phoneFlow } from "./flow";

// The device supplies a local address, never an account ID or a service credential.
export function connect(
	baseUrl: string,
	store: Vault | undefined = vault,
	web = "",
) {
	const sdk = createClient({
		isServerMode: !!store,
		baseUrl,
		retryCount: 0,
		auth: { detectOAuthCallback: false },
		fetch: Object.assign(
			(url: Parameters<typeof fetch>[0], init?: RequestInit) =>
				fetch(url, {
					...init,
					credentials: store ? "omit" : "same-origin",
					redirect: "error",
				}),
			fetch,
		),
	});
	// SDK 1.5.2 mobile responses need an explicit access token for getCurrentUser.
	// Persist only after the backend has verified the address and current user.
	let pending: string | undefined;
	const backend = createTempoBackend({
		database: sdk.database,
		getHttpClient: () => sdk.getHttpClient(),
		auth: {
			signInWithOtp: (input) => sdk.auth.signInWithOtp(input),
			getCurrentUser: () => sdk.auth.getCurrentUser(),
			signOut: () => sdk.auth.signOut(),
			async verifyOtp(input) {
				const result = await sdk.auth.verifyOtp(input);
				// A transport failure is not a rejected code. Let the backend map it to unavailable.
				if (result.error?.statusCode === 0) throw result.error;
				if (store && result.data?.accessToken) {
					sdk.setAccessToken(result.data.accessToken);
					pending = result.data.refreshToken;
				}
				return result;
			},
		},
	});
	const auth = signIn({
		async requestInsforgeOtp(email) {
			await backend.requestCode(email);
			return { status: "requested" };
		},
		async verifyInsforgeOtp(email, code) {
			await backend.verifyCode(email, code);
			return { status: "verified" };
		},
	});
	let active: Session = { status: "signedOut" };
	let shown: Task[] = [];
	let previousDay = "";
	async function open() {
		active = await backend.restore();
		if (active.status === "signedOut") throw Error();
		if (active.status === "restricted") return false;
		const profile = active.account.profile;
		return profile?.onboardedAt ? true : { name: profile?.name ?? "" };
	}
	async function resume() {
		const refreshToken = await store?.read();
		if (!store) {
			if (
				typeof window === "undefined" ||
				!localStorage.getItem("tempo.signedIn")
			)
				return null;
			const { data, error } = await sdk.auth.refreshSession();
			if (error && [400, 401, 403].includes(error.statusCode)) {
				localStorage.removeItem("tempo.signedIn");
				return null;
			}
			if (!data?.accessToken || error) throw Error();
			return open();
		}
		if (!refreshToken) return null;
		const { data, error } = await sdk.auth.refreshSession({ refreshToken });
		if (error && [400, 401, 403].includes(error.statusCode)) {
			await store.clear();
			return null;
		}
		if (!data?.accessToken || error) throw Error();
		if (data.refreshToken) await store.write(data.refreshToken);
		sdk.setAccessToken(data.accessToken);
		return open();
	}
	const owner = () =>
		active.status === "approved" ? active.account.user.id : undefined;
	async function renew() {
		const id = owner();
		if (!store || !id) return false;
		const result = await resume();
		if (result === false) return false;
		if (result !== true || owner() !== id) {
			active = { status: "signedOut" };
			shown = [];
			await store.clear();
			return false;
		}
		return true;
	}
	const flow = phoneFlow(
		() => active,
		() => sdk.getHttpClient().getHeaders().Authorization,
		!!store,
		web,
		renew,
	);
	// Only retry a definite authentication refusal. An unconfirmed write
	// (including a lost response) must be reconciled by reloading Today.
	async function withRenewal<T>(action: () => Promise<T>): Promise<T> {
		try {
			return await action();
		} catch (error) {
			if (
				!error ||
				typeof error !== "object" ||
				!("code" in error) ||
				(error.code !== "session" && error.code !== "expired")
			)
				throw error;
			if (await renew()) return action();
			if (active.status === "restricted") throw { code: "approval" };
			throw error;
		}
	}
	async function today() {
		if (active.status !== "approved" || !active.account.profile?.onboardedAt)
			throw Error();
		const {
			client,
			account: {
				user: { id },
			},
		} = active;
		const [prefs, plans, tasks] = await Promise.all([
			client.list(id, "user_preferences"),
			client.list(id, "day_plans"),
			tasksFor(active).list(),
		]);
		const formatter = new Intl.DateTimeFormat("sv-SE", {
			timeZone: prefs[0]?.timeZone,
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
		});
		const date = (ms: number) => formatter.format(ms);
		const day = date(Date.now());
		const plan = plans.find((item) => item.localDate === day);
		shown = todayThree({
			tasks,
			day,
			date,
			top: plan?.topTaskIds ?? [],
			kept: day === previousDay ? shown.map((item) => item._id) : [],
		});
		previousDay = day;
		return shown.map(({ _id, title, status }) => ({
			id: _id,
			title,
			done: status === "done",
		}));
	}
	return {
		owner,
		flow,
		notice: flow.notice,
		resume,
		current: () => active,
		withRenewal,
		waiting: () => flow.waiting(),
		coachWaiting: () => flow.coachWaiting(),
		async request(email: string) {
			await auth.requestCode(email);
		},
		async verify(email: string, code: string) {
			shown = [];
			pending = undefined;
			await auth.verifyCode(email, code);
			if (!store && typeof window !== "undefined")
				localStorage.setItem("tempo.signedIn", "1");
			if (store) {
				if (!pending) throw Error();
				await store.write(pending);
				pending = undefined;
			}
			return open();
		},
		async start(name: string) {
			if (active.status !== "approved" || !name.trim()) throw Error();
			const { client, account } = active;
			const profile = await client.updateProfile(account.user.id, {
				name: name.trim(),
				onboardedAt: Date.now(),
			});
			if (!profile.onboardedAt) throw Error();
			active = { ...active, account: { ...account, profile } };
		},
		today: () => withRenewal(today),
		async tick(id: string, done: boolean) {
			const row = shown.find((task) => task._id === id);
			if (!row || (row.status === "done") === done) throw Error();
			await withRenewal(() => tasksFor(active).tick(row, Date.now()));
		},
		async signOut() {
			active = { status: "signedOut" };
			shown = [];
			await store?.clear();
			if (!store && typeof window !== "undefined")
				localStorage.removeItem("tempo.signedIn");
			await backend.signOut();
		},
	};
}
