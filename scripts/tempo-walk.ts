import { openPersonMenu, signOutButton } from "./walk/part-looks";
import { firstUse, manualAccounts } from "./walk/first-words";
// Run from the repo root with Bun 1.3.9. No persisted browser state or external credentials.
//   bun scripts/tempo-walk.ts                              every step, at 1280 and 390
//   TEMPO_WALK_AREAS=today,coach bun scripts/tempo-walk.ts  sign in, then only these areas' steps
// Each tree sets its own ports, so two trees can run on one machine:
//   TEMPO_WALK_WEB_PORT (3219; the older shell uses the next port), TEMPO_WALK_PG_PORT (55432),
//   TEMPO_WALK_INSFORGE_PORT (47119), TEMPO_WALK_CONVEX_PORT (47120).
import { randomInt } from "node:crypto";
import { SQL, serve } from "bun";
import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, readdirSync, rmSync, mkdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, expect, type Browser, type Page } from "@playwright/test";
import { betaScreens, routes, screenName, type Screen } from "../apps/web/components/flow/routes";
import { flowAreas, type FlowArea, type Proposal, type ProposalItem } from "../apps/web/lib/insforge/flow/contract";
import { CRON_HEADER, wave3Areas } from "../apps/web/lib/surface";
import { VERSION } from "../apps/web/lib/first-words";
import { parts } from "../apps/web/lib/parts/switchboard/catalog";
import { testSiteParts } from "../apps/web/lib/parts/test-site";
import { firstWordsStore } from "../apps/web/lib/server/first-words";
import { readable } from "../packages/utils/src/tempo-schemas";

const walkAreas = [...new Set([...flowAreas, ...wave3Areas, ...(process.env.NEXT_PUBLIC_TEMPO_PART_WORKSHOP === "1" ? ["part-workshop" as FlowArea] : []), "parts" as FlowArea, "craft" as FlowArea, "calendar" as FlowArea, "habits" as FlowArea, "projects" as FlowArea, "access" as FlowArea, "self" as FlowArea, "howto" as FlowArea])];
walkAreas.push("first-words" as FlowArea);
if (process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK === "1") walkAreas.push("part-feedback" as FlowArea);
if (process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_GIVE === "1") walkAreas.push("part-agentgive" as FlowArea);
if (process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_KNOWS === "1") walkAreas.push("part-agent-knows" as FlowArea);
if (process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_NEXT === "1") walkAreas.push("part-agentnext" as FlowArea);
if (process.env.NEXT_PUBLIC_TEMPO_PART_REMINDERS === "1") walkAreas.push("part-reminders" as FlowArea);
if (process.env.NEXT_PUBLIC_TEMPO_PART_TUTOR === "1") walkAreas.push("part-tutor" as FlowArea);
if (process.env.NEXT_PUBLIC_TEMPO_PART_GAMES === "1") walkAreas.push("part-games" as FlowArea);
if (process.env.NEXT_PUBLIC_TEMPO_PART_HOBBY === "1") walkAreas.push("part-hobby" as FlowArea);
if (process.env.NEXT_PUBLIC_TEMPO_PART_GUIDE === "1") walkAreas.push("part-guide" as FlowArea);
if (process.env.NEXT_PUBLIC_TEMPO_PART_CALM === "1") walkAreas.push("part-calm" as FlowArea);
if (process.env.NEXT_PUBLIC_TEMPO_PART_MEDTIMES === "1") walkAreas.push("part-medtimes" as FlowArea);
if (process.env.NEXT_PUBLIC_TEMPO_PART_AGENTROOM === "1") walkAreas.push("part-agents" as FlowArea);
if (process.env.NEXT_PUBLIC_TEMPO_PART_DICTATION === "1") walkAreas.push("part-dictation" as FlowArea);
if (process.env.NEXT_PUBLIC_TEMPO_PART_LINKS === "1") walkAreas.push("part-links" as FlowArea);
if (process.env.TEMPO_WALK_AREAS?.split(",").includes("all-parts")) walkAreas.push("all-parts" as FlowArea);
/** TEMPO_WALK_ALL_PARTS=1 switches on every part there is, also those that no site has on yet, such as Controls, where
    AI is off until a person switches it on. TEMPO_WALK_ALL_PARTS=site is what a tester meets: exactly the parts of the test site. */
const sitePartsOnly = process.env.TEMPO_WALK_ALL_PARTS === "site";
const allParts = process.env.TEMPO_WALK_ALL_PARTS === "1" || sitePartsOnly;
if (process.env.TEMPO_WALK_AREAS?.split(",").includes("screens")) walkAreas.push("screens" as FlowArea);
type WalkArea = FlowArea | (typeof wave3Areas)[number];

/** What an area's step gets. The page is signed in as an approved tester, on the Workspace. */
export type AreaWalk = {
	/** Independent login for sign-out checks. The caller closes its context. */
	signedInTab: (existing?: Page) => Promise<Page>;
	failInsforge: (fault: "insforge" | "account_gate" | null) => void;
	page: Page;
	/** 1280 or 390. */
	width: number;
	/** The Workspace address, without a path. */
	beta: string;
	/** The signed-in tester, and an approved tester who must never see their data. */
	user: { id: string; email: string };
	other: { id: string; email: string };
	signInManual: () => Promise<{ tab: Page; id: string }>;
	signBackIn: (otherAccount?: boolean) => Promise<void>;
	/** Opens a path and waits until the screen is ready. */
	flow: (path: string) => Promise<void>;
	/** Opens a screen from the menu, as a person would. */
	navigate: (screen: Screen) => Promise<void>;
	/** The first button with exactly this name. */
	button: (name: string) => ReturnType<Page["getByRole"]>;
	/** Reads saved rows back from the database: rows`select title from tasks where user_id = ${user.id}`. */
	rows: SQL;
	/** POST /api/flow/<area> from the browser, with the tester's own session. */
	api: (area: WalkArea, op: string, input?: Record<string, unknown>) => Promise<{ status: number; data: any }>;
	/** Puts proposals in front of the tester, as the server would after an AI answer. */
	propose: (items: ProposalItem[], from?: Proposal["from"]) => Promise<Proposal[]>;
	/** Wakes the coach. Pass a time to move the clock. */
	tick: (now?: number) => Promise<{ status: number; data: any }>;
};
export type AreaStep = {
	name: string;
	/** Names of earlier steps of this area that must have passed. */
	needs?: string[];
	run: (walk: AreaWalk) => Promise<unknown>;
};

function port(name: string, fallback: number) {
	const value = Number(process.env[name] || fallback);
	if (!Number.isInteger(value) || value < 1024 || value > 65534) throw Error("requires a port number in " + name);
	return value;
}
const ports = {
	web: port("TEMPO_WALK_WEB_PORT", 3219),
	pg: port("TEMPO_WALK_PG_PORT", 55432),
	insforge: port("TEMPO_WALK_INSFORGE_PORT", 47119),
	convex: port("TEMPO_WALK_CONVEX_PORT", 47120),
};
const wanted = (process.env.TEMPO_WALK_AREAS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const unknown = wanted.filter((name) => !walkAreas.some((area) => area === name));
if (unknown.length) throw Error("requires known areas in TEMPO_WALK_AREAS, not " + unknown.join(", "));
const areaSteps: { area: WalkArea; label: string; step: AreaStep }[] = [];
// Basic task walks do not load any area modules.
for (const area of process.env.TEMPO_WALK_BASIC ? [] : walkAreas) {
	if (wanted.length && !wanted.includes(area)) continue;
	const { steps }: { steps: AreaStep[] } = await import(`./walk/${area}.ts`);
	for (const step of steps) areaSteps.push({ area, label: `${area}: ${step.name}`, step });
}
// Several walks beside each other, each with a part of the steps (docs/contracts/ci/run.sh). Without them, nothing changes.
//   TEMPO_WALK_BASIC=1       every step except those of the areas
//   TEMPO_WALK_SLICE=1/2     with TEMPO_WALK_AREAS: only this part of their steps
//   TEMPO_WALK_WIDTHS=390    only this width
//   TEMPO_WALK_REPORT=file   writes the results there too, for a program that decides
//   TEMPO_WALK_BUILD_ONLY=1  makes the build and stops; TEMPO_WALK_BUILT=1 uses that build, on the same ports
if (process.env.TEMPO_WALK_BASIC) {
	if (wanted.length) throw Error("requires TEMPO_WALK_BASIC or TEMPO_WALK_AREAS, not both");
	areaSteps.length = 0;
}
if (process.env.TEMPO_WALK_SLICE) {
	const [part, parts] = process.env.TEMPO_WALK_SLICE.split("/").map(Number);
	if (!wanted.length || !(part >= 1 && part <= parts)) throw Error("requires TEMPO_WALK_AREAS and a slice such as 1/2");
	const size = Math.ceil(areaSteps.length / parts);
	areaSteps.splice(0, areaSteps.length, ...areaSteps.slice((part - 1) * size, part * size));
}
const widths = (process.env.TEMPO_WALK_WIDTHS ?? "1280,390").split(",").map(Number);
if (!widths.length || widths.some((w) => w !== 1280 && w !== 390)) throw Error("requires 1280, 390 or both in TEMPO_WALK_WIDTHS");

const root = mkdtempSync(join(tmpdir(), "tempo-walk-"));
const output = join("playwright-report", root.split("/").at(-1)!);
mkdirSync(output, { recursive: true });
const pg = (tool: string) => (process.env.PG_BIN ? join(process.env.PG_BIN, tool) : tool);
const service = crypto.randomUUID();
const cronSecret = crypto.randomUUID();
const env = {
	NEXT_PUBLIC_TEMPO_AVATARS: process.env.NEXT_PUBLIC_TEMPO_AVATARS ?? "0",
	NEXT_PUBLIC_TEMPO_DEVICE_VOICE: process.env.NEXT_PUBLIC_TEMPO_DEVICE_VOICE ?? "0",
	NEXT_PUBLIC_TEMPO_PART_WELCOME: process.env.NEXT_PUBLIC_TEMPO_PART_WELCOME ?? "0",
	NEXT_PUBLIC_TEMPO_PART_EXPLAINERS: process.env.NEXT_PUBLIC_TEMPO_PART_EXPLAINERS ?? "0",
	NEXT_PUBLIC_TEMPO_PART_GAMES: process.env.NEXT_PUBLIC_TEMPO_PART_GAMES ?? "0",
	NEXT_PUBLIC_TEMPO_PART_TUTOR: process.env.NEXT_PUBLIC_TEMPO_PART_TUTOR ?? "0",
	NEXT_PUBLIC_TEMPO_PART_BOARD: process.env.NEXT_PUBLIC_TEMPO_PART_BOARD ?? "0",
	NEXT_PUBLIC_TEMPO_PART_SCREEN: process.env.NEXT_PUBLIC_TEMPO_PART_SCREEN ?? "0",
	NEXT_PUBLIC_TEMPO_PART_LECTURE: process.env.NEXT_PUBLIC_TEMPO_PART_LECTURE ?? "0",
	PATH: process.env.PATH,
	NEXT_PUBLIC_TEMPO_PART_GUIDE: process.env.NEXT_PUBLIC_TEMPO_PART_GUIDE ?? "0",
	NEXT_PUBLIC_TEMPO_PART_HOBBY: process.env.NEXT_PUBLIC_TEMPO_PART_HOBBY ?? "0",
	NEXT_PUBLIC_TEMPO_PART_CALM: process.env.NEXT_PUBLIC_TEMPO_PART_CALM,
	NEXT_PUBLIC_TEMPO_PART_FOCUS: process.env.NEXT_PUBLIC_TEMPO_PART_FOCUS,
	NEXT_PUBLIC_TEMPO_PART_WORKSHOP: process.env.NEXT_PUBLIC_TEMPO_PART_WORKSHOP ?? "0",
	NEXT_PUBLIC_TEMPO_PART_WAYS: process.env.NEXT_PUBLIC_TEMPO_PART_WAYS ?? "0",
	NEXT_PUBLIC_TEMPO_PART_AGENT_GIVE: process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_GIVE ?? "0",
	NEXT_PUBLIC_TEMPO_PART_AGENT_YES: process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_YES ?? "0",
	NEXT_PUBLIC_TEMPO_PART_AGENT_CONNECT: process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_CONNECT ?? "0",
	NEXT_PUBLIC_TEMPO_PART_AGENT_KNOWS: process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_KNOWS ?? "0",
	NEXT_PUBLIC_TEMPO_PART_AGENT_BOX: process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_BOX ?? "0",
	NEXT_PUBLIC_TEMPO_PART_AGENT_WHEN: process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_WHEN ?? "0",
	NEXT_PUBLIC_TEMPO_PART_AGENT_IF: process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_IF ?? "0",
	NEXT_PUBLIC_TEMPO_PART_AGENT_NEXT: process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_NEXT ?? "0",
	NEXT_PUBLIC_TEMPO_PART_REMINDERS: process.env.NEXT_PUBLIC_TEMPO_PART_REMINDERS ?? "0",
	NEXT_PUBLIC_TEMPO_PART_AGENTROOM: process.env.NEXT_PUBLIC_TEMPO_PART_AGENTROOM ?? "0",
	NEXT_PUBLIC_TEMPO_PART_AGENTTALK: process.env.NEXT_PUBLIC_TEMPO_PART_AGENTTALK ?? "0",
	NEXT_PUBLIC_TEMPO_PART_SENDTASK: process.env.NEXT_PUBLIC_TEMPO_PART_SENDTASK ?? "0",
	NEXT_PUBLIC_TEMPO_PART_NEWLOOK: process.env.NEXT_PUBLIC_TEMPO_PART_NEWLOOK ?? "0",
	NEXT_PUBLIC_TEMPO_PART_DICTATION: process.env.NEXT_PUBLIC_TEMPO_PART_DICTATION ?? "0",
	TEMPO_EAR_FILES: "skip",
	NEXT_PUBLIC_TEMPO_PART_LINKS: process.env.NEXT_PUBLIC_TEMPO_PART_LINKS ?? "0",
	NEXT_PUBLIC_TEMPO_PART_WORKFLOWS: process.env.NEXT_PUBLIC_TEMPO_PART_WORKFLOWS ?? "0",
	HOME: root,
	NEXT_TELEMETRY_DISABLED: "1",
	TEMPO_SURFACE: "invite-beta",
	TEMPO_BETA_OPEN_PAGES: "1",
	BETA_ALLOWLIST_EMAILS: "local@example.invalid",
	NEXT_PUBLIC_DATA_BACKEND: "insforge",
	...(process.env.NEXT_PUBLIC_DOMAINS ? { NEXT_PUBLIC_DOMAINS: process.env.NEXT_PUBLIC_DOMAINS } : {}),
	NEXT_PUBLIC_TEMPO_PART_FEEDBACK: process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK,
	NEXT_PUBLIC_INSFORGE_URL: `https://127.0.0.1:${ports.insforge}`,
	NEXT_PUBLIC_INSFORGE_ANON_KEY: "local-test",
	NEXT_PUBLIC_CONVEX_URL: `http://127.0.0.1:${ports.convex}`,
	AI_PROVIDER: "fake",
	...(process.env.NEXT_PUBLIC_TEMPO_CREW === "1" ? { NEXT_PUBLIC_TEMPO_CREW: "1" } : {}),
	NODE_EXTRA_CA_CERTS: join(root, "local.crt"),
	...(allParts ? Object.fromEntries(parts.map(({ flag }) => [flag, process.env[flag] ?? (!sitePartsOnly || (testSiteParts as readonly string[]).includes(flag) ? "1" : "0")])) : {}),
};
/** Which check failed, and where. Never the values: an assertion can hold saved text or a code. */
function failure(error: unknown) {
	if (!(error instanceof Error)) return "UI assertion failed";
	const message = error.message.replaceAll(/\x1b\[[0-9;]*m/g, "");
	if (/^(HTTP |redirect |diagnostics |missing |overflow )/.test(message)) return message;
	// "waitFor: Timeout 30000ms exceeded" or "expect(locator).toHaveCount(expected) failed".
	const call = /^([a-zA-Z.]+): Timeout/.exec(message)?.[1] ?? /\)\.((?:not\.)?to[A-Z][a-zA-Z]+)\(/.exec(message)?.[1];
	const target = /^\s*(?:-\s*waiting for|Locator:)\s*(.+)$/m.exec(message)?.[1].slice(0, 160);
	const lines = [...(error.stack ?? "").matchAll(/scripts\/((?:walk\/)?[a-z-]+\.ts):(\d+)/g)].map((m) => `${m[1]}:${m[2]}`);
	return [
		/time(?:d )?out/i.test(message) ? "timed out" : "UI assertion failed",
		call && "in " + call,
		target && "on " + target,
		// The line that failed first, then the lines of the step that led to it.
		lines.length && "at " + [...new Set(lines)].slice(0, 3).join(" < "),
	]
		.filter(Boolean)
		.join(" ");
}
function run(...cmd: string[]) {
	const result = Bun.spawnSync(cmd, { env, stdout: "pipe", stderr: "pipe" });
	if (!result.success)
		throw Error(cmd.slice(0, cmd[0] === "bun" ? 5 : 1).join(" ") + " exited " + result.exitCode);
}

async function database() {
	run(pg("initdb"), "-D", root + "/data", "-U", "postgres", "-A", "trust", "--locale=C", "-E", "UTF8");
	run(
		pg("pg_ctl"),
		"-D",
		root + "/data",
		"-l",
		root + "/pg.log",
		"-o",
		`-k '${root}' -h '' -p ${ports.pg}`,
		"-w",
		"start",
	);
	const connect = (database: string) =>
		new SQL({
			adapter: "postgres",
			path: `${root}/.s.PGSQL.${ports.pg}`,
			username: "postgres",
			database,
			max: 1,
		});
	const admin = connect("postgres");
	await admin`create database tempo_test`;
	await admin.close();
	const db = connect("tempo_test");
	try {
		await db.unsafe(await Bun.file("scripts/insforge-local/stub.sql").text()).simple();
		await db`set role project_admin`;
		for (const name of readdirSync("insforge/migrations")
			.filter((n) => n.endsWith(".sql"))
			.sort()) {
			try {
				await db.unsafe(await Bun.file("insforge/migrations/" + name).text()).simple();
			} catch {
				throw Error("migration " + name);
			}
		}
	} finally {
		await db.close();
	}
}

// The local InsForge and the older login, on this tree's ports. It is the same stand-in as
// tests/e2e/flow-insforge.ts, which keeps its fixed ports for flow-local.sh. Auth is simulated. Every
// read, write, grant, function and row rule runs in the disposable Postgres.
const serviceFunctions = new Set([
	"agent_next",
	"agent_knows",
	"workflow_clock",
	"workflow_when",
	"agent_connect",
	"part_agent_yes",
	"ways_link",
	"part_ways",
	"crew",
	"crew_tick",
	"agent_link",
	"part_agentroom",
	"part_agenttalk_state",
	"part_sendtask",
	"part_links",
	"part_workflows",
	"executor_cleanup",
	"crew_history",
	"crew_limit",
	"crew_search",
	"crew_member",
	"crew_journal",
	...(process.env.NEXT_PUBLIC_TEMPO_PART_WORKSHOP === "1" ? ["flow_workshop", "workshop_read"] : []),
	"room",
	"connect_job",
	"executor_cleanup",
	"session_retry",
	"connect_tokens",
	"connect_library",
	"connect_needs_you",
	"first_words",
	"ai_budget",
	"ai_key",
	"answer_settings",
	"answer_write",
	"flow_private",
	"flow_quiet",
	"chat_thread",
	"chat_extras",
	...(process.env.NEXT_PUBLIC_TEMPO_PART_ANSWERS === "1" ? ["part_answers"] : []),
	"source_store",
	"source_context",
	"source_vector_search",
	"flow_proposal",
	"part_feedback_op",
	...(process.env.NEXT_PUBLIC_TEMPO_PART_HOBBY === "1" ? ["part_roadmap_op"] : []),
	"flow_access",
	"age_statement",
	"dashboard_access",
	"dashboard_message",
	"flow_reminders",
	...walkAreas.map((area) => "flow_" + area),
]);
const tables = new Set([...Object.keys(readable), "profiles", "account_gate", "life_domains"]);
const functions = new Set([
	"domain_labels",
	"my_things",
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

async function fixture(cert: string, key: string, cluster: string, service: string) {
	const db = new SQL({
		adapter: "postgres",
		path: `${cluster}/.s.PGSQL.${ports.pg}`,
		database: "tempo_test",
		username: "postgres",
		max: 8,
	});
	const [config] = await db`show data_directory`;
	assert.equal(config.data_directory, cluster + "/data");
	// Direct chat steps run in this process, outside the local web server.
	// Read the same notice receipt the browser created, including the account gate.
	firstWordsStore.read = async (uid) => {
		const [row] = await db`select public.first_words(${uid}::uuid, 'read', ${VERSION}) as receipt`;
		return row.receipt;
	};
	const users = new Map<
		string,
		{ id: string; email: string; emailVerified: boolean }
	>();
	const sessions = new Map<string, string>();
	const inbox = new Map<string, string>();
	const errors: string[] = [];
	const executed = new Set<string>();
	const run = crypto.randomUUID();
	for (const name of ["a", "b", "pending", "admin", "target", ...manualAccounts]) {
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
			// With every part on, the server may ask each function the database gives it.
			assert((admin && allParts) || (admin ? serviceFunctions : functions).has(name));
			const args = Object.entries(body).map(
				([k, v]) =>
					identifier(k) +
					" => " +
					(v === null ? "NULL" : bind(v) + (typeof v === "object" ? "::text::jsonb" : "")),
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
	for (const { id } of users.values())
		await db`update account_gate set legacy_convex_id=${"local-" + id} where user_id=${id}`;
	const legacy = serve({
		hostname: "127.0.0.1",
		port: ports.convex,
		async fetch(req) {
			const path = new URL(req.url).pathname;
			if (
				path === "/pair" &&
				req.headers.get("host") === new URL(legacyOrigin).host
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
	});
	let fault: "insforge" | "account_gate" | null = null;
	const server = serve({
		hostname: "127.0.0.1",
		port: ports.insforge,
		tls: { cert, key },
		async fetch(req) {
			const url = new URL(req.url);
			const headers = {
				"Access-Control-Allow-Origin": req.headers.get("origin") === app ? app : beta,
				"Access-Control-Allow-Headers":
					req.headers.get("access-control-request-headers") ||
					"authorization,content-type",
				"Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
			};
			const json = (value: unknown, status = 200) =>
				Response.json(value, { headers, status });
			if (fault === "insforge" || (fault === "account_gate" && url.pathname === "/api/database/records/account_gate"))
				return json({}, 503);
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
				if (req.method === "POST" && url.pathname === "/api/database/records/tasks" &&
					req.headers.get("x-walk-throttle") === body.id)
					return json({ message: "Please wait", id: body.id }, 429);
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
					(error as Error).name;
				errors.push(message);
				console.error(message);
				return json({ message: "fixture database error" }, 400);
			}
		},
	});
	return {
		failInsforge(next: typeof fault) { fault = next; },
		db,
		inbox,
		users,
		issue,
		errors,
		executed,
		functions,
		// RoomComposer sends chat only. A local rule makes real mentions need a decision.
		async requireApproval(uid: string, room: string) {
			const [row] =
				await db`select public.room(${uid},'rule_add',${JSON.stringify({ room, from_handle: "*", to_handle: "coach", verbs: ["chat"], needs_approval: true })}::text::jsonb) as result`;
			assert(row.result.ok);
		},
		async close() {
			legacy.stop(true);
			server.stop(true);
			await db.close();
		},
	};
}

const beta = `http://localhost:${ports.web}`,
	app = `http://localhost:${ports.web + 1}`,
	legacyOrigin = `http://localhost:${ports.convex}`;
// Visit every fixed destination in the member palette, including the desktop rail.
const destinations = [...betaScreens].filter(
	(key) => key !== "onboarding" && !routes[key].path.includes(":"),
);
/** Screens that a pending account gets 404 for. */
const hidden: Screen[] = ["chat", "jobs", "rooms", "room", "needsYou", "agentMap", "aiKeys", "guide"];
// Some are also steps of the older shell below, so here they get their own names.
const menuLabel = (key: Screen) => (hidden.includes(key) ? "menu " + routes[key].path.slice(1) : routes[key].path.slice(1));
const screens = destinations.map(menuLabel);
const steps = wanted.length ? [
	"sign-in",
	"verify",
	"login",
	"first words",
	"onboarding",
	...areaSteps.map((s) => s.label),
] : [
	"pending",
	"pending chat and jobs",
	"pending wave 3",
	"replay form",
	"sign-in",
	"verify",
	"wrong code",
	"login",
	"first words",
	"used code",
	"onboarding",
	"add task",
	"edit task",
	"plan",
	"reload plan",
	"add note",
	"edit note",
	...screens,
	"beta chat",
	"beta chat answer",
	"beta rooms",
	"beta create room",
	"beta room reload",
	"beta room from the list",
	"beta room other account",
	"beta needs-you",
	"beta settings/ai-keys",
	"wave 3 unknown op",
	"proposal accept",
	"proposal undo",
	"proposal other account",
	...areaSteps.map((s) => s.label),
	"tick",
	"OTP alone",
	"paired identity",
	"chat",
	"upload",
	"fake answer",
	"citation",
	"read aloud",
	"history reopen",
	"archive",
	"rooms",
	"create room",
	"approval rule",
	"mention",
	"needs-you",
	"approve",
	"decline",
	"settings/ai-keys",
	"enter key",
	"remove key",
	"logout",
	"protected page",
	"diagnostics",
];
// TEMPO_WALK_LIST=1 names every step and runs none, so that a split walk can prove that nothing was left out.
if (process.env.TEMPO_WALK_LIST) {
	console.log(widths.flatMap((w) => steps.map((s) => `${w} ${s}`)).join("\n"));
	process.exit(0);
}
const reports = new Map<string, string>();
const diagnostics: string[] = [];
// TEMPO_WALK_REPORT=<file> gets one line for each result, and nothing a step prints itself. Its last line, END and
// the exit code, is written after everything is closed: a walk without it was killed.
function note(text: string) {
	if (process.env.TEMPO_WALK_REPORT) appendFileSync(process.env.TEMPO_WALK_REPORT, text + "\n");
}
function report(key: string, status: string) {
	reports.set(key, status);
	const [state, reason] = status.split(" | ");
	console.log(state + " " + key + (reason ? " — " + reason : ""));
	note(state + " " + key);
}
/** Accepted proposal per tester, so the second walk can try the first one's. */
const proposed = new Map<string, string>();
type LocalServer = Awaited<ReturnType<typeof fixture>>;
let server: LocalServer | undefined;
let browser: Browser | undefined;
async function walk(width: number, name: string, server: LocalServer, browser: Browser) {
	const prefix = width + " ";
	const start = diagnostics.length;
	let current = "setup";
	const context = async () => {
		const ctx = await browser.newContext({
			ignoreHTTPSErrors: true,
			viewport: { width, height: width === 390 ? 844 : 900 },
			serviceWorkers: "block",
		});
		ctx.setDefaultTimeout(15000);
		await ctx.route("**/*", (r) =>
			[app, beta, legacyOrigin, env.NEXT_PUBLIC_INSFORGE_URL].includes(
				new URL(r.request().url()).origin,
			)
				? r.continue()
				: r.abort(),
		);
		const record = (event: string) => diagnostics.push(`${prefix}${current} ${event}`);
		await ctx.routeWebSocket("**/*", (ws) => {
			record("blocked socket");
			ws.close();
		});
		const p = await ctx.newPage();
		// Never persist bodies, query strings, credential values or arbitrary console text.
		const path = (url: string) => (url.startsWith("http") ? new URL(url).pathname : "inline");
		p.on("console", (m) => {
			if (m.type() === "error") {
				const status = m.text().match(/status of \d+/)?.[0] ?? "error";
				record(`console ${path(m.location().url)} ${status}`);
			}
		});
		p.on("pageerror", () => record(`page error ${path(p.url())}`));
		p.on("response", (r) => {
			if (r.status() >= 400) record(`${r.status()} ${path(r.url())}`);
		});
		p.on("requestfailed", (r) => record(`failed ${path(r.url())} ${r.failure()?.errorText}`));
		return p;
	};
	const page = await context();
	// Bun can stall reading chunked gzip through Playwright's request client.
	// Keep Chromium's own compression negotiation unchanged.
	const requestHeaders = { "accept-encoding": "identity" };
	/** A same-origin POST with the browser's own cookies. */
	async function post(path: string, body: Record<string, unknown>) {
		const response = await page.request.post(beta + path, {
			headers: { ...requestHeaders, "content-type": "application/json", "x-tempo-session": "1" },
			data: body,
		});
		return { status: response.status(), data: await response.json().catch(() => null) };
	}
	const replay = await context();
	const button = (name: string, p = page) => p.getByRole("button", { name, exact: true }).first();
	const step = async (label: string, action: () => Promise<unknown>, ...required: string[]) => {
		const depends = required.find((key) => reports.get(prefix + key) !== "PASS");
		if (depends) return report(prefix + label, "NOT RUN | requires " + depends);
		current = label;
		let result = "PASS";
		try {
			await action();
		} catch (e) {
			result = "FAIL | " + failure(e);
		}
		const shot = label === "used code" || label === "replay form" ? replay : page;
		try {
			await shot.screenshot({
				path: join(output, prefix.trim() + "-" + label.replaceAll(/[^a-z0-9.-]+/gi, "-") + ".jpg"),
				mask: [shot.locator("#otp-code,#aik-key,[data-testid=aik-hint]")],
				quality: 82,
				timeout: 10000,
			});
		} catch {
			result += " | screenshot unavailable";
			if (result.startsWith("PASS")) result = "FAIL | screenshot unavailable";
		}
		report(prefix + label, result);
	};
	async function open(path: string, origin = beta) {
		const response = await page.goto(origin + "/" + path);
		if (response?.status() !== 200) throw Error("HTTP " + response?.status());
		const actual = new URL(page.url()).pathname;
		if (actual !== "/" + path) throw Error("redirect " + actual);
	}
	async function ready() {
		await page.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
		await expect(page.locator(".tf [role=alert]")).toHaveCount(0);
	}
	async function pauseGuide() {
		const guide = page.locator("[data-welcome] dialog");
		// With every part on, Getting started asks first and the guide waits for its button.
		if (allParts && !await guide.isVisible()) return;
		await guide.getByRole("button", { name: "Later", exact: true }).click();
		await expect(guide).toBeHidden();
	}
	async function flow(path: string) {
		await open(path);
		await ready();
	}
	const user = server.users.get(name)!;
	const other = server.users.get(name === "a" ? "b" : "a")!;
	async function proposeAs(id: string, items: ProposalItem[], from: Proposal["from"] = { area: "coach", id: null }) {
		const [row] = await server.db`select public.flow_proposal(${id}, 'propose', ${JSON.stringify({ items, from })}::text::jsonb) as result`;
		if (!row.result.proposals) throw Error("missing proposals: " + row.result.error);
		return row.result.proposals as Proposal[];
	}
	const area: AreaWalk = {
		failInsforge: server.failInsforge,
		async signedInTab(existing) {
			const tab = existing ?? await context();
			await submit(tab, await request(tab, name));
			await tab.locator(".tf .content > fieldset[aria-busy=false]").waitFor();
			return tab;
		},
		page,
		width,
		beta,
		user,
		other,
		async signInManual() {
			const tester = "manual" + width;
			const tab = await context();
			await submit(tab, await request(tab, tester));
			return { tab, id: server.users.get(tester)!.id };
		},
		async signBackIn(otherAccount = false) {
			const tester = otherAccount ? (name === "a" ? "b" : "a") : name;
			await submit(page, await request(page, tester));
			await firstUse(page);
			await ready();
			// A second person on this browser can have their own unpaused first visit.
			if (env.NEXT_PUBLIC_TEMPO_PART_WELCOME === "1" && await page.locator(".tf[data-screen=today]").count()) {
				const guide = page.locator("[data-welcome] dialog");
				if (allParts && !await guide.count()) return;
				await guide.waitFor({ state: "attached" });
				if (await guide.locator("#welcome-title").count()) await pauseGuide();
			}
		},
		flow,
		navigate,
		button: (label) => button(label),
		rows: server.db,
		api: (key, op, input = {}) => post("/api/flow/" + key, { ...input, op }),
		propose: (items, from) => proposeAs(user.id, items, from),
		async tick(now) {
			const response = await fetch(beta + "/api/flow/tick", {
				method: "POST",
				headers: { [CRON_HEADER]: cronSecret },
				body: now === undefined ? undefined : JSON.stringify({ now }),
			});
			return { status: response.status, data: await response.json() };
		},
	};
	async function runAreas() {
		for (const { area: key, label, step: item } of areaSteps)
			await step(
				label,
				async () => {
					// A theme that was chosen on this device wins over the account's. Many steps set the account's theme in the
					// database, so no step starts with the choice of an earlier one.
					await page.evaluate(() => localStorage.removeItem("tempo-theme")).catch(() => {});
					await item.run(area);
				},
				...(item.needs ?? []).map((need) => `${key}: ${need}`),
			);
	}
	async function request(p: typeof page, user: string) {
		const email = server.users.get(user)!.email;
		// The app gives one person six codes an hour. Which areas share a run, and so a person, is not theirs to know:
		// here each sign-in counts as the first. The limit itself is proven in scripts/walk/access.ts ("too many tries").
		await server.db`delete from access_attempts where bucket in ('code', 'check')`;
		await p.goto(beta + "/sign-in?lang=en");
		await p.locator("input[type=email]").fill(email);
		await button("Request sign-in code", p).click();
		await p.locator("#otp-code").waitFor();
		await expect(p).toHaveURL(/\/sign-in\/verify/);
		const otp = server.inbox.get(email);
		assert(otp && /^\d{6}$/.test(otp));
		return otp;
	}
	async function submit(p: typeof page, code: string) {
		await p.locator("#otp-code").fill(code);
		await button("Verify code", p).click();
	}
	async function reject(p: typeof page, code: string) {
		await submit(p, code);
		await p.locator("#otp-error").filter({ hasText: "That code didn't work" }).waitFor();
		assert(!(await p.context().cookies()).some((c) => c.name === "insforge_access_token"));
	}
	if (!wanted.length) await step("pending", async () => {
		await submit(page, await request(page, "pending"));
		await page.getByText(/not on the list yet/).waitFor();
		await page.goto(beta + "/tasks");
		await expect(page).toHaveURL(/\/sign-in\?/);
		await expect(page.locator(".tf")).toHaveCount(0);
		await button("Use a different email").click();
		await page.locator("input[type=email]").waitFor();
	});
	if (!wanted.length) await step(
		"pending chat and jobs",
		async () => {
			await submit(page, await request(page, "pending"));
			await page.getByText(/not on the list yet/).waitFor();
			for (const path of ["chat", "jobs"]) {
				const response = await page.goto(beta + "/" + path);
				if (response?.status() !== 404) throw Error("HTTP " + response?.status());
				await expect(page.locator(".tf")).toHaveCount(0);
			}
			for (const path of ["/api/chat", ...flowAreas.map((area) => "/api/flow/" + area)]) {
				const { status } = await post(path, { op: "models" });
				if (status !== 403) throw Error("HTTP " + status + " " + path);
			}
		},
		"pending",
	);
	if (!wanted.length) await step(
		"pending wave 3",
		async () => {
			// Still signed in as the pending account from the step above.
			for (const key of hidden.slice(2)) {
				const path = routes[key].path.replace(":id", crypto.randomUUID());
				const response = await page.goto(beta + path);
				if (response?.status() !== 404) throw Error("HTTP " + response?.status() + " " + routes[key].path);
				await expect(page.locator(".tf")).toHaveCount(0);
			}
			for (const path of ["/api/rooms", "/api/ai-keys", ...wave3Areas.map((key) => "/api/flow/" + key)]) {
				const { status } = await post(path, { op: "list" });
				if (status !== 403) throw Error("HTTP " + status + " " + path);
			}
		},
		"pending chat and jobs",
	);
	await page.context().clearCookies();
	// Keep an independent verification form open before requesting the final code.
	await step("replay form", () => request(replay, name));
	await step("sign-in", async () => {
		await page.goto(beta + "/sign-in");
		await page.locator("input[type=email]").waitFor();
	});
	let code = "";
	await step("verify", async () => {
		code = await request(page, name);
	});
	await step("wrong code", () => reject(page, (code[0] === "0" ? "1" : "0") + code.slice(1)), "verify");
	await step(
		"login",
		async () => {
			await submit(page, code);
			await step("first words", async () => {
				await firstUse(page);
				const receipts = await server.db`select version, accepted_at from first_words where user_id=${user.id}`;
				assert.equal(receipts.length, 1);
				assert(receipts[0].accepted_at);
				await page.reload();
				await page.locator(".tf[data-screen]").waitFor();
				await expect(button("I understand")).toHaveCount(0);
			});
			await page.locator(".tf input[name=name]").waitFor();
			assert(!server.inbox.has(server.users.get(name)!.email));
		},
		"verify",
	);
	await step("used code", () => reject(replay, code), "login", "replay form");
	await replay.context().close();
	await step(
		"onboarding",
		async () => {
			await page.locator(".tf input[name=name]").fill("Walk");
			await button("Start my day").click();
			await page.locator("[data-screen=today] .content > fieldset").waitFor();
			if (env.NEXT_PUBLIC_TEMPO_PART_WELCOME === "1") await pauseGuide();
		},
		"login",
	);
	if (reports.get(prefix + "onboarding") !== "PASS") {
		await page.context().close();
		return;
	}
	if (wanted.length) {
		await runAreas();
		await page.context().close();
		return;
	}
	await step("add task", async () => {
		await flow("tasks");
		await page.locator("[name=task]").fill("Draft outline");
		await button("Add task").click();
		await button("Draft outline").waitFor();
	});
	await step(
		"edit task",
		async () => {
			await button("Draft outline").click();
			await page.locator("input[name=title]").fill("Review outline");
			await button("Save").click();
			await button("Review outline").waitFor();
			await page.reload();
			await button("Review outline").waitFor();
		},
		"add task",
	);
	await step("plan", async () => {
		await flow("plan");
		await page.locator("[name=aim]").fill("Finish outline");
		await button("Commit plan").click();
		await expect(page.locator(".saved")).toHaveText("Saved");
	});
	await step(
		"reload plan",
		async () => {
			await page.reload();
			await ready();
			await expect(page.locator("[name=aim]")).toHaveValue("Finish outline");
		},
		"plan",
	);
	await step("add note", async () => {
		await flow("notes/new");
		await page.locator("input[name=title]").fill("Outline");
		await button("Start blank").click();
		await button("Save page").waitFor();
	});
	await step(
		"edit note",
		async () => {
			await page.locator(".editor-head input").fill("Outline revised");
			await button("Save page").click();
			await expect(page.locator("[data-page-draft]")).toHaveCount(0);
			await flow("notes");
			await page.getByText("Outline revised", { exact: true }).first().waitFor();
		},
		"add note",
	);
	async function navigate(key: Screen) {
		const item = { ...routes[key], en: screenName(key) };
		const nav = page.locator(width === 390 ? ".dock" : ".rail nav");
		const link = (name: string) => nav.getByRole("button", { name, exact: true });
		if (key !== "command" && await link(item.en).isVisible()) await link(item.en).click();
		else {
			if (width === 390) await openPersonMenu(page);
			await page.locator(width === 390 ? ".topbar" : ".rail nav").getByRole("button", { name: "More", exact: true }).click();
			await page.locator("[role=dialog] .palette-list").getByRole("button", { name: item.en, exact: true }).click();
		}
		await expect(page).toHaveURL(beta + item.path);
		await page.locator(`.tf[data-screen="${key}"]`).waitFor();
		await ready();
		// The new look greets by name on Today, after the name of the page.
		await expect(page.locator(".page-head h1")).toHaveText(key === "today" && process.env.NEXT_PUBLIC_TEMPO_PART_NEWLOOK === "1" ? /^Today\. \S/ : item.en);
		if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth))
			throw Error("overflow " + item.path);
	}
	for (const key of destinations) await step(menuLabel(key), () => navigate(key));
	await step("beta chat", () => open("chat"));
	await step(
		"beta chat answer",
		async () => {
			await page.locator("[data-component=Composer] textarea").fill("Good morning");
			await button("Send").click();
			await page.getByText(/This is a test answer from the fake provider/).first().waitFor();
			const saved = await server.db`select m.role from messages m join conversations c on c.id = m.conversation_id
				where c.user_id = ${user.id} and m.deleted_at is null`;
			assert.equal(saved.length, 2);
		},
		"beta chat",
	);
	// These call the server when they open: they load, and their API answers.
	await step("beta rooms", async () => {
		const answered = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/rooms");
		await flow("rooms");
		assert.equal((await answered).status(), 200);
		await button("New room").waitFor();
	});
	const roomTitle = `Walk room ${width}`;
	const roomOpen = async () => {
		await page.locator('.tf[data-screen="room"]').waitFor();
		await ready();
		await page.locator("[data-component=RoomView] h1").filter({ hasText: roomTitle }).waitFor();
		if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw Error("overflow room");
	};
	let roomPath = "";
	await step(
		"beta create room",
		async () => {
			await button("New room").click();
			await page.getByLabel("Room name").fill(roomTitle);
			await button("Create room").click();
			await expect(page).toHaveURL(/\/rooms\/[0-9a-f-]{36}$/);
			roomPath = new URL(page.url()).pathname;
			await roomOpen();
		},
		"beta rooms",
	);
	await step(
		"beta room reload",
		async () => {
			const response = await page.reload();
			if (response?.status() !== 200) throw Error("HTTP " + response?.status());
			await expect(page).toHaveURL(beta + roomPath);
			await roomOpen();
		},
		"beta create room",
	);
	await step(
		"beta room from the list",
		async () => {
			await flow("rooms");
			await page.getByRole("link", { name: roomTitle }).click();
			await expect(page).toHaveURL(beta + roomPath);
			await roomOpen();
		},
		"beta create room",
	);
	await step(
		"beta room other account",
		async () => {
			const title = `Private room ${width}`;
			const [theirs] = await server.db`insert into rooms (user_id, title) values (${other.id}, ${title}) returning id`;
			await open("rooms/" + theirs.id);
			// The screen says that it isn't here, with a way back.
			await page.locator(".tf .content [role=alert]").waitFor();
			await page.locator(".tf").getByRole("link", { name: "All rooms" }).waitFor();
			await expect(page.locator("[data-component=RoomView]")).toHaveCount(0);
			await expect(page.getByText(title)).toHaveCount(0);
			await server.db`delete from rooms where id = ${theirs.id}`;
		},
		"beta rooms",
	);
	await step("beta needs-you", async () => {
		const answered = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/rooms");
		await flow("needs-you");
		assert.equal((await answered).status(), 200);
		await page.locator("[data-component=NeedsYou] h1").waitFor();
		await expect(page.locator("[data-component=ApprovalCard]")).toHaveCount(0);
	});
	await step("beta settings/ai-keys", async () => {
		const answered = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/ai-keys" &&
			r.request().postDataJSON()?.op === "list");
		await flow("settings/ai-keys");
		const response = await answered;
		assert.equal(response.status(), 200);
		assert.deepEqual((await response.json()).keys, []);
		await expect(page.locator(".who-row")).toHaveCount(4);
		await expect(page.getByText("Other saved keys", { exact: true })).toHaveCount(0);
	});
	await step("wave 3 unknown op", async () => {
		await flow("today");
		for (const key of wave3Areas)
			assert.deepEqual(await area.api(key, "nope", { u: other.id }), { status: 400, data: { error: "validation" } });
	});
	await step("proposal accept", async () => {
		const title = `Water the plants ${width}`;
		const [made] = await area.propose([{ kind: "task", title, payload: { title }, confidence: 0.95, why: "You said so" }]);
		const find = () => server.db`select id from tasks where user_id = ${user.id} and title = ${title} and deleted_at is null`;
		assert.equal((await find()).length, 0);
		const first = await area.api("capture", "proposals.accept", { id: made.id });
		const second = await area.api("capture", "proposals.accept", { id: made.id });
		assert.equal(first.status, 200);
		assert.equal(second.data.savedId, first.data.savedId);
		assert.deepEqual([...(await find())], [{ id: first.data.savedId }]);
		proposed.set(name, made.id);
		await flow("today");
		await page.getByText(title, { exact: true }).first().waitFor();
	});
	await step(
		"proposal other account",
		async () => {
			// The other tester's proposal, read as this tester. In the first walk it is a fresh one.
			const [theirs] = await proposeAs(other.id, [
				{ kind: "memory", title: "Private", payload: { content: "Private" }, confidence: 1, why: null },
			]);
			const { data } = await area.api("coach", "proposals.list", { u: other.id, userId: other.id });
			assert(!data.proposals.some((p: Proposal) => p.id === theirs.id));
			for (const id of [theirs.id, ...[...proposed].filter(([who]) => who !== name).map(([, id]) => id)])
				for (const op of ["accept", "reject", "undo"])
					assert.deepEqual(await area.api("coach", "proposals." + op, { id }), { status: 404, data: { error: "missing" } });
		},
		"proposal accept",
	);
	await step(
		"proposal undo",
		async () => {
			const out = await area.api("capture", "proposals.undo", { id: proposed.get(name) });
			assert.equal(out.data.proposal.status, "undone");
			assert.equal((await server.db`select 1 from tasks where user_id = ${user.id} and title = ${`Water the plants ${width}`} and deleted_at is null`).length, 0);
			await flow("today");
			await expect(page.getByText(`Water the plants ${width}`, { exact: true })).toHaveCount(0);
		},
		"proposal accept",
	);
	await runAreas();
	// After the areas: this wakes the coach at the real time, and by day its real message would still be on Today.
	await step("tick", async () => {
		await flow("today");
		const refused = await page.request.post(beta + "/api/flow/tick", { headers: requestHeaders });
		if (refused.status() !== 404) throw Error("HTTP " + refused.status());
		for (let i = 0; i < 2; i++) assert.deepEqual(await area.tick(), { status: 200, data: { ok: true, reach: "ok", jobs: "ok", updates: "ok" } });
	});
	await step("OTP alone", () => open("chat", app));
	await step("paired identity", async () => {
		await page.goto(legacyOrigin + "/pair");
		await page.getByText("Local identity paired").waitFor();
	});
	const prototype = (path: string) => open(path, app);
	await step("chat", async () => {
		await prototype("chat");
		await page.locator("[data-component=Composer] textarea").waitFor();
	});
	await step(
		"upload",
		async () => {
			await page.locator("input[type=file]").setInputFiles({
				name: "outline.txt",
				mimeType: "text/plain",
				buffer: Buffer.from("Cobalt outline for Thursday"),
			});
			await page
				.locator("[data-component=UploadChips]")
				.getByText(/outline.txt/)
				.waitFor();
		},
		"chat",
	);
	const practiceReply = /Start with one small step\. Based on/;
	await step(
		"fake answer",
		async () => {
			await page.locator("[data-component=Composer] textarea").fill("Cobalt outline");
			await button("Send").click();
			await page
				.getByText(practiceReply)
				.waitFor();
		},
		"chat",
	);
	await step(
		"citation",
		() =>
			page
				.locator(".tp-source-chips")
				.getByText(/outline.txt/)
				.waitFor(),
		"fake answer",
	);
	await step("read aloud", () => button("Read aloud").waitFor(), "fake answer");
	await step(
		"history reopen",
		async () => {
			await page.reload();
			await page.locator('button[title="Cobalt outline"]').click();
			await page
				.getByText(practiceReply)
				.waitFor();
		},
		"fake answer",
	);
	await step(
		"archive",
		async () => {
			await button("Archive: Cobalt outline").click();
			await button("Archived (1)").click();
			await expect(button("Archived (1)")).toHaveAttribute("aria-expanded", "true");
			await page.locator("[data-list=archived]").getByText("Cobalt outline").waitFor();
		},
		"history reopen",
	);
	await step("rooms", async () => {
		await prototype("rooms");
		await button("New room").waitFor();
	});
	await step(
		"create room",
		async () => {
			await button("New room").click();
			await page.getByLabel("Room name").fill("Outline room");
			await page.getByRole("checkbox", { name: /Coach/ }).check();
			await button("Create room").click();
			await expect(page).toHaveURL(/\/rooms\/.+/);
		},
		"rooms",
	);
	await step(
		"approval rule",
		async () => {
			await server.requireApproval(
				server.users.get(name)!.id,
				new URL(page.url()).pathname.split("/").at(-1)!,
			);
		},
		"create room",
	);
	await step(
		"mention",
		async () => {
			for (const message of ["@coach send the summary", "@coach send the outline"]) {
				await page.locator("main textarea").last().fill(message);
				await button("Send").click();
				await page.locator('[data-sender="human"]').filter({ hasText: message }).first().waitFor();
			}
		},
		"create room",
	);
	const messageCards = "[data-component=ApprovalCard]:not([data-reason=plan])";
	await step("needs-you", async () => {
		await prototype("needs-you");
		await page.locator("[data-component=NeedsYou] h1").waitFor();
		await expect(page.locator(messageCards)).toHaveCount(2);
		// What the agents want to write into the shared brief waits for a yes as well.
		const plan = page.locator("[data-component=ApprovalCard][data-reason=plan]");
		await expect(plan).toHaveCount(1);
		await expect(plan).toContainText("Decision: ");
	});
	for (const decision of ["Approve", "Decline"])
		await step(
			decision.toLowerCase(),
			async () => {
				const cards = page.locator(messageCards).getByRole("button", { name: decision, exact: true });
				await cards.first().waitFor();
				const before = await cards.count();
				await cards.first().click();
				await expect(cards).toHaveCount(before - 1);
				await page
					.getByText(decision === "Approve" ? "Approved." : "Declined. The agent was told.", { exact: true })
					.waitFor();
			},
			"mention",
			"needs-you",
		);
	await step("settings/ai-keys", async () => {
		await prototype("settings/ai-keys");
		await page.locator("#aik-key").waitFor();
	});
	await step(
		"enter key",
		async () => {
			const field = page.locator("#aik-key");
			await expect(field).toHaveAttribute("type", "password");
			await field.fill(crypto.randomUUID());
			assert(await field.evaluate((node: HTMLInputElement) => node.value.length === 36));
			await page.locator("#aik-label").fill("Disposable");
			await page.locator("#aik-models").fill("walk-model");
			await button("Add key").click();
			// The hidden names on Test and Remove also contain this label.
			await expect(page.getByTestId("aik-list").locator(".tp-setting-row__label bdi")).toHaveText(
				"Disposable",
			);
			await field.clear();
		},
		"settings/ai-keys",
	);
	await step(
		"remove key",
		async () => {
			await page
				.getByTestId("aik-list")
				.getByRole("button", { name: /^Remove/ })
				.click();
			await page.getByTestId("aik-empty").waitFor();
		},
		"enter key",
	);
	await step("logout", async () => {
		await flow("today");
		await (await signOutButton(page)).click();
		await page.locator("input[type=email]").waitFor();
	});
	await step(
		"protected page",
		async () => {
			await page.goto(beta + "/today");
			await expect(page).toHaveURL(/\/sign-in\?/);
			await expect(page.locator(".tf")).toHaveCount(0);
		},
		"logout",
	);
	await page.context().close();
	const count = diagnostics.length - start;
	report(prefix + "diagnostics", count ? "FAIL | diagnostics " + count + " events" : "PASS");
}
const children: Bun.Subprocess[] = [];
let stage = "build";
try {
	if (Bun.version !== "1.3.9") throw Error("requires Bun 1.3.9");
	for (const binary of ["openssl", pg("initdb"), pg("pg_ctl")]) {
		if (!Bun.which(binary)) throw Error("missing " + binary);
	}
	for (const filename of [".env", ".env.local", ".env.production", ".env.production.local"]) {
		if (existsSync(join("apps/web", filename)))
			throw Error("use a clean checkout without apps/web/" + filename);
	}
	run(
		"openssl",
		"req",
		"-x509",
		"-newkey",
		"rsa:2048",
		"-nodes",
		"-keyout",
		root + "/local.key",
		"-out",
		env.NODE_EXTRA_CA_CERTS,
		"-days",
		"1",
		"-subj",
		"/CN=localhost",
		"-addext",
		"subjectAltName=IP:127.0.0.1,DNS:localhost",
	);
	if (!process.env.TEMPO_WALK_BUILT) run("bun", "run", "--cwd", "apps/web", "build");
	else if (!existsSync("apps/web/.next/BUILD_ID")) throw Error("requires a build by TEMPO_WALK_BUILD_ONLY");
	if (process.env.TEMPO_WALK_BUILD_ONLY) {
		rmSync(root, { recursive: true });
		process.exit(0);
	}
	report(stage, "PASS");
	stage = "database";
	await database();
	server = await fixture(
		await Bun.file(env.NODE_EXTRA_CA_CERTS).text(),
		await Bun.file(root + "/local.key").text(),
		root,
		service,
	);
	report(stage, "PASS");
	stage = "servers";
	for (const [url, surface] of [
		[beta, "invite-beta"],
		[app, "app"],
	]) {
		const child = Bun.spawn(
			[
				"apps/web/node_modules/.bin/next",
				"start",
				"apps/web",
				"--hostname",
				"127.0.0.1",
				"-p",
				new URL(url).port,
			],
			{
				env: {
					...env,
					TEMPO_SURFACE: surface,
					INSFORGE_API_KEY: service,
					TEMPO_CRON_SECRET: cronSecret,
					BYOK_ENCRYPTION_KEY: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64"),
				},
				stdout: "ignore",
				stderr: "ignore",
			},
		);
		children.push(child);
		for (let i = 0; ; i++) {
			await Bun.sleep(300);
			if (child.exitCode !== null || i > 100) throw Error("start");
			if (
				await fetch(url + "/api/health", { redirect: "manual" }).then(
					(r) => r.ok,
					() => false,
				)
			)
				break;
		}
	}
	report(stage, "PASS");
	stage = "browser";
	browser = await chromium.launch({
		executablePath: Bun.which("chromium") ?? undefined,
		// The guide is drawn in 3D and speaks. A machine without a graphics or sound card does both in software.
		...(process.env.NEXT_PUBLIC_TEMPO_PART_GUIDE === "1" && { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-audio-output"] }),
	});
	report(stage, "PASS");
	for (const [width, name] of [
		[1280, "a"],
		[390, "b"],
	] as const) {
		if (!widths.includes(width)) continue;
		stage = width + " walk";
		await walk(width, name, server, browser);
	}
} catch (e) {
	const message = (e as Error).message.split("\n")[0];
	const missing = /^(missing |requires |use a clean|.*Executable doesn't exist)/.test(message);
	report(
		stage,
		(missing ? "NOT RUN" : "FAIL") +
			" | " +
			(stage.endsWith("walk") ? "browser interrupted: " + failure(e) : message.slice(0, 130)),
	);
} finally {
	for (const key of [
		"build",
		"database",
		"servers",
		"browser",
		...widths.flatMap((w) => steps.map((s) => w + " " + s)),
	])
		if (!reports.has(key))
			report(key, "NOT RUN | " + (reports.has(stage) ? stage + " unavailable" : "onboarding unavailable"));
	await Bun.write(join(output, "diagnostics.txt"), [...diagnostics, ...(server?.errors ?? [])].join("\n"));
	await Bun.write(join(output, "results.json"), JSON.stringify(Object.fromEntries(reports), null, 2));
	console.log(output);
	if ([...reports.values()].some((r) => r !== "PASS")) process.exitCode = 1;
	await browser?.close();
	for (const child of children) {
		child.kill();
		await child.exited;
	}
	await server?.close();
	if (existsSync(root + "/data/postmaster.pid"))
		run(pg("pg_ctl"), "-D", root + "/data", "-m", "fast", "stop");
	rmSync(root, { recursive: true });
	note("END " + (process.exitCode ?? 0));
}
