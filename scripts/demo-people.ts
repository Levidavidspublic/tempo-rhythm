// Fill a local Tempo database with three invented demo people.
// bun scripts/demo-people.ts --db postgres://postgres@127.0.0.1:55690/tempo_demo
import { SQL } from "bun";

const EMAILS = {
	new: "demo-new@example.invalid",
	busy: "demo-busy@example.invalid",
	admin: "demo-admin@example.invalid",
} as const;

const KEY_NAMES = [
	"INSFORGE_API_KEY",
	"INSFORGE_URL",
	"INSFORGE_ANON_KEY",
	"INSFORGE_SERVICE_ROLE_KEY",
	"NEXT_PUBLIC_INSFORGE_URL",
	"NEXT_PUBLIC_INSFORGE_ANON_KEY",
	"VERCEL",
	"VERCEL_ENV",
	"VERCEL_URL",
	"VERCEL_OIDC_TOKEN",
	"VERCEL_AUTOMATION_BYPASS_SECRET",
	"CONVEX_DEPLOY_KEY",
	"CONVEX_DEPLOYMENT",
	"CONVEX_SITE_URL",
	"DATABASE_URL",
	"POSTGRES_URL",
	"NEON_DATABASE_URL",
	"SUPABASE_URL",
	"SUPABASE_SERVICE_ROLE_KEY",
	"HOSTINGER_API_TOKEN",
] as const;

const HOSTED_NAME = /supabase|insforge|neon|railway|render|vercel|convex|firebase|heroku|amazonaws|cloudsql|hosted|planetscale|aiven|timescale|cockroach|digitalocean|azure|rds/i;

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

function parseDb(raw: string | undefined) {
	if (!raw) refuse("Refusing: --db is required");
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		refuse("Refusing: --db is not a Postgres address");
	}
	if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") refuse("Refusing: --db is not a Postgres address");
	const socket = url.searchParams.get("host");
	const host = socket || url.hostname;
	const local = host === "127.0.0.1" || host === "::1" || host === "localhost" || host.startsWith("/");
	if (!local) refuse("Refusing: database host is not on this machine");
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

function checkEnv() {
	for (const name of KEY_NAMES) {
		if (process.env[name]) refuse(`Refusing: ${name} is set`);
	}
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

function connect(target: ReturnType<typeof parseDb>) {
	if (target.socket) {
		return new SQL({
			adapter: "postgres",
			path: `${target.socket}/.s.PGSQL.${target.port}`,
			username: target.username,
			password: target.password,
			database: target.database,
			max: 1,
		});
	}
	return new SQL({
		adapter: "postgres",
		hostname: target.host === "localhost" ? "127.0.0.1" : target.host,
		port: target.port,
		username: target.username,
		password: target.password,
		database: target.database,
		max: 1,
	});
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
	const todayIso = isoDate(today);
	const monday = mondayOf(today);

	if (await tableExists(tx, "tasks")) {
		for (let i = 0; i < 40; i++) {
			const done = i < 10;
			const dated = i < 25;
			const due = dated ? now + (i - 12) * 86400000 : null;
			const doOn = i < 5 ? todayIso : null;
			await tx`insert into public.tasks (user_id, title, status, priority, due_at, do_on, completed_at, created_at, updated_at)
				values (${userId}, ${`Busy task ${i + 1}`}, ${done ? "done" : "todo"}, ${i % 3 === 0 ? "high" : "medium"},
					${due}, ${doOn}, ${done ? now - 3600000 : null}, ${now}, ${now})`;
		}
		filled.push("tasks");
	} else skipped.push("tasks");

	const pageIds: string[] = [];
	if (await tableExists(tx, "notes")) {
		for (let i = 0; i < 15; i++) {
			const title = `Busy page ${i + 1}`;
			const body = `# ${title}\n\n- [ ] First step\n- [x] Done step\n- [ ] Last step\n`;
			const [page] = await tx`insert into public.notes (user_id, title, body, page_type, created_at, updated_at)
				values (${userId}, ${title}, ${body}, 'plain', ${now}, ${now}) returning id`;
			pageIds.push(page.id as string);
		}
		if (pageIds[0] && pageIds[1]) {
			const linkBody = `# Busy page 1\n\n- [ ] First step\n- [x] Done step\n- [ ] Last step\n\nSee [Busy page 2](note:${pageIds[1]}).\n`;
			await tx`update public.notes set body = ${linkBody}, updated_at = ${now + 1} where id = ${pageIds[0]}`;
		}
		filled.push("notes");
	} else skipped.push("notes");
	if (!(await tableExists(tx, "note_links"))) skipped.push("note_links");
	if (await tableExists(tx, "note_blocks")) skipped.push("note_blocks");

	if (await tableExists(tx, "calendar_events")) {
		for (let i = 0; i < 7; i++) {
			const day = new Date(monday.getTime() + i * 86400000);
			const start = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 9, 0, 0);
			await tx`insert into public.calendar_events (user_id, title, starts_at_ms, ends_at_ms, created_at, updated_at)
				values (${userId}, ${`Busy event ${i + 1}`}, ${start}, ${start + 3600000}, ${now}, ${now})`;
		}
		filled.push("calendar_events");
	} else skipped.push("calendar_events");

	if (await tableExists(tx, "time_blocks")) {
		for (let i = 0; i < 7; i++) {
			const day = new Date(monday.getTime() + i * 86400000);
			const local = isoDate(day);
			const start = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 10, 0, 0);
			await tx`insert into public.time_blocks (user_id, local_date, title, start_minute, duration_minutes, starts_at_ms, ends_at_ms, kind, status, source, created_at, updated_at)
				values (${userId}, ${local}, ${`Busy block ${i + 1}`}, 600, 60, ${start}, ${start + 3600000}, 'focus', 'planned', 'user', ${now}, ${now})`;
		}
		filled.push("time_blocks");
	} else skipped.push("time_blocks");

	if (await tableExists(tx, "memories")) {
		const sectors = ["semantic", "episodic", "procedural", "emotional", "general"] as const;
		const ids: string[] = [];
		for (let i = 0; i < 5; i++) {
			const [memory] = await tx`insert into public.memories (user_id, content, sector, salience, decay_rate, last_accessed, access_count, created_at, updated_at)
				values (${userId}, ${`Busy memory ${i + 1}`}, ${sectors[i]}, 0.5, 0.1, ${now}, 0, ${now}, ${now}) returning id`;
			ids.push(memory.id as string);
		}
		await tx`update public.memories set content = 'Busy memory 1, corrected', updated_at = ${now + 5} where id = ${ids[0]}`;
		filled.push("memories");
	} else skipped.push("memories");

	if (await tableExists(tx, "conversations") && (await tableExists(tx, "messages"))) {
		for (let i = 0; i < 3; i++) {
			const [chat] = await tx`insert into public.conversations (user_id, title, created_at, updated_at)
				values (${userId}, ${`Busy chat ${i + 1}`}, ${now}, ${now}) returning id`;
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

	if (await tableExists(tx, "harness_runs") && (await tableExists(tx, "harness_steps"))) {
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
			const [run] = await tx`insert into public.harness_runs (user_id, goal, done_when, plan, created_at, updated_at)
				values (${userId}, ${`Busy job ${index + 1}`}, 'The draft is ready to review', ${plan}::jsonb, ${now}, ${now}) returning id`;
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

async function alreadySeeded(tx: SQL) {
	const rows = await tx`select email from auth.users where email in (${EMAILS.new}, ${EMAILS.busy}, ${EMAILS.admin})`;
	return rows.length === 3;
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
		await tx.unsafe(`delete from public.${table} where user_id in (select id from auth.users where email in ('${EMAILS.new}', '${EMAILS.busy}', '${EMAILS.admin}'))`);
	}
}

async function main() {
	checkEnv();
	const target = parseDb(arg("--db"));
	const reset = process.argv.includes("--reset");
	const db = connect(target);
	const filled: string[] = [];
	const skipped: string[] = [];
	try {
		await db.begin(async (tx) => {
			await tx`set role project_admin`;
			if (reset) {
				await tx`reset role`;
				await wipeDemoContent(tx);
				await tx`set role project_admin`;
			} else if (await alreadySeeded(tx)) return;
			const newId = (await personId(tx, EMAILS.new)) ?? (await makePerson(tx, EMAILS.new, "user"));
			const busyId = (await personId(tx, EMAILS.busy)) ?? (await makePerson(tx, EMAILS.busy, "user"));
			const adminId = (await personId(tx, EMAILS.admin)) ?? (await makePerson(tx, EMAILS.admin, "admin"));
			await tx`update public.account_gate set approval_status = 'approved', role = 'user' where user_id = ${newId}`;
			await tx`update public.account_gate set approval_status = 'approved', role = 'user' where user_id = ${busyId}`;
			await tx`update public.account_gate set approval_status = 'approved', role = 'admin' where user_id = ${adminId}`;
			filled.push("auth.users", "account_gate");
			await fillBusy(tx, busyId, filled, skipped);
		});
		if (filled.length) {
			console.log(`filled: ${filled.join(", ")}`);
			console.log(`skipped: ${skipped.join(", ") || "none"}`);
		} else {
			console.log("already filled");
		}
	} finally {
		await db.close();
	}
}

await main();
