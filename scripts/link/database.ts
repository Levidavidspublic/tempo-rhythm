// The link's throwaway Postgres 16. Socket only: nothing on the network can reach it.
import { SQL } from "bun";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ports } from "./ports";

const PG_BIN = process.env.PG_BIN ?? "/usr/lib/postgresql/16/bin";
const DB = "tempo_link";

/** The four invented accounts that are always there. Other people sign up. */
export const accountNames = ["a", "b", "pending", "admin"] as const;
export type Account = { id: string; name: (typeof accountNames)[number]; email: string };
export const addressOf = (name: string, run: string) => `${name}-${run}@example.invalid`;

function pg(tool: string, ...args: string[]) {
	const result = Bun.spawnSync([join(PG_BIN, tool), ...args], {
		env: { PATH: process.env.PATH, LC_ALL: "C" },
		stdout: "ignore",
		stderr: "ignore",
	});
	return result.exitCode;
}

const connect = (dir: string, database: string, max = 1) =>
	new SQL({ adapter: "postgres", path: `${dir}/.s.PGSQL.${ports.postgres}`, username: "postgres", database, max });

const running = (dir: string) => existsSync(join(dir, "data/PG_VERSION")) && pg("pg_ctl", "-D", join(dir, "data"), "status") === 0;

export function stopPostgres(dir: string) {
	if (running(dir) && pg("pg_ctl", "-D", join(dir, "data"), "-m", "fast", "-w", "stop") !== 0)
		throw Error("Postgres did not stop. Its folder is " + dir);
}

/** Starts the cluster in `dir`, and makes it first when it is not there. */
export async function startPostgres(dir: string) {
	const data = join(dir, "data");
	if (!existsSync(join(data, "PG_VERSION")) && pg("initdb", "-D", data, "-U", "postgres", "-A", "trust", "--locale=C", "-E", "UTF8") !== 0)
		throw Error("initdb failed");
	stopPostgres(dir); // Left over from a run that was killed.
	if (pg("pg_ctl", "-D", data, "-l", join(dir, "pg.log"), "-o", `-k '${dir}' -h '' -p ${ports.postgres}`, "-w", "start") !== 0)
		throw Error("Postgres did not start. Read " + join(dir, "pg.log"));
	const admin = connect(dir, "postgres");
	try {
		if (!(await admin`select 1 from pg_database where datname = ${DB}`).length) await admin.unsafe(`create database ${DB}`);
	} finally {
		await admin.close();
	}
	return connect(dir, DB, 8);
}

/** Which files still have to run. A file that changed after it ran cannot be repaired here. */
export function pendingMigrations(files: { name: string; hash: string }[], done: Map<string, string>) {
	const changed = files.filter((file) => done.has(file.name) && done.get(file.name) !== file.hash);
	if (changed.length)
		throw Error(`these migrations changed after they ran here: ${changed.map((f) => f.name).join(", ")}. Start with --fresh (the old data is kept beside it)`);
	return files.filter((file) => !done.has(file.name));
}

/** The stub, then every migration in name order. On a later start only the new ones run. */
export async function migrate(dir: string, tree: string) {
	const db = connect(dir, DB);
	try {
		await db`create schema if not exists link`;
		await db`create table if not exists link.migrations(name text primary key, hash text not null, at timestamptz not null default now())`;
		const folder = join(tree, "insforge/migrations");
		const paths = [
			join(tree, "scripts/insforge-local/stub.sql"),
			...readdirSync(folder).filter((name) => name.endsWith(".sql")).sort().map((name) => join(folder, name)),
		];
		const files = await Promise.all(
			paths.map(async (path) => {
				const text = await Bun.file(path).text();
				return { name: path.split("/").at(-1)!, text, hash: new Bun.CryptoHasher("sha256").update(text).digest("hex") };
			}),
		);
		const done = new Map<string, string>((await db`select name, hash from link.migrations`).map((row: { name: string; hash: string }) => [row.name, row.hash]));
		const pending = new Set(pendingMigrations(files, done).map((file) => file.name));
		for (const file of files) {
			if (!pending.has(file.name)) continue;
			if (file.name !== "stub.sql") await db`set role project_admin`;
			try {
				// One simple query, so the file and its record are saved together.
				await db.unsafe(`${file.text}\n;reset role;insert into link.migrations(name,hash) values('${file.name.replaceAll("'", "''")}','${file.hash}');`).simple();
			} catch (error) {
				throw Error(`migration ${file.name}: ${(error as Error).message.split("\n")[0]}`);
			}
		}
		return pending.size;
	} finally {
		await db.close();
	}
}

/** Makes the four accounts once. Later starts leave them, and everything they saved, as they are. */
export async function seed(db: SQL, run: string): Promise<Account[]> {
	const accounts: Account[] = [];
	for (const name of accountNames) {
		const email = addressOf(name, run);
		const id = await db.begin(async (tx) => {
			const [old] = await tx`select id from auth.users where email = ${email}`;
			if (old) return old.id as string;
			const [made] = await tx`insert into auth.users(email, email_verified) values(${email}, true) returning id`;
			if (name !== "pending") await tx`update public.account_gate set approval_status = 'approved' where user_id = ${made.id}`;
			if (name === "admin") await tx`update public.account_gate set role = 'admin' where user_id = ${made.id}`;
			// They signed up with the age statement. A folder that is older than that step has no place for it yet.
			const [age] = await tx`select to_regclass('public.age_statements') is not null as there`;
			if (age.there) await tx`insert into public.age_statements(user_id, confirmed_at) values(${made.id}, now())`;
			await tx`delete from public.profiles where user_id = ${made.id}`; // The first sign-in makes it.
			return made.id as string;
		});
		accounts.push({ id, name, email });
	}
	return accounts;
}
