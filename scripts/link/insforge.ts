// The local InsForge stand-in, for a link that stays up. It started as tests/e2e/flow-insforge.ts.
// Only sign-in is simulated. Every read, write, grant, function and row rule runs in the throwaway
// Postgres. Two things differ from the test fixture: sessions are saved, so they outlive a restart,
// and a call is refused by the database's own grants instead of a list of names in this file.
import { randomInt } from "node:crypto";
import type { SQL } from "bun";
import { strict as assert } from "node:assert";
import type { Account } from "./database";

const ACCESS_MS = 12 * 3_600_000;
const REFRESH_MS = 30 * 86_400_000;
const CODE_MS = 10 * 60_000;
const MAX_TRIES = 5;

export type Mail = { code: string; at: number; tries: number };

/** Sign-in codes for the test accounts only. Nothing is ever sent, and other addresses are not kept. */
export function makeInbox(addresses: string[], now = Date.now) {
	const codes = new Map<string, Mail>();
	const live = (email: string) => {
		const mail = codes.get(email);
		return mail && now() - mail.at < CODE_MS && mail.tries < MAX_TRIES ? mail : null;
	};
	return {
		request(email: unknown) {
			if (typeof email !== "string" || !addresses.includes(email)) return;
			codes.set(email, { code: String(randomInt(1_000_000)).padStart(6, "0"), at: now(), tries: 0 });
		},
		/** True once for the right code. */
		use(email: string, code: unknown) {
			const mail = live(email);
			if (!mail) return false;
			if (mail.code !== code) {
				mail.tries++;
				return false;
			}
			codes.delete(email);
			return true;
		},
		list: () => addresses.map((email) => ({ email, mail: live(email) })),
	};
}
export type Inbox = ReturnType<typeof makeInbox>;

function identifier(value: string) {
	assert(/^[a-z][a-z_0-9]*$/.test(value));
	return '"' + value + '"';
}

/** One SDK call as SQL. Names are checked, and every value is a parameter. */
export function toSql(url: URL, method: string, body: Record<string, unknown>) {
	const name = identifier(url.pathname.split("/").at(-1)!);
	const params: string[] = [];
	const bind = (value: unknown) => {
		params.push(typeof value === "string" ? value : JSON.stringify(value));
		return "$" + params.length;
	};
	if (url.pathname.startsWith("/api/database/rpc/")) {
		assert(method === "POST");
		const args = Object.entries(body).map(
			([key, value]) => `${identifier(key)} => ${bind(value)}${typeof value === "object" ? "::text::jsonb" : ""}`,
		);
		return { sql: `select to_json(public.${name}(${args.join(",")})) as result`, params };
	}
	assert(url.pathname.startsWith("/api/database/records/"));
	const table = "public." + name;
	const columns = (url.searchParams.get("select") ?? "").split(",").map(identifier).join(",");
	const filters: string[] = [];
	for (const [key, value] of url.searchParams) {
		if (["select", "order", "limit"].includes(key)) continue;
		const field = identifier(key);
		if (value === "is.null") filters.push(field + " is null");
		else {
			assert(value.startsWith("eq.") || value.startsWith("gt."));
			filters.push(`${field} ${value.startsWith("gt.") ? ">" : "="} ${bind(value.slice(3))}`);
		}
	}
	const where = filters.length ? " where " + filters.join(" and ") : "";
	const keys = Object.keys(body).map(identifier).join(",");
	const values = () => `(select ${keys} from json_populate_record(null::${table},${bind(body)}::text::json))`;
	let statement: string;
	if (method === "GET") {
		statement = `select ${columns} from ${table}${where}`;
		if (url.searchParams.has("order")) {
			assert.equal(url.searchParams.get("order"), "id.asc");
			statement += " order by id";
		}
		if (url.searchParams.has("limit")) statement += " limit " + bind(url.searchParams.get("limit"));
	} else if (method === "POST") statement = `insert into ${table} (${keys}) ${values()} returning ${columns}`;
	else {
		assert(method === "PATCH" && filters.length > 0);
		statement = `update ${table} set (${keys}) = ${values()}${where} returning ${columns}`;
	}
	return { sql: `with rows as (${statement}) select coalesce(json_agg(rows),'[]'::json) as result from rows`, params };
}

export async function makeInsforge(db: SQL, inbox: Inbox, service: string, log: (line: string) => void) {
	const accounts = (await db`select id, email from auth.users`) as Account[];
	await db`create table if not exists link.sessions(token text primary key, kind text not null, login uuid not null, user_id uuid not null, expires_at timestamptz not null)`;
	const publicUser = ({ id, email }: Account) => ({ id, email, emailVerified: true });

	async function issue(kind: "access" | "refresh", login: string, userId: string) {
		const expires = Date.now() + (kind === "access" ? ACCESS_MS : REFRESH_MS);
		const payload = Buffer.from(JSON.stringify({ sub: userId, exp: Math.floor(expires / 1000) })).toString("base64url");
		const token = `e30.${payload}.${crypto.randomUUID()}`;
		await db`insert into link.sessions values(${token}, ${kind}, ${login}, ${userId}, ${new Date(expires)})`;
		return token;
	}
	async function session(kind: "access" | "refresh", token: unknown) {
		if (typeof token !== "string" || !token) return null;
		const [row] = await db`select login, user_id from link.sessions where token = ${token} and kind = ${kind} and expires_at > now()`;
		const account = row && accounts.find((a) => a.id === row.user_id);
		return account ? { account, login: row.login as string } : null;
	}

	/** Answers one SDK call. `url` has no prefix: /api/auth/... or /api/database/... */
	return async function insforge(req: Request, url: URL): Promise<Response> {
		const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "cache-control": "no-store" } });
		try {
			const body = await req.json().catch(() => ({}));
			const route = req.method + " " + url.pathname;
			if (route === "POST /api/auth/email/send-otp") {
				inbox.request(body.email);
				return json({ success: true });
			}
			if (route === "POST /api/auth/sessions") {
				const account = accounts.find((a) => a.email === body.email);
				if (!account || body.method !== "otp" || !inbox.use(account.email, body.otp)) return json({}, 401);
				const login = crypto.randomUUID();
				return json({
					user: publicUser(account),
					accessToken: await issue("access", login, account.id),
					refreshToken: await issue("refresh", login, account.id),
				});
			}
			if (route === "POST /api/auth/refresh") {
				const token = body.refresh_token ?? body.refreshToken;
				const found = await session("refresh", token);
				if (!found) return json({ message: "signed out" }, 401);
				// The refresh token stays the same, so two tabs that refresh at once both keep their session.
				return json({ user: publicUser(found.account), accessToken: await issue("access", found.login, found.account.id), refreshToken: token });
			}
			const token = req.headers.get("authorization")?.slice(7) ?? "";
			const admin = token === service && url.pathname.startsWith("/api/database/rpc/");
			const found = admin ? null : await session("access", token);
			if (!admin && !found) return json({ message: "signed out" }, 401);
			if (found && url.pathname === "/api/auth/sessions/current" && req.method === "GET") return json({ user: publicUser(found.account) });
			if (found && (route === "POST /api/auth/logout" || route === "DELETE /api/auth/sessions/current")) {
				await db`delete from link.sessions where login = ${found.login}`;
				return json({ success: true });
			}
			const { sql, params } = toSql(url, req.method, body);
			const result = await db.begin(async (tx) => {
				if (found) {
					await tx`set local role authenticated`;
					await tx`select set_config('request.jwt.claim.sub', ${found.account.id}, true), set_config('request.jwt.claim.role', 'authenticated', true)`;
				} else await tx`set local role project_admin`;
				const [row] = await tx.unsafe(sql, params);
				return row.result;
			});
			return json(req.headers.get("accept")?.includes("vnd.pgrst.object") ? result[0] : result);
		} catch (error) {
			// The kind of error only. A message can hold saved text.
			log(`database call failed: ${req.method} ${url.pathname} ${(error as Error).name}`);
			return json({ message: "local database error" }, 400);
		}
	};
}
