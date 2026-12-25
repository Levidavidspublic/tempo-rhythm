// The local InsForge stand-in, for a link that stays up. It started as tests/e2e/flow-insforge.ts.
// Only sign-in is simulated. Every read, write, grant, function and row rule runs in the throwaway
// Postgres. Two things differ from the test fixture: sessions are saved, so they outlive a restart,
// and a call is refused by the database's own grants instead of a list of names in this file.
// People are the rows of auth.users. The first right code makes one, and the server's key makes one with a password.
import { randomInt } from "node:crypto";
import type { SQL } from "bun";
import { strict as assert } from "node:assert";

const ACCESS_MS = 12 * 3_600_000;
const REFRESH_MS = 30 * 86_400_000;
const CODE_MS = 10 * 60_000;
const MAX_TRIES = 5;
/** Codes kept for addresses that are not test accounts. The oldest go first. */
const MAX_OTHERS = 200;

export type Mail = { code: string; at: number; tries: number };

/** The address as the app writes it, or null. */
function addressIn(value: unknown) {
	const email = typeof value === "string" ? value.trim().toLowerCase() : "";
	return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

/** Sign-in codes for any address that asks. Nothing is ever sent. The test accounts are always listed. */
export function makeInbox(addresses: string[], now = Date.now) {
	const codes = new Map<string, Mail>();
	const live = (email: string) => {
		const mail = codes.get(email);
		return mail && now() - mail.at < CODE_MS && mail.tries < MAX_TRIES ? mail : null;
	};
	return {
		request(value: unknown) {
			const email = addressIn(value);
			if (!email) return;
			codes.delete(email); // A new code goes to the end of the line.
			const others = [...codes.keys()].filter((one) => !addresses.includes(one));
			for (const [i, one] of others.entries()) if (!live(one) || i <= others.length - MAX_OTHERS) codes.delete(one);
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
		/** The test accounts, then everyone else with a code that still works, newest first. */
		list: () => [
			...addresses.map((email) => ({ email, mail: live(email) })),
			...[...codes.keys()]
				.reverse()
				.filter((email) => !addresses.includes(email) && live(email))
				.map((email) => ({ email, mail: live(email) })),
		],
		/** The live code for one address, or null. Other addresses stay hidden. */
		mailFor: (email: string) => live(email),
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

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** The ids of DELETE /api/auth/users, or null when the body is not a list of them. */
export const idsIn = (body: Record<string, unknown>): string[] | null =>
	Array.isArray(body.userIds) && body.userIds.length > 0 && body.userIds.every((id) => typeof id === "string" && UUID.test(id)) ? body.userIds : null;

/**
 * Deletes people as InsForge does: the real rows of auth.users. It uses the role that owns Tempo's tables and nothing
 * stronger, so the cascade is really tried. The access walk uses it too. Gives the addresses that were there.
 */
export async function deletePeople(db: SQL, ids: string[]): Promise<string[]> {
	return db.begin(async (tx) => {
		await tx`set local role project_admin`;
		const gone: string[] = [];
		for (const id of ids) for (const { email } of await tx`delete from auth.users where id = ${id} returning email`) gone.push(email);
		return gone;
	});
}

type User = { id: string; email: string; email_verified: boolean };

export async function makeInsforge(db: SQL, inbox: Inbox, service: string, log: (line: string) => void) {
	// The app's own roles have no right to this schema.
	await db`create table if not exists link.sessions(token text primary key, kind text not null, login uuid not null, user_id uuid not null, expires_at timestamptz not null)`;
	await db`create table if not exists link.passwords(user_id uuid primary key references auth.users(id) on delete cascade, hash text not null)`;
	const publicUser = ({ id, email, email_verified }: User) => ({ id, email, emailVerified: email_verified });

	/** The person a right code belongs to. The code proves the email, and the first one makes the account. */
	async function proven(email: string): Promise<User> {
		const [made] = await db`insert into auth.users(email, email_verified) values(${email}, true) on conflict (email) do nothing returning id, email, email_verified`;
		if (made) return made;
		// Written only when it changes, so an account that is already proven stays exactly as it is.
		await db`update auth.users set email_verified = true where email = ${email} and not email_verified`;
		const [user] = await db`select id, email, email_verified from auth.users where email = ${email}`;
		return user;
	}
	/** Null when someone has this email already. The password is kept as a hash only. */
	async function withPassword(email: string, password: string): Promise<User | null> {
		const hash = await Bun.password.hash(password);
		return db.begin(async (tx) => {
			const [made] = await tx`insert into auth.users(email, email_verified) values(${email}, true) on conflict (email) do nothing returning id, email, email_verified`;
			if (made) await tx`insert into link.passwords values(${made.id}, ${hash})`;
			return made ?? null;
		});
	}
	async function byPassword(email: string, password: unknown): Promise<User | null> {
		if (typeof password !== "string" || !password) return null;
		const [row] = await db`select u.id, u.email, u.email_verified, p.hash from auth.users u join link.passwords p on p.user_id = u.id where u.email = ${email}`;
		return row && (await Bun.password.verify(password, row.hash)) ? row : null;
	}

	async function issue(kind: "access" | "refresh", login: string, userId: string) {
		const expires = Date.now() + (kind === "access" ? ACCESS_MS : REFRESH_MS);
		// The token's own id matters: an agent account's data opens only for a token that has one.
		const claims = { sub: userId, role: "authenticated", jti: crypto.randomUUID(), iat: Math.floor(Date.now() / 1000), exp: Math.floor(expires / 1000) };
		const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
		const token = `e30.${payload}.${crypto.randomUUID()}`;
		await db`insert into link.sessions values(${token}, ${kind}, ${login}, ${userId}, ${new Date(expires)})`;
		return token;
	}
	async function session(kind: "access" | "refresh", token: unknown) {
		if (typeof token !== "string" || !token) return null;
		const [row] = await db`select s.login, u.id, u.email, u.email_verified from link.sessions s join auth.users u on u.id = s.user_id
			where s.token = ${token} and s.kind = ${kind} and s.expires_at > now()`;
		if (!row) return null;
		// Only tokens that were issued here are in the table, so what this one says is true.
		return { user: row as User, login: row.login as string, claims: Buffer.from(token.split(".")[1]!, "base64url").toString() };
	}

	/** Answers one SDK call. `url` has no prefix: /api/auth/... or /api/database/... */
	return async function insforge(req: Request, url: URL): Promise<Response> {
		const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "cache-control": "no-store" } });
		try {
			const body = (await req.json().catch(() => null)) ?? {};
			const token = req.headers.get("authorization")?.slice(7) ?? "";
			const route = req.method + " " + url.pathname;
			if (route === "POST /api/auth/email/send-otp") {
				inbox.request(body.email);
				return json({ success: true });
			}
			// Making an account needs the server's own key, and makes one whose email counts as proven.
			if (route === "POST /api/auth/users") {
				if (token !== service || body.autoConfirm !== true) return json({}, 403);
				const email = addressIn(body.email);
				if (!email || typeof body.password !== "string" || !body.password) return json({}, 400);
				const user = await withPassword(email, body.password);
				return user ? json({ user: publicUser(user), accessToken: null }) : json({}, 409);
			}
			if (route === "DELETE /api/auth/users") {
				if (token !== service) return json({}, 403);
				const ids = idsIn(body);
				if (!ids) return json({}, 400);
				const gone = await deletePeople(db, ids);
				for (const id of ids) await db`delete from link.sessions where user_id = ${id} and not exists (select 1 from auth.users where id = ${id})`;
				return json({ message: "Users deleted successfully", deletedCount: gone.length });
			}
			if (route === "POST /api/auth/sessions") {
				const email = addressIn(body.email);
				let user: User | null = null;
				if (email && body.method === "otp") user = inbox.use(email, body.otp) ? await proven(email) : null;
				// The SDK's own password sign-in names no method.
				else if (email && (body.method === "password" || body.method === undefined)) user = await byPassword(email, body.password);
				if (!user) return json({}, 401);
				const login = crypto.randomUUID();
				return json({
					user: publicUser(user),
					accessToken: await issue("access", login, user.id),
					refreshToken: await issue("refresh", login, user.id),
				});
			}
			if (route === "POST /api/auth/refresh") {
				const refresh = body.refresh_token ?? body.refreshToken;
				const found = await session("refresh", refresh);
				if (!found) return json({ message: "signed out" }, 401);
				// The refresh token stays the same, so two tabs that refresh at once both keep their session.
				return json({ user: publicUser(found.user), accessToken: await issue("access", found.login, found.user.id), refreshToken: refresh });
			}
			const admin = token === service && url.pathname.startsWith("/api/database/rpc/");
			const found = admin ? null : await session("access", token);
			if (!admin && !found) return json({ message: "signed out" }, 401);
			if (found && url.pathname === "/api/auth/sessions/current" && req.method === "GET") return json({ user: publicUser(found.user) });
			if (found && (route === "POST /api/auth/logout" || route === "DELETE /api/auth/sessions/current")) {
				await db`delete from link.sessions where login = ${found.login}`;
				return json({ success: true });
			}
			const { sql, params } = toSql(url, req.method, body);
			const result = await db.begin(async (tx) => {
				if (found) {
					await tx`set local role authenticated`;
					await tx`select set_config('request.jwt.claim.sub', ${found.user.id}, true), set_config('request.jwt.claim.role', 'authenticated', true),
						set_config('request.jwt.claims', ${found.claims}, true)`;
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
