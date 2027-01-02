// Serves one checkout as a private test link, on one port, with a throwaway local database.
//   bun scripts/tempo-link.ts [tree]           start it (Ctrl-C stops it). The test data is kept
//   bun scripts/tempo-link.ts [tree] --fresh   start empty. The old data is moved aside, never deleted
//   bun scripts/tempo-link.ts [tree] --check   start on separate data, sign up and sign in with a browser, exit 0 or 1
// Do not put it behind the machine's lock: it stays up. It waits for its turn by itself, for the build only.
// Optional: TEMPO_LINK_DIR (the data folder), and TEMPO_LINK_ORIGIN for a forwarder that hides the public
// address. TEMPO_LINK_PORT, TEMPO_LINK_APP_PORT, TEMPO_LINK_INSFORGE_PORT and TEMPO_LINK_PG_PORT move the ports for a
// test beside a running link. Use a separate checkout and TEMPO_LINK_DIR. DEEPINFRA_API_KEY switches the real
// model on. The link always listens on 127.0.0.1 only.
import { serve, type SQL, type Subprocess } from "bun";
import { chmodSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, readlinkSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { CRON_HEADER } from "../apps/web/lib/surface";
import { aiEnv, DAILY_USD, hasRealModel, proveBudget, REAL_MODEL } from "./link/ai";
import { check } from "./link/check";
import { addressOf, migrate, seed, startPostgres, stopPostgres } from "./link/database";
import { INBOX_PATH, makeFront, openDoor, readLinkOrigin, toSameOrigin } from "./link/front";
import { git, linkHash, lockBuild } from "./link/git";
import { makeInbox, makeInsforge } from "./link/insforge";
import { portProblem, ports, portsMoved } from "./link/ports";
import { readState } from "./link/state";

const PORT = ports.front;
const APP = `http://127.0.0.1:${ports.app}`;
const INSFORGE = `https://127.0.0.1:${ports.insforge}`;
const USUAL_DIR = "/home/user/w/link";

const flags = process.argv.slice(2).filter((arg) => arg.startsWith("--"));
const [treeArg = ".", ...extra] = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
if (extra.length || flags.some((flag) => !["--fresh", "--check"].includes(flag))) {
	console.error("usage: bun scripts/tempo-link.ts [tree] [--fresh] [--check]");
	process.exit(2);
}
const checking = flags.includes("--check");
const tree = resolve(treeArg);
const base = resolve(process.env.TEMPO_LINK_DIR ?? USUAL_DIR);
// The port keeps a second copy away from the running link's database. On other ports only the folder can.
const realPath = (path: string) => (existsSync(path) ? realpathSync(path) : path);
let publicOrigin: string | undefined;
try {
	publicOrigin = readLinkOrigin(process.env.TEMPO_LINK_ORIGIN);
} catch {
	console.error("TEMPO_LINK_ORIGIN is not a readable address.");
	process.exit(2);
}
const problem = portProblem() ?? (portsMoved && realPath(base) === realPath(USUAL_DIR) ? "moved ports need their own data folder: set TEMPO_LINK_DIR" : null);
if (problem) {
	console.error(problem);
	process.exit(2);
}
// A check uses its own data, so it never touches what a person saved.
const dir = join(base, checking ? "check" : "live");
const origin = `http://localhost:${PORT}`;
const real = hasRealModel(process.env);
const say = (line: string) => console.log(line);

const children = new Set<Subprocess>();
const closers: (() => unknown)[] = [];
let stopping: Promise<void> | undefined;

/** Stops everything this script started, newest first. Safe to call twice. */
function stop() {
	stopping ??= (async () => {
		for (const close of closers.reverse()) {
			try {
				await close();
			} catch (error) {
				console.error("while stopping: " + (error as Error).message);
				process.exitCode = 1;
			}
		}
	})();
	return stopping;
}
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
	process.on(signal, () => {
		if (!stopping) say("Stopping...");
		stop().then(() => process.exit(process.exitCode ?? 0));
	});

/** Each child leads its own process group, so stopping it also stops what it started. */
function start(cmd: string[], env: Record<string, string | undefined>, log: string) {
	if (stopping) throw Error("stopping");
	const out = openSync(log, "a", 0o600);
	const child = Bun.spawn(cmd, { cwd: tree, env, stdin: "ignore", stdout: out, stderr: out, detached: true });
	children.add(child);
	child.exited.then(() => children.delete(child));
	return child;
}
async function stopChildren() {
	for (const child of [...children]) {
		const signal = (name: NodeJS.Signals) => {
			try {
				process.kill(-child.pid, name);
			} catch {} // It has already gone.
		};
		signal("SIGTERM");
		if (!(await Promise.race([child.exited.then(() => true), Bun.sleep(8000).then(() => false)]))) {
			signal("SIGKILL");
			await child.exited;
		}
	}
}

/** The stand-in speaks HTTPS to the app's server only, because the app refuses a plain address. */
function certificate() {
	const cert = join(dir, "local.crt");
	const key = join(dir, "local.key");
	const quiet = { env: { PATH: process.env.PATH }, stdout: "ignore", stderr: "ignore" } as const;
	if (!existsSync(key) || !existsSync(cert) || !Bun.spawnSync(["openssl", "verify", "-CAfile", cert, cert], quiet).success) {
		const made = Bun.spawnSync(
			["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", cert, "-days", "365", "-subj", "/CN=localhost", "-addext", "subjectAltName=IP:127.0.0.1"],
			quiet,
		);
		if (!made.success) throw Error("openssl could not make the local certificate");
		chmodSync(key, 0o600);
	}
	return { cert: readFileSync(cert, "utf8"), key: readFileSync(key, "utf8"), path: cert };
}

/** The command that waits for this machine's turn to do heavy work. Empty elsewhere, or when we have it. */
function buildTurn() {
	const at = (name: string) => join(dirname(base), name);
	const held = readdirSync("/proc/self/fd").some((fd) => {
		try {
			return [at("heavy.lock"), at("heavy.2.lock")].includes(readlinkSync("/proc/self/fd/" + fd));
		} catch {
			return false;
		}
	});
	if (held) return [];
	if (existsSync(at("heavy"))) return [at("heavy")];
	return existsSync(at("heavy.lock")) ? ["flock", at("heavy.lock")] : [];
}

async function build(env: Record<string, string | undefined>) {
	const marker = join(tree, "apps/web/.next/tempo-link.json");
	const wanted = JSON.stringify({ insforge: INSFORGE, code: linkHash(tree) });
	const built = existsSync(join(tree, "apps/web/.next/BUILD_ID"));
	if (!built || !existsSync(marker) || readFileSync(marker, "utf8") !== wanted) {
		say(built ? "Building the app again: the build there is from other code or for other ports." : "Building the app.");
		const log = join(dir, "build.log");
		const child = start([...buildTurn(), "bun", "run", "--cwd", "apps/web", "build"], env, log);
		if ((await child.exited) !== 0) throw Error("the build failed. Read " + log);
		writeFileSync(marker, wanted);
	}
	// Every use of the private address in the browser's files must be one the front server can route.
	const files = [...new Bun.Glob("**/*.js").scanSync(join(tree, "apps/web/.next/static"))];
	let routed = 0;
	for (const file of files) {
		const text = readFileSync(join(tree, "apps/web/.next/static", file), "utf8");
		if (toSameOrigin(text, INSFORGE) !== text) routed++;
	}
	if (!routed) throw Error("the build has no InsForge address, so the browser could not reach its data");
	return git(tree, "rev-parse", "--short", "HEAD").trim();
}

async function main() {
	if (Bun.version !== "1.3.9") throw Error("requires Bun 1.3.9");
	if (!existsSync(join(tree, "apps/web/node_modules/.bin/next"))) throw Error("no installed web app in " + tree);
	// Next reads these files by itself. They could point at a real service.
	for (const name of [".env", ".env.local", ".env.production", ".env.production.local"])
		if (existsSync(join(tree, "apps/web", name))) throw Error("use a checkout without apps/web/" + name);

	// Take the port first. A second copy stops here, before it can touch the database.
	let front: (req: Request) => Response | Promise<Response> = () =>
		new Response("Tempo is starting. Try again in a minute.", { status: 503, headers: { "retry-after": "10", "cache-control": "no-store" } });
	const listen = <T>(port: number, run: () => T) => {
		try {
			return run();
		} catch {
			throw Error(`port ${port} is in use. Is the link already running?`);
		}
	};
	const door = listen(PORT, () =>
		openDoor(PORT, (req, server) => {
			server.timeout(req, 0); // A thinking model can be quiet for minutes.
			return front(req);
		}),
	);
	closers.push(() => door.stop(true));

	// Hold through build and serving, even on a cache hit. Children stop before release.
	closers.push(lockBuild(tree));
	mkdirSync(base, { recursive: true, mode: 0o700 });
	if (flags.includes("--fresh") && existsSync(dir)) {
		stopPostgres(dir);
		const aside = `${dir}-old-${new Date().toISOString().replaceAll(/[:.]/g, "-")}`;
		renameSync(dir, aside);
		say("Starting empty. The old data is in " + aside);
	}
	mkdirSync(dir, { recursive: true, mode: 0o700 });
	const state = readState(dir);
	const tls = certificate();
	const env = {
		PATH: process.env.PATH,
		HOME: dir,
		NEXT_TELEMETRY_DISABLED: "1",
		TEMPO_SURFACE: "invite-beta",
		TEMPO_BETA_OPEN_PAGES: "1",
		// Must not be empty. The stand-in refuses the call that would approve this address, so everyone waits for the admin.
		BETA_ALLOWLIST_EMAILS: "local@example.invalid",
		NEXT_PUBLIC_DATA_BACKEND: "insforge",
		NEXT_PUBLIC_INSFORGE_URL: INSFORGE,
		NEXT_PUBLIC_INSFORGE_ANON_KEY: "local-test",
		NEXT_PUBLIC_CONVEX_URL: "https://convex.invalid",
		NODE_EXTRA_CA_CERTS: tls.path,
	};

	if (real) {
		await proveBudget(tree);
		say(`The daily AI limit of $${DAILY_USD} holds (invented spend, no network).`);
	}
	closers.push(stopChildren);
	const head = await build(env);

	if (stopping) return;
	closers.push(() => stopPostgres(dir));
	const db: SQL = await startPostgres(dir);
	closers.push(() => db.close());
	const added = await migrate(dir, tree);
	say(added ? `Database ready: ${added} new SQL files.` : "Database ready, with the data from last time.");
	const accounts = await seed(db, state.run);

	const service = state.serviceKey;
	const inbox = makeInbox(accounts.map((account) => account.email));
	const insforge = await makeInsforge(db, inbox, service, (line) => console.error(line));
	const standIn = listen(ports.insforge, () => serve({ hostname: "127.0.0.1", port: ports.insforge, tls: { cert: tls.cert, key: tls.key }, fetch: (req) => insforge(req, new URL(req.url)) }));
	closers.push(() => standIn.stop(true));

	const cron = crypto.randomUUID();
	const probe = AbortSignal.timeout(1000);
	if (await fetch(APP, { signal: probe, redirect: "manual" }).then(() => true, () => probe.aborted))
		throw Error(`port ${ports.app} is in use. Stop the program that has it`);
	const web = start(
		["apps/web/node_modules/.bin/next", "start", "apps/web", "--hostname", "127.0.0.1", "-p", new URL(APP).port],
		{ ...env, ...aiEnv(process.env), INSFORGE_API_KEY: service, TEMPO_CRON_SECRET: cron, BYOK_ENCRYPTION_KEY: state.byokKey },
		join(dir, "web.log"),
	);
	closers.push(stopChildren);
	for (let i = 0; ; i++) {
		if (stopping) return;
		if (web.exitCode !== null || i > 200) throw Error("the web app did not start. Read " + join(dir, "web.log"));
		if (await fetch(APP + "/api/health", { signal: AbortSignal.timeout(1000) }).then((r) => r.ok, () => false)) break;
		await Bun.sleep(300);
	}

	let last = "";
	const tick = async () => {
		const answer = await fetch(APP + "/api/flow/tick", { method: "POST", headers: { [CRON_HEADER]: cron }, signal: AbortSignal.timeout(55_000) })
			.then(async (r) => `${r.status} ${(await r.text()).slice(0, 200)}`)
			.catch(() => "no answer");
		if (answer !== last && !stopping) say(`Tick: ${answer}`);
		last = answer;
		return answer;
	};
	const firstTick = await tick();
	const timer = setInterval(tick, 60_000);
	closers.push(() => clearInterval(timer));

	front = makeFront({
		app: APP,
		insforgeAddress: INSFORGE,
		insforge,
		service,
		inbox,
		inboxKey: state.inboxKey,
		mailboxKey: state.mailboxKey,
		ai: real ? `${REAL_MODEL}, at most $${DAILY_USD} a day` : "fake model. The answers are canned",
		origin: publicOrigin,
	});
	const inboxUrl = `${origin}${INBOX_PATH}?key=${state.inboxKey}`;
	say(`
Tempo ${head} is up.
  App      ${origin}/sign-in
  Inbox    ${inboxUrl}
  AI       ${real ? `${REAL_MODEL}, at most $${DAILY_USD} a day` : "fake model"}
  Accounts ${accounts.map((account) => account.email).join("\n           ")}
  Data     ${dir}
Through a forwarded address, use the same paths. Ctrl-C stops everything.
`);

	if (checking) {
		if (!firstTick.startsWith("200 ")) throw Error("the tick answered " + firstTick);
		const gate = async (email: string): Promise<string | undefined> =>
			(await db`select g.approval_status from public.account_gate g join auth.users x on x.id = g.user_id where x.email = ${email}`)[0]?.approval_status;
		await check({ origin, inboxUrl, email: addressOf("a", state.run), admin: addressOf("admin", state.run), gate, shots: join(base, "shots"), real }, (close) => closers.push(close));
		return;
	}
	await web.exited;
	if (!stopping) throw Error("the web app stopped by itself. Read " + join(dir, "web.log"));
}

try {
	await main();
	if (checking && !stopping) say("CHECK PASS");
} catch (error) {
	// After Ctrl-C the steps that were running fail. That is not news.
	if (!stopping) {
		console.error((checking ? "CHECK FAIL " : "Tempo link: ") + (error as Error).message.replaceAll(/key=[0-9a-f]+/g, "key=..."));
		process.exitCode = 1;
	}
}
await stop();
process.exit(process.exitCode ?? 0);
