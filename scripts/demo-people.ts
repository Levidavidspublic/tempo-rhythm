// Fill a local Tempo database with three invented demo people.
// bun scripts/demo-people.ts --db postgres://postgres@127.0.0.1:55690/tempo_demo
import { SQL } from "bun";
import { lookup } from "node:dns/promises";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");

const EMAILS = {
	new: "demo-new@example.invalid",
	busy: "demo-busy@example.invalid",
	admin: "demo-admin@example.invalid",
} as const;

const HOSTED_NAME = /supabase|insforge|neon|railway|render|vercel|convex|firebase|heroku|amazonaws|cloudsql|hosted|planetscale|aiven|timescale|cockroach|digitalocean|azure|rds/i;

const FAMILY =
	/^(INSFORGE_|NEXT_PUBLIC_INSFORGE_|VERCEL|NEXT_PUBLIC_VERCEL_|CONVEX_|NEXT_PUBLIC_CONVEX_|EXPO_PUBLIC_CONVEX_|HOSTINGER_|MISTRAL_|DEEPINFRA_|DEEPGRAM_|TOGETHER_|INFRON_|NEON_|SUPABASE_|FIREBASE_|NEXT_PUBLIC_FIREBASE_|DATABASE_URL$|POSTGRES_|PG)/;

const PG_REDIRECT = [
	"PGHOST",
	"PGHOSTADDR",
	"PGPORT",
	"PGSERVICE",
	"PGSERVICEFILE",
	"PGSYSCONFDIR",
	"PGDATABASE",
	"PGUSER",
	"PGPASSWORD",
	"PGPASSFILE",
	"PGURL",
	"PGREQUIRESSL",
] as const;

const JOB_TEXT: Record<string, string> = {
	lookup: "Look for useful details in your chats and sources",
	summarize: "Summarize the details you shared",
	checklist: "Draft a checklist from the details you shared",
	actions: "Draft two small actions",
	outline: "Outline a page for you to review",
	schedule: "Draft a schedule for you to review",
};

function refuse(line: string): never {
	console.error(line);
	process.exit(2);
}

function arg(name: string) {
	const index = process.argv.indexOf(name);
	if (index >= 0) return process.argv[index + 1];
	const prefix = `${name}=`;
	const hit = process.argv.find((item) => item.startsWith(prefix));
	return hit?.slice(prefix.length);
}

function namesFromEnvExample(path: string) {
	if (!existsSync(path)) return [];
	const names: string[] = [];
	for (const line of readFileSync(path, "utf8").split("\n")) {
		const hit = line.match(/^\s*#?\s*([A-Z][A-Z0-9_]*)=/);
		if (hit) names.push(hit[1]!);
	}
	return names;
}

function namesFromSlots() {
	const path = join(ROOT, "factory/SLOTS.md");
	if (!existsSync(path)) return [];
	const text = readFileSync(path, "utf8");
	const start = text.indexOf("## Secrets");
	if (start < 0) return [];
	const rest = text.slice(start + 1);
	const next = rest.indexOf("\n## ");
	const section = next < 0 ? rest : rest.slice(0, next);
	return [...section.matchAll(/`([A-Z][A-Z0-9_]*)`/g)].map((hit) => hit[1]!);
}

function namesFromCode() {
	const names = new Set<string>();
	const walk = (dir: string) => {
		if (!existsSync(dir)) return;
		for (const name of readdirSync(dir)) {
			if (name === "node_modules" || name === ".git" || name === "graphify-out" || name === ".next") continue;
			const path = join(dir, name);
			let stat;
			try {
				stat = statSync(path);
			} catch {
				continue;
			}
			if (stat.isDirectory()) walk(path);
			else if (/\.(ts|tsx|js|mjs)$/.test(name)) {
				const text = readFileSync(path, "utf8");
				for (const hit of text.matchAll(/process\.env\.([A-Z][A-Z0-9_]*)/g)) {
					if (FAMILY.test(hit[1]!)) names.add(hit[1]!);
				}
				for (const hit of text.matchAll(/process\.env\[["']([A-Z][A-Z0-9_]*)["']\]/g)) {
					if (FAMILY.test(hit[1]!)) names.add(hit[1]!);
				}
			}
		}
	};
	for (const dir of ["apps/web", "apps/mobile", "scripts", "convex", "packages", "factory"]) walk(join(ROOT, dir));
	return [...names];
}

function keyNames() {
	const names = new Set<string>([
		...namesFromSlots(),
		...namesFromEnvExample(join(ROOT, ".env.example")),
		...namesFromEnvExample(join(ROOT, "apps/web/.env.example")),
		...namesFromEnvExample(join(ROOT, "apps/mobile/.env.example")),
		...namesFromCode(),
	]);
	for (const name of [...names]) {
		if (name.startsWith("TEMPO_WALK_") || name === "PG_BIN") names.delete(name);
	}
	return [...names].sort();
}

function checkEnv() {
	for (const name of PG_REDIRECT) {
		if (process.env[name]) refuse(`Refusing: ${name} is set`);
	}
	const home = process.env.HOME;
	const serviceFiles = [home ? join(home, ".pg_service.conf") : "", "/etc/pg_service.conf", "/etc/postgresql-common/pg_service.conf"].filter(
		Boolean,
	);
	for (const file of serviceFiles) {
		if (existsSync(file)) refuse("Refusing: a Postgres service file is present");
	}
	for (const name of keyNames()) {
		if (process.env[name]) refuse(`Refusing: ${name} is set`);
	}
}

function parseDb(raw: string | undefined) {
	if (!raw) refuse("Refusing: --db is required");
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		refuse("Refusing: --db is not a Postgres address");
	}
	if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") refuse("Refusing: --db is not a Postgres address");
	if (url.searchParams.has("hostaddr") || url.searchParams.has("service") || url.searchParams.has("servicefile")) {
		refuse("Refusing: database host is not on this machine");
	}
	const hosts = url.searchParams.getAll("host");
	if (hosts.length > 1) refuse("Refusing: database host is not on this machine");
	const socket = hosts[0];
	const host = (socket || url.hostname).replace(/^\[|\]$/g, "");
	if (!host) refuse("Refusing: database host is not on this machine");
	const localName = host === "127.0.0.1" || host === "::1" || host === "localhost" || host.startsWith("/");
	if (!localName) refuse("Refusing: database host is not on this machine");
	const database = decodeURIComponent(url.pathname.replace(/^\//, ""));
	if (!database) refuse("Refusing: database name is missing");
	if (HOSTED_NAME.test(database)) refuse("Refusing: database name looks hosted");
	return {
		database,
		username: decodeURIComponent(url.username || "postgres"),
		password: url.password ? decodeURIComponent(url.password) : undefined,
		host,
		port: url.port ? Number(url.port) : 5432,
		socket: host.startsWith("/") ? host : undefined,
	};
}

async function resolveTarget(target: ReturnType<typeof parseDb>) {
	if (target.socket) {
		const socketPath =
			existsSync(target.socket) && statSync(target.socket).isSocket()
				? target.socket
				: join(target.socket, `.s.PGSQL.${target.port}`);
		if (!existsSync(socketPath) || !statSync(socketPath).isSocket()) refuse("Refusing: database socket is not on this machine");
		return { ...target, socketPath, host: target.socket };
	}
	let host = target.host;
	if (host === "localhost") {
		let addresses: { address: string }[];
		try {
			addresses = await lookup("localhost", { all: true });
		} catch {
			refuse("Refusing: database host is not on this machine");
		}
		if (!addresses.length) refuse("Refusing: database host is not on this machine");
		for (const item of addresses) {
			if (item.address !== "127.0.0.1" && item.address !== "::1") refuse("Refusing: database host is not on this machine");
		}
		host = "127.0.0.1";
	}
	if (host !== "127.0.0.1" && host !== "::1") refuse("Refusing: database host is not on this machine");
	return { ...target, host, socketPath: undefined };
}

function mondayOf(today: Date) {
	const day = today.getUTCDay();
	const offset = day === 0 ? -6 : 1 - day;
	const monday = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + offset));
	return monday;
}

function isoDate(date: Date) {
	return date.toISOString().slice(0, 10);
}

function connect(target: Awaited<ReturnType<typeof resolveTarget>>) {
	if (target.socketPath) {
		return new SQL({
			adapter: "postgres",
			path: target.socketPath,
			username: target.username,
			password: target.password,
			database: target.database,
			max: 1,
		});
	}
	return new SQL({
		adapter: "postgres",
		hostname: target.host,
		port: target.port,
		username: target.username,
		password: target.password,
		database: target.database,
		max: 1,
	});
}

async function assertLocalConnection(db: SQL) {
	try {
		const [row] = await db`select inet_server_addr()::text as addr`;
		const addr = row?.addr == null ? null : String(row.addr).replace(/\/\d+$/, "");
		if (addr === null || addr === "127.0.0.1" || addr === "::1") return;
		refuse("Refusing: database host is not on this machine");
	} catch {
		refuse("Refusing: database host is not on this machine");
	}
}

async function tableExists(tx: SQL, name: string) {
	const [row] = await tx`select to_regclass(${`public.${name}`}) is not null as present`;
	return Boolean(row?.present);
}

async function makePerson(tx: SQL, email: string, role: "user" | "admin") {
	const [made] = await tx`insert into auth.users(email, email_verified) values(${email}, true) returning id`;
	await tx`update public.account_gate set approval_status = 'approved', role = ${role} where user_id = ${made.id}`;
	await tx`delete from public.profiles where user_id = ${made.id}`;
	return made.id as string;
}

async function fillBusy(tx: SQL, userId: string, filled: string[], skipped: string[]) {
	const now = Date.now();
	const today = new Date();
	// the day of the database, not of UTC: the two differ for some hours around midnight
	const [{ day: todayIso }] = await tx`select current_date::text as day`;
	const monday = mondayOf(today);

	if (await tableExists(tx, "tasks")) {
		for (let i = 0; i < 40; i++) {
			const title = `Busy task ${i + 1}`;
			const [hit] = await tx`select id from public.tasks where user_id = ${userId} and title = ${title} and deleted_at is null`;
			if (hit) continue;
			const done = i < 10;
			const dated = i < 25;
			const due = dated ? now + (i - 12) * 86400000 : null;
			const doOn = i < 5 ? todayIso : null;
			await tx`insert into public.tasks (user_id, title, status, priority, due_at, do_on, completed_at, created_at, updated_at)
				values (${userId}, ${title}, ${done ? "done" : "todo"}, ${i % 3 === 0 ? "high" : "medium"},
					${due}, ${doOn}, ${done ? now - 3600000 : null}, ${now}, ${now})`;
		}
		filled.push("tasks");
	} else skipped.push("tasks");

	const pageIds: string[] = [];
	if (await tableExists(tx, "notes")) {
		for (let i = 0; i < 15; i++) {
			const title = `Busy page ${i + 1}`;
			const body = `# ${title}\n\n- [ ] First step\n- [x] Done step\n- [ ] Last step\n`;
			const [existing] = await tx`select id from public.notes where user_id = ${userId} and title = ${title} and deleted_at is null`;
			if (existing) {
				pageIds.push(existing.id as string);
				continue;
			}
			const [page] = await tx`insert into public.notes (user_id, title, body, page_type, created_at, updated_at)
				values (${userId}, ${title}, ${body}, 'plain', ${now}, ${now}) returning id`;
			pageIds.push(page.id as string);
		}
		if (pageIds[0] && pageIds[1]) {
			const linkBody = `# Busy page 1\n\n- [ ] First step\n- [x] Done step\n- [ ] Last step\n\nSee [[Busy page 2]].\n`;
			const [page] = await tx`select body from public.notes where id = ${pageIds[0]}`;
			if (!String(page?.body ?? "").includes("[[Busy page 2]]")) {
				await tx`update public.notes set body = ${linkBody}, updated_at = ${now + 1} where id = ${pageIds[0]}`;
			}
		}
		filled.push("notes");
	} else skipped.push("notes");
	if (!(await tableExists(tx, "note_links"))) skipped.push("note_links");
	if (await tableExists(tx, "note_blocks")) skipped.push("note_blocks");

	if (await tableExists(tx, "calendar_events")) {
		for (let i = 0; i < 7; i++) {
			const title = `Busy event ${i + 1}`;
			const [hit] = await tx`select id from public.calendar_events where user_id = ${userId} and title = ${title} and deleted_at is null`;
			if (hit) continue;
			const day = new Date(monday.getTime() + i * 86400000);
			const start = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 9, 0, 0);
			await tx`insert into public.calendar_events (user_id, title, starts_at_ms, ends_at_ms, created_at, updated_at)
				values (${userId}, ${title}, ${start}, ${start + 3600000}, ${now}, ${now})`;
		}
		filled.push("calendar_events");
	} else skipped.push("calendar_events");

	if (await tableExists(tx, "time_blocks")) {
		for (let i = 0; i < 7; i++) {
			const title = `Busy block ${i + 1}`;
			const [hit] = await tx`select id from public.time_blocks where user_id = ${userId} and title = ${title} and deleted_at is null`;
			if (hit) continue;
			const day = new Date(monday.getTime() + i * 86400000);
			const local = isoDate(day);
			const start = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 10, 0, 0);
			await tx`insert into public.time_blocks (user_id, local_date, title, start_minute, duration_minutes, starts_at_ms, ends_at_ms, kind, status, source, created_at, updated_at)
				values (${userId}, ${local}, ${title}, 600, 60, ${start}, ${start + 3600000}, 'focus', 'planned', 'user', ${now}, ${now})`;
		}
		filled.push("time_blocks");
	} else skipped.push("time_blocks");

	if (await tableExists(tx, "memories")) {
		const sectors = ["semantic", "episodic", "procedural", "emotional", "general"] as const;
		for (let i = 0; i < 5; i++) {
			const original = `Busy memory ${i + 1}`;
			const corrected = i === 0 ? "Busy memory 1, corrected" : original;
			const [hit] = await tx`select id, content from public.memories where user_id = ${userId} and deleted_at is null and (content = ${original} or content = ${corrected})`;
			if (hit) {
				if (i === 0 && hit.content !== corrected) {
					await tx`update public.memories set content = ${corrected}, updated_at = ${now + 5} where id = ${hit.id}`;
				}
				continue;
			}
			const [memory] = await tx`insert into public.memories (user_id, content, sector, salience, decay_rate, last_accessed, access_count, created_at, updated_at)
				values (${userId}, ${original}, ${sectors[i]}, 0.5, 0.1, ${now}, 0, ${now}, ${now}) returning id`;
			if (i === 0) await tx`update public.memories set content = ${corrected}, updated_at = ${now + 5} where id = ${memory.id}`;
		}
		filled.push("memories");
	} else skipped.push("memories");

	if ((await tableExists(tx, "conversations")) && (await tableExists(tx, "messages"))) {
		for (let i = 0; i < 3; i++) {
			const title = `Busy chat ${i + 1}`;
			const [hit] = await tx`select id from public.conversations where user_id = ${userId} and title = ${title} and deleted_at is null`;
			if (hit) continue;
			const [chat] = await tx`insert into public.conversations (user_id, title, created_at, updated_at)
				values (${userId}, ${title}, ${now}, ${now}) returning id`;
			await tx`insert into public.messages (user_id, conversation_id, role, content, created_at, updated_at)
				values (${userId}, ${chat.id}, 'user', ${`Busy question ${i + 1}`}, ${now}, ${now})`;
			await tx`insert into public.messages (user_id, conversation_id, role, content, created_at, updated_at)
				values (${userId}, ${chat.id}, 'assistant', ${`Busy answer ${i + 1}`}, ${now + 1}, ${now + 1})`;
		}
		filled.push("conversations", "messages");
	} else {
		if (!(await tableExists(tx, "conversations"))) skipped.push("conversations");
		if (!(await tableExists(tx, "messages"))) skipped.push("messages");
	}

	if ((await tableExists(tx, "harness_runs")) && (await tableExists(tx, "harness_steps"))) {
		const plans = [
			[
				{ action: "lookup", text: JOB_TEXT.lookup },
				{ action: "summarize", text: JOB_TEXT.summarize },
			],
			[
				{ action: "checklist", text: JOB_TEXT.checklist },
				{ action: "actions", text: JOB_TEXT.actions },
			],
		];
		for (const [index, plan] of plans.entries()) {
			const goal = `Busy job ${index + 1}`;
			const [hit] = await tx`select id from public.harness_runs where user_id = ${userId} and goal = ${goal}`;
			if (hit) continue;
			const [run] = await tx`insert into public.harness_runs (user_id, goal, done_when, plan, created_at, updated_at)
				values (${userId}, ${goal}, 'The draft is ready to review', ${plan}::jsonb, ${now}, ${now}) returning id`;
			for (const [step, item] of plan.entries()) {
				await tx`insert into public.harness_steps (user_id, run_id, position, action_id, instruction)
					values (${userId}, ${run.id}, ${step + 1}, ${item.action}, ${item.text})`;
			}
		}
		filled.push("harness_runs", "harness_steps");
	} else {
		if (!(await tableExists(tx, "harness_runs"))) skipped.push("harness_runs");
		if (!(await tableExists(tx, "harness_steps"))) skipped.push("harness_steps");
	}
}

async function personId(tx: SQL, email: string) {
	const [row] = await tx`select id from auth.users where email = ${email}`;
	return row?.id as string | undefined;
}

async function wipeDemoContent(tx: SQL) {
	// Direct deletes as the session owner. Cascading from auth.users fails: some child
	// tables revoke DELETE from their owner (project_admin), and the cascade runs as that owner.
	const tables = [
		"harness_steps",
		"harness_runs",
		"messages",
		"conversations",
		"memories",
		"time_blocks",
		"calendar_events",
		"note_blocks",
		"notes",
		"tasks",
	];
	for (const table of tables) {
		if (!(await tableExists(tx, table))) continue;
		await tx.unsafe(
			`delete from public.${table} where user_id in (select id from auth.users where email in ('${EMAILS.new}', '${EMAILS.busy}', '${EMAILS.admin}'))`,
		);
	}
}

async function busyFilled(tx: SQL, userId: string) {
	if (!(await tableExists(tx, "tasks"))) return false;
	const [row] = await tx`select count(*)::int as n from public.tasks where user_id = ${userId} and deleted_at is null`;
	return (row?.n ?? 0) >= 40;
}

async function main() {
	checkEnv();
	const target = await resolveTarget(parseDb(arg("--db")));
	const reset = process.argv.includes("--reset");
	const db = connect(target);
	const filled: string[] = [];
	const skipped: string[] = [];
	try {
		await assertLocalConnection(db);
		let already = false;
		await db.begin(async (tx) => {
			await tx`set role project_admin`;
			if (reset) {
				await tx`reset role`;
				await wipeDemoContent(tx);
				await tx`set role project_admin`;
			}
			const hadNew = Boolean(await personId(tx, EMAILS.new));
			const hadBusy = Boolean(await personId(tx, EMAILS.busy));
			const hadAdmin = Boolean(await personId(tx, EMAILS.admin));
			const newId = (await personId(tx, EMAILS.new)) ?? (await makePerson(tx, EMAILS.new, "user"));
			const busyId = (await personId(tx, EMAILS.busy)) ?? (await makePerson(tx, EMAILS.busy, "user"));
			const adminId = (await personId(tx, EMAILS.admin)) ?? (await makePerson(tx, EMAILS.admin, "admin"));
			await tx`update public.account_gate set approval_status = 'approved', role = 'user' where user_id = ${newId}`;
			await tx`update public.account_gate set approval_status = 'approved', role = 'user' where user_id = ${busyId}`;
			await tx`update public.account_gate set approval_status = 'approved', role = 'admin' where user_id = ${adminId}`;
			const filledAlready = hadNew && hadBusy && hadAdmin && !reset && (await busyFilled(tx, busyId));
			filled.push("auth.users", "account_gate");
			await fillBusy(tx, busyId, filled, skipped);
			if (filledAlready) already = true;
		});
		if (already) {
			console.log("already filled");
		} else {
			console.log(`filled: ${filled.join(", ")}`);
			console.log(`skipped: ${skipped.join(", ") || "none"}`);
		}
	} finally {
		await db.close();
	}
}

await main();
