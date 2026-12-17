// Local-only transport for flow-local.ts. Auth is simulated, all database reads,
// writes, grants, RPCs and RLS run in the harness's disposable PostgreSQL.
import { SQL, serve } from "bun";
import { strict as assert } from "node:assert";
import { readable } from "../../packages/utils/src/tempo-schemas";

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

export async function fixture(cert: string, key: string) {
	const cluster = process.env.HOME + "/work/captain/pg-loop1-a";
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
	const sent = new Set<string>();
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
	) {
		const name = url.pathname.split("/").at(-1)!;
		const params: string[] = [];
		function bind(v: unknown) {
			params.push(typeof v === "string" ? v : JSON.stringify(v));
			return "$" + params.length;
		}
		let sql: string;
		if (url.pathname.startsWith("/api/database/rpc/")) {
			assert(functions.has(name));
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
			await tx`set local role authenticated`;
			await tx`select set_config('request.jwt.claim.sub',${uid},true), set_config('request.jwt.claim.role','authenticated',true)`;
			const [row] = await tx.unsafe(sql, params);
			executed.add(name);
			return row.result;
		});
	}

	const server = serve({
		hostname: "127.0.0.1",
		port: 47119,
		tls: { cert, key },
		async fetch(req) {
			const url = new URL(req.url);
			const headers = {
				"Access-Control-Allow-Origin": "http://localhost:3219",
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
					sent.add(body.email);
					return json({ success: true });
				}
				if (url.pathname === "/api/auth/sessions" && req.method === "POST") {
					const user = [...users.values()].find((u) => u.email === body.email);
					if (!user || body.otp !== "012345" || !sent.delete(body.email))
						return json({}, 401);
					return json({
						user,
						accessToken: issue(user.id),
						refreshToken: crypto.randomUUID(),
					});
				}
				const token = req.headers.get("authorization")?.slice(7) ?? "";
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
				const message = req.method + " " + url.pathname + " " + String(error);
				errors.push(message);
				console.error(message);
				return json({ message: "fixture database error" }, 400);
			}
		},
	});
	return {
		users,
		issue,
		errors,
		executed,
		functions,
		async close() {
			server.stop(true);
			await db.close();
		},
	};
}
