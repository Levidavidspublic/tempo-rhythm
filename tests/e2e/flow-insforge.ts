// Local-only transport for flow-local.ts. Auth is simulated, all database reads,
// writes, grants, RPCs and RLS run in the harness's disposable PostgreSQL.
import { randomInt } from "node:crypto";
import { SQL, serve } from "bun";
import { strict as assert } from "node:assert";
import { readable } from "../../packages/utils/src/tempo-schemas";

const serviceFunctions = new Set([
	"room",
	"connect_job",
	"connect_tokens",
	"connect_library",
	"connect_needs_you",
	"first_words",
	"ai_budget",
	"ai_key",
	"chat_thread",
	"chat_extras",
	"source_store",
	"source_context",
	"source_vector_search",
	"flow_access",
]);
const tables = new Set([...Object.keys(readable), "profiles", "account_gate"]);
const functions = new Set([
	"flow_ensure_profile",
	"flow_add_plan",
	"flow_save_linked",
	"flow_archive",
	"flow_connection_status",
	"flow_approvals",
	"flow_decide_approval",
	"flow_write_time_block",
	"write_time_block",
	"mark_notification_read",
	"mark_all_notifications_read",
	"has_complimentary_premium",
]);
function identifier(value: string) {
	assert(/^[a-z][a-z_0-9]*$/.test(value));
	return '"' + value + '"';
}

export async function fixture(
	cert: string,
	key: string,
	cluster = process.env.HOME + "/work/captain/pg-loop1-a",
	service?: string,
) {
	const db = new SQL({
		adapter: "postgres",
		path: cluster + "/.s.PGSQL.55432",
		database: "tempo_test",
		username: "postgres",
		max: 8,
	});
	const [config] = await db`show data_directory`;
	assert.equal(config.data_directory, cluster + "/data");
	const users = new Map<
		string,
		{ id: string; email: string; emailVerified: boolean }
	>();
	const sessions = new Map<string, string>();
	const inbox = new Map<string, string>();
	const errors: string[] = [];
	const executed = new Set<string>();
	const run = crypto.randomUUID();
	for (const name of ["a", "b", "pending", "admin", "target"]) {
		const id = crypto.randomUUID();
		const email = name + "-" + run + "@example.invalid";
		users.set(name, { id, email, emailVerified: true });
		await db`insert into auth.users(id,email,email_verified) values(${id},${email},true)`;
		if (name !== "pending" && name !== "target")
			await db`update public.account_gate set approval_status='approved' where user_id=${id}`;
		if (name === "admin")
			await db`update public.account_gate set role='admin' where user_id=${id}`;
		// They signed up with the statement, or were asked before. Without it a waiting account gets no code.
		await db`insert into public.age_statements(user_id,confirmed_at) values(${id},now())`;
		await db`delete from public.profiles where user_id=${id}`;
	}

	function issue(id: string) {
		const payload = Buffer.from(
			JSON.stringify({ sub: id, exp: Math.floor(Date.now() / 1000) + 3600 }),
		).toString("base64url");
		const token = "e30." + payload + "." + crypto.randomUUID();
		sessions.set(token, id);
		return token;
	}

	async function query(
		uid: string,
		url: URL,
		method: string,
		body: Record<string, unknown>,
		admin = false,
	) {
		const name = url.pathname.split("/").at(-1)!;
		const params: string[] = [];
		function bind(v: unknown) {
			params.push(typeof v === "string" ? v : JSON.stringify(v));
			return "$" + params.length;
		}
		let sql: string;
		if (url.pathname.startsWith("/api/database/rpc/")) {
			assert((admin ? serviceFunctions : functions).has(name));
			const args = Object.entries(body).map(
				([k, v]) =>
					identifier(k) +
					" => " +
					bind(v) +
					(typeof v === "object" ? "::text::jsonb" : ""),
			);
			sql =
				"select to_json(public." +
				identifier(name) +
				"(" +
				args.join(",") +
				")) as result";
		} else {
			assert(
				url.pathname.startsWith("/api/database/records/") && tables.has(name),
			);
			const table = "public." + identifier(name);
			const columns = (url.searchParams.get("select") ?? "")
				.split(",")
				.map(identifier)
				.join(",");
			const filters: string[] = [];
			for (const [k, v] of url.searchParams) {
				if (["select", "order", "limit"].includes(k)) continue;
				const field = identifier(k);
				if (v === "is.null") filters.push(field + " is null");
				else {
					assert(v.startsWith("eq.") || v.startsWith("gt."));
					filters.push(
						field + (v.startsWith("gt.") ? " > " : " = ") + bind(v.slice(3)),
					);
				}
			}
			const where = filters.length ? " where " + filters.join(" and ") : "";
			const keys = Object.keys(body).map(identifier).join(",");
			const values = () =>
				"(select " +
				keys +
				" from json_populate_record(null::" +
				table +
				"," +
				bind(body) +
				"::text::json))";
			let stmt: string;
			if (method === "GET") {
				stmt = "select " + columns + " from " + table + where;
				if (url.searchParams.has("order")) {
					assert.equal(url.searchParams.get("order"), "id.asc");
					stmt += " order by id";
				}
				if (url.searchParams.has("limit"))
					stmt += " limit " + bind(url.searchParams.get("limit"));
			} else if (method === "POST") {
				stmt =
					"insert into " +
					table +
					" (" +
					keys +
					") " +
					values() +
					" returning " +
					columns;
			} else {
				assert(method === "PATCH" && filters.length > 0);
				stmt =
					"update " +
					table +
					" set (" +
					keys +
					") = " +
					values() +
					where +
					" returning " +
					columns;
			}
			sql =
				"with rows as (" +
				stmt +
				") select coalesce(json_agg(rows),'[]'::json) as result from rows";
		}
		return db.begin(async (tx) => {
			if (admin) {
				await tx`set local role project_admin`;
				const [row] = await tx.unsafe(sql, params);
				return row.result;
			}
			await tx`set local role authenticated`;
			await tx`select set_config('request.jwt.claim.sub',${uid},true), set_config('request.jwt.claim.role','authenticated',true)`;
			const [row] = await tx.unsafe(sql, params);
			executed.add(name);
			return row.result;
		});
	}

	// The full shell requires two matching sessions. Only an existing approved
	// OTP session can obtain its local counterpart. No app cookies are injected by Playwright.
	const paired = new Map<string, string>();
	if (service)
		for (const { id } of users.values())
			await db`update account_gate set legacy_convex_id=${"local-" + id} where user_id=${id}`;
	const legacy = service
		? serve({
				hostname: "127.0.0.1",
				port: 47120,
				async fetch(req) {
					const path = new URL(req.url).pathname;
					if (
						path === "/pair" &&
						req.headers.get("host") === "localhost:47120"
					) {
						const token = req.headers
							.get("cookie")
							?.match(/(?:^|; )insforge_access_token=([^;]+)/)?.[1];
						const id = token && sessions.get(token);
						if (
							!id ||
							!(
								await db`select 1 from account_gate where user_id=${id} and approval_status='approved' and is_active is not false and deleted_at is null`
							).length
						)
							return new Response("Denied", { status: 403 });
						const iat = Math.floor(Date.now() / 1000);
						const jwt =
							"e30." +
							Buffer.from(
								JSON.stringify({ sub: id, iat, exp: iat + 3600 }),
							).toString("base64url") +
							"." +
							crypto.randomUUID();
						paired.set(jwt, token);
						const headers = new Headers({ "Cache-Control": "no-store" });
						for (const [k, v] of [
							["JWT", jwt],
							["RefreshToken", crypto.randomUUID()],
						])
							headers.append(
								"Set-Cookie",
								"__convexAuth" +
									k +
									"=" +
									v +
									"; HttpOnly; Path=/; SameSite=Strict",
							);
						return new Response("Local identity paired", { headers });
					}
					if (path !== "/api/query" || req.method !== "POST")
						return new Response(null, { status: 404 });
					const token = paired.get(
						req.headers.get("authorization")?.slice(7) ?? "",
					);
					const user =
						token &&
						[...users.values()].find((u) => u.id === sessions.get(token));
					const { path: query } = await req.json();
					if (
						!user ||
						!["auth:isAuthenticated", "users:getCurrentUser"].includes(query)
					)
						return new Response(null, { status: 403 });
					return Response.json({
						status: "success",
						value:
							query === "auth:isAuthenticated"
								? true
								: {
										...user,
										_id: "local-" + user.id,
										isActive: true,
										approvalStatus: "approved",
									},
					});
				},
			})
		: null;
	const server = serve({
		hostname: "127.0.0.1",
		port: 47119,
		tls: { cert, key },
		async fetch(req) {
			const url = new URL(req.url);
			const headers = {
				"Access-Control-Allow-Origin":
					service && req.headers.get("origin") === "http://localhost:3220"
						? "http://localhost:3220"
						: "http://localhost:3219",
				"Access-Control-Allow-Headers":
					req.headers.get("access-control-request-headers") ||
					"authorization,content-type",
				"Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
			};
			const json = (value: unknown, status = 200) =>
				Response.json(value, { headers, status });
			if (req.method === "OPTIONS")
				return new Response(null, { headers, status: 204 });
			try {
				const body = await req.json().catch(() => ({}));
				if (url.pathname === "/api/auth/email/send-otp") {
					inbox.set(body.email, String(randomInt(1000000)).padStart(6, "0"));
					return json({ success: true });
				}
				if (url.pathname === "/api/auth/sessions" && req.method === "POST") {
					const user = [...users.values()].find((u) => u.email === body.email);
					if (
						!user ||
						body.method !== "otp" ||
						!inbox.has(body.email) ||
						body.otp !== inbox.get(body.email)
					)
						return json({}, 401);
					inbox.delete(body.email);
					return json({
						user,
						accessToken: issue(user.id),
						refreshToken: crypto.randomUUID(),
					});
				}
				const token = req.headers.get("authorization")?.slice(7) ?? "";
				if (
					service &&
					token === service &&
					url.pathname.startsWith("/api/database/rpc/") &&
					req.method === "POST"
				)
					return json(await query("", url, req.method, body, true));
				const user = [...users.values()].find(
					(u) => u.id === sessions.get(token),
				);
				if (!user) return json({ message: "signed out" }, 401);
				if (url.pathname === "/api/auth/sessions/current") {
					if (req.method === "DELETE") sessions.delete(token);
					return json({ user });
				}
				if (url.pathname === "/api/auth/logout") {
					sessions.delete(token);
					return json({ success: true });
				}
				const result = await query(user.id, url, req.method, body);
				return json(
					req.headers.get("accept")?.includes("vnd.pgrst.object")
						? result[0]
						: result,
				);
			} catch (error) {
				const message =
					req.method +
					" " +
					url.pathname +
					" " +
					(service ? (error as Error).name : String(error));
				errors.push(message);
				console.error(message);
				return json({ message: "fixture database error" }, 400);
			}
		},
	});
	return {
		inbox,
		users,
		issue,
		errors,
		executed,
		functions,
		// RoomComposer sends chat only. A local rule makes real mentions need a decision.
		async requireApproval(uid: string, room: string) {
			assert(service);
			const [row] =
				await db`select public.room(${uid},'rule_add',${JSON.stringify({ room, from_handle: "*", to_handle: "coach", verbs: ["chat"], needs_approval: true })}::text::jsonb) as result`;
			assert(row.result.ok);
		},
		async close() {
			legacy?.stop(true);
			server.stop(true);
			await db.close();
		},
	};
}
