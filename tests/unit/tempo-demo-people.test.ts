// Demo people seed: local Postgres only, three invented accounts, safe to run twice.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { SQL } from "bun";
import { backlinksFor, findWikiLinks } from "../../packages/utils/src/wiki-links";

const tree = resolve(import.meta.dir, "../..");
const PG_BIN = process.env.PG_BIN ?? "/usr/lib/postgresql/16/bin";
// Other worktrees can run the same suite. Never stop or reset a neighbour's cluster.
const DIR = mkdtempSync(join(tmpdir(), "tempo-demo-people-"));
const probe = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() });
const PORT = probe.port;
probe.stop(true);
const DB = "tempo_demo";
const SCRIPT = join(tree, "scripts/demo-people.ts");
const LOCAL = `postgres://postgres@127.0.0.1:${PORT}/${DB}`;
const EMAILS = {
	new: "demo-new@example.invalid",
	busy: "demo-busy@example.invalid",
	admin: "demo-admin@example.invalid",
} as const;

const KEY_NAMES = [
	"INSFORGE_API_KEY",
	"INSFORGE_URL",
	"NEXT_PUBLIC_INSFORGE_URL",
	"NEXT_PUBLIC_INSFORGE_ANON_KEY",
	"VERCEL",
	"VERCEL_ENV",
	"VERCEL_URL",
	"CONVEX_DEPLOY_KEY",
	"CONVEX_DEPLOYMENT",
] as const;

function pg(tool: string, ...args: string[]) {
	return Bun.spawnSync([join(PG_BIN, tool), ...args], {
		env: { PATH: process.env.PATH, LC_ALL: "C" },
		stdout: "pipe",
		stderr: "pipe",
	});
}

function psql(database: string, args: string[]) {
	const result = Bun.spawnSync(
		[join(PG_BIN, "psql"), "-X", "-w", "-h", "127.0.0.1", "-p", String(PORT), "-U", "postgres", "-d", database, "-v", "ON_ERROR_STOP=1", ...args],
		{ env: { PATH: process.env.PATH, LC_ALL: "C" }, stdout: "pipe", stderr: "pipe" },
	);
	if (result.exitCode !== 0) throw Error(new TextDecoder().decode(result.stderr) || new TextDecoder().decode(result.stdout));
	return new TextDecoder().decode(result.stdout);
}

function stopPostgres() {
	if (existsSync(join(DIR, "data/PG_VERSION"))) pg("pg_ctl", "-D", join(DIR, "data"), "-m", "fast", "-w", "stop");
}

async function startPostgres() {
	const data = join(DIR, "data");
	const init = pg("initdb", "-D", data, "-U", "postgres", "-A", "trust", "--locale=C", "-E", "UTF8");
	if (init.exitCode !== 0) throw Error("initdb failed");
	const start = pg("pg_ctl", "-D", data, "-l", join(DIR, "pg.log"), "-o", `-h 127.0.0.1 -p ${PORT} -k ${DIR}`, "-w", "start");
	if (start.exitCode !== 0) throw Error(`Postgres did not start on ${PORT}`);
	psql("postgres", ["-c", `DROP DATABASE IF EXISTS ${DB}`]);
	psql("postgres", ["-c", `CREATE DATABASE ${DB}`]);
	psql(DB, ["-1", "-f", join(tree, "scripts/insforge-local/stub.sql")]);
	const migrations = readdirSync(join(tree, "insforge/migrations"))
		.filter((name) => name.endsWith(".sql"))
		.sort();
	for (const name of migrations) {
		psql(DB, ["-1", "-c", "SET ROLE project_admin", "-f", join(tree, "insforge/migrations", name)]);
	}
}

function cleanEnv(extra: Record<string, string> = {}) {
	const env: Record<string, string> = { PATH: process.env.PATH ?? "", LC_ALL: "C", HOME: process.env.HOME ?? "/tmp" };
	for (const name of KEY_NAMES) delete env[name];
	return { ...env, ...extra };
}

function runSeed(args: string[], extra: Record<string, string> = {}) {
	return Bun.spawnSync(["bun", SCRIPT, ...args], {
		cwd: tree,
		env: cleanEnv(extra),
		stdout: "pipe",
		stderr: "pipe",
	});
}

function textOf(result: { stdout: Uint8Array; stderr: Uint8Array }) {
	return `${new TextDecoder().decode(result.stdout)}${new TextDecoder().decode(result.stderr)}`.trim();
}

function connect() {
	return new SQL({ adapter: "postgres", hostname: "127.0.0.1", port: PORT, username: "postgres", database: DB, max: 1 });
}

async function counts(db: SQL) {
	const people = await db`
		select u.email, g.approval_status, g.role,
			(select count(*)::int from public.tasks t where t.user_id = u.id and t.deleted_at is null) as tasks,
			(select count(*)::int from public.notes n where n.user_id = u.id and n.deleted_at is null) as pages,
			(select count(*)::int from public.calendar_events e where e.user_id = u.id and e.deleted_at is null) as events,
			(select count(*)::int from public.time_blocks b where b.user_id = u.id and b.deleted_at is null) as blocks,
			(select count(*)::int from public.memories m where m.user_id = u.id and m.deleted_at is null) as memories,
			(select count(*)::int from public.conversations c where c.user_id = u.id and c.deleted_at is null) as chats,
			(select count(*)::int from public.harness_runs j where j.user_id = u.id) as jobs
		from auth.users u
		join public.account_gate g on g.user_id = u.id
		where u.email in (${EMAILS.new}, ${EMAILS.busy}, ${EMAILS.admin})
		order by u.email`;
	return people as {
		email: string;
		approval_status: string;
		role: string;
		tasks: number;
		pages: number;
		events: number;
		blocks: number;
		memories: number;
		chats: number;
		jobs: number;
	}[];
}

async function asPerson(db: SQL, email: string) {
	const [row] = await db`select id from auth.users where email = ${email}`;
	await db`select set_config('request.jwt.claims', ${JSON.stringify({ sub: row.id, role: "authenticated" })}, false)`;
	await db`set role authenticated`;
}

async function resetRole(db: SQL) {
	await db`reset role`;
	await db`select set_config('request.jwt.claims', '', false)`;
}

beforeAll(async () => {
	await startPostgres();
}, 120_000);

afterAll(() => {
	stopPostgres();
});

describe("demo people refusals", () => {
	test("a remote host exits 2 and runs no query", async () => {
		const db = connect();
		try {
			const before = await db`select count(*)::int as n from auth.users`;
			const result = runSeed(["--db", "postgres://postgres@8.8.8.8/tempo_demo"]);
			expect(result.exitCode).toBe(2);
			expect(textOf(result).split("\n")).toHaveLength(1);
			const after = await db`select count(*)::int as n from auth.users`;
			expect(after[0].n).toBe(before[0].n);
		} finally {
			await db.close();
		}
	});

	test("a hosted-looking database name exits 2 and runs no query", async () => {
		const db = connect();
		try {
			const before = await db`select count(*)::int as n from auth.users`;
			const result = runSeed(["--db", `postgres://postgres@127.0.0.1:${PORT}/insforge_prod`]);
			expect(result.exitCode).toBe(2);
			expect(textOf(result).split("\n")).toHaveLength(1);
			const after = await db`select count(*)::int as n from auth.users`;
			expect(after[0].n).toBe(before[0].n);
		} finally {
			await db.close();
		}
	});

	test("an InsForge or hosting key variable exits 2 and runs no query", async () => {
		const db = connect();
		try {
			const before = await db`select count(*)::int as n from auth.users`;
			const dummy = "dummy-not-a-real-key";
			const result = runSeed(["--db", LOCAL], { INSFORGE_API_KEY: dummy });
			expect(result.exitCode).toBe(2);
			expect(textOf(result).split("\n")).toHaveLength(1);
			expect(textOf(result)).not.toContain(dummy);
			const after = await db`select count(*)::int as n from auth.users`;
			expect(after[0].n).toBe(before[0].n);
		} finally {
			await db.close();
		}
	});

	test("a missing Unix socket exits 2 and runs no query", async () => {
		const db = connect();
		try {
			const before = await db`select count(*)::int as n from auth.users`;
			const result = runSeed(["--db", `postgres://postgres@localhost:${PORT}/${DB}?host=/tmp/nonexistent-demo-sock`]);
			expect(result.exitCode).toBe(2);
			expect(textOf(result).split("\n")).toHaveLength(1);
			const after = await db`select count(*)::int as n from auth.users`;
			expect(after[0].n).toBe(before[0].n);
		} finally {
			await db.close();
		}
	});

	test("PGHOST cannot redirect a missing socket to another server", async () => {
		const db = connect();
		try {
			const before = await db`select count(*)::int as n from auth.users`;
			const result = runSeed(["--db", `postgres://postgres@127.0.0.1:1/${DB}?host=/tmp/nonexistent-demo-sock`], {
				PGHOST: "127.0.0.1",
				PGPORT: String(PORT),
			});
			expect(result.exitCode).toBe(2);
			expect(textOf(result).split("\n")).toHaveLength(1);
			const after = await db`select count(*)::int as n from auth.users`;
			expect(after[0].n).toBe(before[0].n);
		} finally {
			await db.close();
		}
	});

	test("PGHOSTADDR, PGSERVICE, or a remote PGHOST exits 2 before a query", async () => {
		const db = connect();
		try {
			const before = await db`select count(*)::int as n from auth.users`;
			for (const extra of [{ PGHOST: "10.255.255.1" }, { PGHOSTADDR: "10.255.255.1" }, { PGSERVICE: "hosted" }]) {
				const result = runSeed(["--db", LOCAL], extra);
				expect(result.exitCode).toBe(2);
				expect(textOf(result).split("\n")).toHaveLength(1);
			}
			const after = await db`select count(*)::int as n from auth.users`;
			expect(after[0].n).toBe(before[0].n);
		} finally {
			await db.close();
		}
	});

	test("repo key names from review and SLOTS exit 2 and print the name only", async () => {
		const db = connect();
		try {
			const before = await db`select count(*)::int as n from auth.users`;
			const dummy = "dummy-not-a-real-key";
			for (const name of [
				"VERCEL_TOKEN",
				"INSFORGE_PRODUCTION_API_KEY",
				"CONVEX_DEPLOY_KEY_LIVE",
				"HOSTINGER_PRODUCTION_READ_TOKEN",
				"MISTRAL_API_KEY",
				"DEEPINFRA_API_KEY",
			]) {
				const result = runSeed(["--db", LOCAL], { [name]: dummy });
				expect(result.exitCode).toBe(2);
				expect(textOf(result).split("\n")).toHaveLength(1);
				expect(textOf(result)).toContain(name);
				expect(textOf(result)).not.toContain(dummy);
			}
			const after = await db`select count(*)::int as n from auth.users`;
			expect(after[0].n).toBe(before[0].n);
		} finally {
			await db.close();
		}
	});
});

describe("demo people seed", () => {
	test("first run creates three approved people and fills the busy account", async () => {
		const result = runSeed(["--db", LOCAL]);
		expect(result.exitCode).toBe(0);
		const db = connect();
		try {
			const rows = await counts(db);
			expect(rows).toHaveLength(3);
			const byEmail = Object.fromEntries(rows.map((row) => [row.email, row]));
			expect(byEmail[EMAILS.new]).toMatchObject({ approval_status: "approved", role: "user", tasks: 0, pages: 0, events: 0, blocks: 0, memories: 0, chats: 0, jobs: 0 });
			expect(byEmail[EMAILS.admin]).toMatchObject({ approval_status: "approved", role: "admin", tasks: 0, pages: 0 });
			const busy = byEmail[EMAILS.busy]!;
			expect(busy.approval_status).toBe("approved");
			expect(busy.tasks).toBe(40);
			expect(busy.pages).toBe(15);
			expect(busy.events + busy.blocks).toBeGreaterThanOrEqual(7);
			expect(busy.memories).toBeGreaterThanOrEqual(3);
			expect(busy.chats).toBeGreaterThanOrEqual(2);
			expect(busy.chats).toBeLessThanOrEqual(3);
			expect(busy.jobs).toBeGreaterThanOrEqual(1);

			const [mix] = await db`
				select
					count(*) filter (where status = 'done')::int as done,
					count(*) filter (where due_at is not null)::int as dated,
					count(*) filter (where due_at is null)::int as undated,
					count(*) filter (where do_on = current_date)::int as today
				from public.tasks t
				join auth.users u on u.id = t.user_id
				where u.email = ${EMAILS.busy} and t.deleted_at is null`;
			expect(mix.done).toBeGreaterThan(0);
			expect(mix.dated).toBeGreaterThan(0);
			expect(mix.undated).toBeGreaterThan(0);
			expect(mix.today).toBeGreaterThan(0);

			const pages = await db`
				select n.id, n.title, n.body from public.notes n
				join auth.users u on u.id = n.user_id
				where u.email = ${EMAILS.busy} and n.deleted_at is null`;
			expect(pages.every((page: { body: string }) => page.body.includes("#") && page.body.includes("- ["))).toBe(true);
			const page1 = pages.find((page: { title: string }) => page.title === "Busy page 1");
			const page2 = pages.find((page: { title: string }) => page.title === "Busy page 2");
			expect(page1).toBeTruthy();
			expect(page2).toBeTruthy();
			expect(findWikiLinks(page1.body).map((link: { title: string }) => link.title)).toEqual(["Busy page 2"]);
			expect(backlinksFor("Busy page 2", page2.id, pages).map((hit: { title: string }) => hit.title)).toEqual(["Busy page 1"]);

			const [corrected] = await db`
				select count(*)::int as n from public.memories m
				join auth.users u on u.id = m.user_id
				where u.email = ${EMAILS.busy} and m.deleted_at is null and m.updated_at > m.created_at`;
			expect(corrected.n).toBeGreaterThanOrEqual(1);

			const days = await db`
				select count(distinct d)::int as n from (
					select local_date as d from public.time_blocks b join auth.users u on u.id = b.user_id
					where u.email = ${EMAILS.busy} and b.deleted_at is null
					union
					select to_timestamp(starts_at_ms / 1000.0)::date from public.calendar_events e join auth.users u on u.id = e.user_id
					where u.email = ${EMAILS.busy} and e.deleted_at is null and e.starts_at_ms is not null
				) week`;
			expect(days[0].n).toBe(7);
		} finally {
			await db.close();
		}
	});

	test("a second run leaves the same counts", async () => {
		const db = connect();
		try {
			const before = await counts(db);
			const result = runSeed(["--db", LOCAL]);
			expect(result.exitCode).toBe(0);
			expect(await counts(db)).toEqual(before);
		} finally {
			await db.close();
		}
	});

	test("a run with one demo account missing remakes it and does not double busy rows", async () => {
		const db = connect();
		try {
			const before = await counts(db);
			psql(DB, [
				"-c",
				`do $$
				declare r record;
				begin
					-- Cascade from auth.users runs as the child table owner (project_admin),
					-- and some of those tables revoke DELETE. Replica skips those cascades
					-- after this block deletes the missing person's own rows.
					perform set_config('session_replication_role', 'replica', true);
					for r in
						select c.relname as table_name
						from pg_class c
						join pg_namespace n on n.oid = c.relnamespace
						join pg_attribute a on a.attrelid = c.oid
						where n.nspname = 'public' and c.relkind = 'r' and a.attname = 'user_id' and not a.attisdropped
					loop
						execute format('delete from public.%I where user_id = (select id from auth.users where email = %L)', r.table_name, '${EMAILS.new}');
					end loop;
					delete from auth.users where email = '${EMAILS.new}';
				end $$;`,
			]);
			const result = runSeed(["--db", LOCAL]);
			expect(result.exitCode).toBe(0);
			const after = await counts(db);
			expect(after).toEqual(before);
			const [users] = await db`select count(*)::int as n from auth.users where email like 'demo-%@example.invalid'`;
			expect(users.n).toBe(3);
		} finally {
			await db.close();
		}
	});

	test("busy rows are readable by that person under row level security, and not by the other two", async () => {
		const db = connect();
		try {
			await asPerson(db, EMAILS.busy);
			const [busyTasks] = await db`select count(*)::int as n from public.tasks`;
			const [busyPages] = await db`select count(*)::int as n from public.notes`;
			expect(busyTasks.n).toBe(40);
			expect(busyPages.n).toBe(15);
			await resetRole(db);

			await asPerson(db, EMAILS.new);
			const [newTasks] = await db`select count(*)::int as n from public.tasks`;
			const [newPages] = await db`select count(*)::int as n from public.notes`;
			expect(newTasks.n).toBe(0);
			expect(newPages.n).toBe(0);
			await resetRole(db);

			await asPerson(db, EMAILS.admin);
			const [adminTasks] = await db`select count(*)::int as n from public.tasks`;
			expect(adminTasks.n).toBe(0);
		} finally {
			await resetRole(db).catch(() => {});
			await db.close();
		}
	});

	test("--reset removes and remakes only the three demo people's rows", async () => {
		const db = connect();
		try {
			await db`insert into auth.users (email, email_verified) values ('keeper@example.invalid', true)`;
			await db`update public.account_gate set approval_status = 'approved' where email = 'keeper@example.invalid'`;
			const [keeper] = await db`select id from auth.users where email = 'keeper@example.invalid'`;
			const now = Date.now();
			await db`insert into public.tasks (user_id, title, status, priority, created_at, updated_at) values (${keeper.id}, 'Keep me', 'todo', 'low', ${now}, ${now})`;

			const before = await counts(db);
			await db`insert into public.tasks (user_id, title, status, priority, created_at, updated_at)
				select id, 'Remove on reset', 'todo', 'low', ${now}, ${now} from auth.users where email = ${EMAILS.new}`;
			const sentinel = () => db`select id from public.tasks where title = 'Remove on reset'`;
			expect(await sentinel()).toHaveLength(1);
			const result = runSeed(["--db", LOCAL, "--reset"]);
			expect(result.exitCode).toBe(0);
			expect(await counts(db)).toEqual(before);
			expect(await sentinel()).toHaveLength(0);

			const [kept] = await db`select count(*)::int as n from public.tasks t join auth.users u on u.id = t.user_id where u.email = 'keeper@example.invalid'`;
			expect(kept.n).toBe(1);
			const [users] = await db`select count(*)::int as n from auth.users where email like 'demo-%@example.invalid'`;
			expect(users.n).toBe(3);
		} finally {
			await db.close();
		}
	});
});
