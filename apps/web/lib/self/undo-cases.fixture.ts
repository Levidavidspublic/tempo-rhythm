// What "undo this import" may and may not do, against the real SQL. scripts/walk/self.ts runs every case on its throwaway
// Postgres, and so can a script with a database of its own. Each case makes its own invented person.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { firstLines, importCalls, normalize, reviewMemories } from "./review";

/** Pairs the lead named. Browser “same” must imply the SQL save compare is same. */
export const SQL_PAIRS: [string, string][] = [
  ["I print 10² labels each morning", "I print 102 labels each morning"],
  ["Ａ", "A"],
  ["ﬁ", "fi"],
  ["café", "cafe\u0301"],
  ["שָׁלוֹם", "שלום"],
  ["likes  figs", "likes figs"],
  ["likes figs", "likes\u00a0figs"],
  ["I", "i"],
  ["I", "ı"],
  ["É", "é"],
  ["likes\tfigs", "likes figs"],
  ["  likes figs  ", "likes figs"],
];

const SAVE = (a: string, b: string) =>
  `select (lower(regexp_replace(btrim($a$${a}$a$),'\\s+',' ','g')) = lower(regexp_replace(btrim($b$${b}$b$),'\\s+',' ','g'))) as same`;

/** Throwaway Postgres: --locale=C, then C.utf8 or en_US.utf8 when that locale is there. */
export async function pairCases(log: (name: string) => void = () => {}) {
  mkdirSync("/tmp/fix-tempo-self-live", { recursive: true });
  const bin = process.env.PG_BIN || "/usr/lib/postgresql/16/bin";
  const locales = ["C"];
  const have = spawnSync("locale", ["-a"], { encoding: "utf8" }).stdout;
  if (/\bC\.utf8\b/i.test(have)) locales.push("C.utf8");
  else if (/\ben_US\.utf8\b/i.test(have)) locales.push("en_US.utf8");
  for (const locale of locales) {
    const root = mkdtempSync(join("/tmp/fix-tempo-self-live", "pairs-"));
    const data = join(root, "data");
    const sock = join(root, "sock");
    spawnSync("mkdir", ["-p", sock]);
    const init = spawnSync(join(bin, "initdb"), ["-D", data, "-U", "postgres", "-A", "trust", `--locale=${locale}`, "-E", "UTF8"], { encoding: "utf8" });
    if (init.status !== 0) {
      rmSync(root, { recursive: true, force: true });
      throw Error(`initdb ${locale}: ${init.stderr}`);
    }
    const start = spawnSync(join(bin, "pg_ctl"), ["-D", data, "-o", `-k ${sock} -c listen_addresses=''`, "-l", join(root, "log"), "-w", "start"], { encoding: "utf8" });
    if (start.status !== 0) {
      rmSync(root, { recursive: true, force: true });
      throw Error(`pg_ctl ${locale}: ${start.stderr}`);
    }
    try {
      const psql = join(bin, "psql");
      const envPsql = (sql: string) => {
        const out = spawnSync(psql, ["-X", "-q", "-t", "-A", "-h", sock, "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" });
        if (out.status !== 0) throw Error(out.stderr || sql);
        return out.stdout.trim();
      };
      for (const [a, b] of SQL_PAIRS) {
        const browser = normalize(a) === normalize(b);
        const sql = envPsql(SAVE(a, b)) === "t";
        if (browser && !sql) throw Error(`${locale}: browser same, SQL different: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
      }
      log(`pairs ${locale}`);
    } finally {
      spawnSync(join(bin, "pg_ctl"), ["-D", data, "-m", "fast", "stop"]);
      rmSync(root, { recursive: true, force: true });
    }
  }
}

type Row = Record<string, unknown>;
/** The tagged template of a database connection that may do everything. */
export type Db = (text: TemplateStringsArray, ...values: unknown[]) => PromiseLike<Row[]>;
type Reply = { error?: string; proposals: { id: string }[]; full?: boolean; over?: number; id?: string; memory: { id: string }; words: number; memories: number; skills: number };
type Brought = { memories?: string[]; words?: [string | null, string][]; skills?: [string, string][] };

async function person(db: Db) {
  const u = crypto.randomUUID();
  await db`insert into auth.users(id,email,email_verified) values(${u},${`${u}@example.invalid`},true)`;
  await db`update public.account_gate set approval_status='approved' where user_id=${u}`;
  const call = async (name: "flow_self" | "flow_coach" | "flow_proposal", op: string, a: object) => {
    const input = JSON.stringify(a);
    if (name === "flow_proposal") return (await db`select flow_proposal(${u},${op},${input}::text::jsonb) as r`)[0].r as Reply;
    const [row] = name === "flow_self" ? await db`select flow_self(${u},${op},${input}::text::jsonb) as r` : await db`select flow_coach(${u},${op},${input}::text::jsonb) as r`;
    return row.r as Reply;
  };
  const texts = async (rows: PromiseLike<Row[]>) => (await rows).map((r) => String(r.t)).sort();
  const me = {
    u,
    call,
    async bring({ memories = [], words = [], skills = [] }: Brought) {
      const id = crypto.randomUUID();
      const out = await call("flow_self", "import", {
        id,
        memories: memories.map((content) => ({ content })),
        words: words.map(([word, meaning]) => ({ word, meaning })),
        skills: skills.map(([name, body]) => ({ name, description: `About ${name}`, body })),
      });
      assert.equal(out.id, id);
      // The next import is a later one, also on a fast machine.
      await new Promise((done) => setTimeout(done, 3));
      return { id, out };
    },
    /** A paste on the screen: the list as it is shown, without the lines the person unticks, saved in its parts. */
    async paste(lines: string[], untick: string[] = []) {
      const { list, more } = firstLines(reviewMemories(lines.map((line) => `- ${line}`).join("\n"), "other", (await me.facts()).map((content) => ({ content }))));
      const id = crypto.randomUUID();
      for (const input of importCalls(id, list.map((c) => (untick.includes(c.content) ? { ...c, selected: false } : c))))
        assert.equal((await call("flow_self", "import", input)).id, id);
      return { id, more };
    },
    undo: ({ id }: { id: string }) => call("flow_self", "undo", { id }),
    /** What the Memory screen does with "Save correction", and without `old` with "Remember". */
    async type(content: string, old?: string) {
      const out = await call("flow_coach", "remember", { content, ...(old ? { replaces: await me.find(old) } : {}) });
      assert.equal(out.error, undefined);
    },
    async find(content: string) {
      const [row] = await db`select id from public.memories where user_id=${u} and content=${content} and deleted_at is null`;
      assert(row, "no such live fact");
      return String(row.id);
    },
    forget: async (content: string) => void (await db`update public.memories set deleted_at=1 where id=${await me.find(content)}`),
    facts: () => texts(db`select content as t from public.memories where user_id=${u} and deleted_at is null`),
    words: () => texts(db`select coalesce(word||' = ','')||meaning as t from public.self_words where user_id=${u} and deleted_at is null`),
    skills: () => texts(db`select name||': '||body as t from public.connect_skills where user_id=${u} and deleted_at is null`),
    /** The old wordings that the coach's guard holds back. */
    async gone() {
      const [row] = await db`select public.coach_gone(${u}) as r`;
      return (row.r as { gone: { said: string }[] }).gone.map((g) => g.said).sort();
    },
    size: async () => Number((await db`select public.self_words_size(${u}) as n`)[0].n),
    /** Rows that no import can make: more than 4,000 characters. */
    over: async () => {
      for (const c of "abcde") await db`insert into public.self_words(user_id,meaning,created_at) values(${u},${c.repeat(1000)},1)`;
    },
    standing: async () => Number((await db`select count(*) as n from public.self_imports where user_id=${u} and undone_at is null`)[0].n),
  };
  return me;
}
type Person = Awaited<ReturnType<typeof person>>;

const cases: Record<string, (me: Person) => Promise<void>> = {
  "a fact nobody touched goes, and what was there before stays": async (me) => {
    await me.type("Red apron");
    const wrong = await me.bring({ memories: ["Red apron", "Green door"] });
    assert.equal(wrong.out.memories, 1);
    await me.undo(wrong);
    assert.deepEqual(await me.facts(), ["Red apron"]);
    assert.deepEqual(await me.gone(), []);
  },
  "a correction into another fact of the same import stays": async (me) => {
    const one = await me.bring({ memories: ["Early dock", "Late dock", "Green door"] });
    await me.type("Late dock", "Early dock");
    await me.undo(one);
    assert.deepEqual(await me.facts(), ["Late dock"]);
    assert.deepEqual(await me.gone(), ["Early dock"]);
  },
  "an own fact corrected into an imported one stays corrected": async (me) => {
    await me.type("Old chalk");
    const one = await me.bring({ memories: ["Blue chalk"] });
    await me.type("Blue chalk", "Old chalk");
    await me.undo(one);
    assert.deepEqual(await me.facts(), ["Blue chalk"]);
    assert.deepEqual(await me.gone(), ["Old chalk"]);
  },
  "three corrections across two imports stay, in both orders of undo": async (me) => {
    for (const turn of [0, 1]) {
      const n = (text: string) => `${text} ${turn}`;
      const imports = [await me.bring({ memories: [n("Dock one"), n("Dock three")] }), await me.bring({ memories: [n("Dock two"), n("Dock four")] })];
      await me.type(n("Dock two"), n("Dock one"));
      await me.type(n("Dock three"), n("Dock two"));
      await me.type(n("Dock four"), n("Dock three"));
      if (turn) imports.reverse();
      for (const one of imports) {
        await me.undo(one);
        assert((await me.facts()).includes(n("Dock four")));
        assert.equal((await me.facts()).length, turn + 1);
      }
    }
    assert.deepEqual(await me.gone(), ["Dock one 0", "Dock one 1", "Dock three 0", "Dock three 1", "Dock two 0", "Dock two 1"]);
  },
  "a forgotten fact stays forgotten": async (me) => {
    const one = await me.bring({ memories: ["Green door", "Red apron"] });
    const two = await me.bring({ memories: ["Green door"] });
    await me.forget("Green door");
    await me.undo(one);
    await me.undo(two);
    assert.deepEqual(await me.facts(), []);
    assert.deepEqual(await me.gone(), ["Green door"]);
  },
  "a fact the person typed again after the import is theirs": async (me) => {
    const one = await me.bring({ memories: ["Green door", "Red apron"] });
    await me.type("green  DOOR");
    // Another import that has it too does not take it over.
    const two = await me.bring({ memories: ["Green door"] });
    await me.undo(one);
    await me.undo(two);
    assert.deepEqual(await me.facts(), ["Green door"]);
  },
  "a corrected import keeps the new wording and not the old one": async (me) => {
    const one = await me.bring({ memories: ["Green door"] });
    await me.type("Green door on the left", "Green door");
    await me.undo(one);
    assert.deepEqual(await me.facts(), ["Green door on the left"]);
    assert.deepEqual(await me.gone(), ["Green door"]);
  },
  "one fact, word or skill of two imports belongs to both": async (me) => {
    const all: Brought = { memories: ["Morning at dock"], words: [["dock", "the kiln room"], [null, "Be kind"]], skills: [["Slow start", "Begin small."]] };
    for (const swap of [false, true]) {
      const first = await me.bring({ ...all, memories: ["Morning at dock", "Blue chalk"] });
      const second = await me.bring({ ...all, memories: ["Morning at dock", "White chalk"] });
      assert.deepEqual([second.out.memories, second.out.words, second.out.skills], [2, 2, 1]);
      const [gone, stays] = swap ? [second, first] : [first, second];
      await me.undo(gone);
      assert.deepEqual(await me.facts(), [swap ? "Blue chalk" : "Morning at dock", swap ? "Morning at dock" : "White chalk"]);
      assert.deepEqual(await me.words(), ["Be kind", "dock = the kiln room"]);
      assert.deepEqual(await me.skills(), ["Slow start: Begin small."]);
      await me.undo(stays);
      assert.deepEqual([await me.facts(), await me.words(), await me.skills()], [[], [], []]);
    }
    assert.deepEqual(await me.gone(), []);
  },
  "a fact of a small and a very long list belongs to both, wherever it stands": async (me) => {
    const clay = Array.from({ length: 1999 }, (_, i) => `Clay note number ${i + 1}`);
    for (const last of [false, true]) {
      const small = await me.paste(["Morning at dock", "Blue chalk"]);
      const rest = ["White chalk", ...clay];
      const long = await me.paste(last ? [...rest, "Morning at dock"] : ["Morning at dock", ...rest]);
      // The older one first, and the other way round.
      await me.undo(last ? long : small);
      const facts = await me.facts();
      assert.deepEqual([facts.length, facts.includes("Morning at dock"), facts.includes("Blue chalk")], [last ? 2 : 2001, true, last]);
      assert.equal(long.more, 0);
      await me.undo(last ? small : long);
      assert.deepEqual(await me.facts(), []);
    }
    // Both in the order in which the older one goes first, with the shared line at the very end.
    const small = await me.paste(["Morning at dock", "Blue chalk"]);
    const long = await me.paste(["White chalk", ...clay, "Morning at dock"]);
    await me.undo(small);
    assert.equal((await me.facts()).length, 2001);
    assert((await me.facts()).includes("Morning at dock"));
    // A line without a tick is not claimed.
    const third = await me.paste(["Morning at dock", ...clay, "Red apron"], ["Morning at dock"]);
    await me.undo(long);
    assert.deepEqual([(await me.facts()).length, (await me.facts()).includes("Morning at dock")], [2000, false]);
    await me.undo(third);
    assert.deepEqual(await me.facts(), []);
  },
  "a new meaning goes back to the one before, but never to one that was taken back": async (me) => {
    const one = await me.bring({ words: [["dock", "first"]], skills: [["Slow start", "one"]] });
    const two = await me.bring({ words: [["dock", "second"]], skills: [["Slow start", "two"]] });
    const three = await me.bring({ words: [["dock", "first"]], skills: [["Slow start", "one"]] });
    await me.undo(three);
    assert.deepEqual([await me.words(), await me.skills()], [["dock = second"], ["Slow start: two"]]);
    await me.undo(one);
    assert.deepEqual([await me.words(), await me.skills()], [["dock = second"], ["Slow start: two"]]);
    await me.undo(two);
    assert.deepEqual([await me.words(), await me.skills()], [[], []]);
  },
  "undoing a card does not bring back a wording whose import was taken back": async (me) => {
    for (const taken of [true, false]) {
      const one = await me.bring({ memories: ["Green door"] });
      const item = { kind: "memory", title: "Red door", payload: { content: "Red door", replaces: await me.find("Green door") }, confidence: 0.9, why: null };
      const { proposals } = await me.call("flow_proposal", "propose", { items: [item], from: { area: "coach", id: null } });
      assert.equal((await me.call("flow_proposal", "accept", { id: proposals[0].id })).error, undefined);
      assert.deepEqual(await me.facts(), ["Red door"]);
      if (taken) await me.undo(one);
      assert.equal((await me.call("flow_proposal", "undo", { id: proposals[0].id })).error, undefined);
      assert.deepEqual(await me.facts(), taken ? [] : ["Green door"]);
    }
  },
  "a removed word stays removed": async (me) => {
    const one = await me.bring({ words: [["dock", "first"]] });
    const two = await me.bring({ words: [["dock", "second"]] });
    const { words } = (await me.call("flow_self", "mine", {})) as unknown as { words: { id: string }[] };
    await me.call("flow_self", "remove_word", { id: words[0].id });
    await me.undo(two);
    await me.undo(one);
    assert.deepEqual(await me.words(), []);
  },
  "an undo that would go over 4,000 characters changes nothing": async (me) => {
    await me.bring({ words: [["dock", "x".repeat(993)]] });
    const two = await me.bring({ words: [["dock", "y"]], memories: ["Green door"], skills: [["Slow start", "one"]] });
    await me.bring({ words: [[null, "a".repeat(1000)], [null, "b".repeat(1000)], [null, "c".repeat(1000)], [null, "d".repeat(992)]] });
    assert.equal(await me.size(), 4000);
    const before = [await me.facts(), await me.words(), await me.skills(), await me.standing()];
    assert.deepEqual(await me.undo(two), { over: 992 });
    assert.deepEqual([await me.facts(), await me.words(), await me.skills(), await me.standing()], before);
    // After one rule is gone there is room, and then it works.
    const { words } = (await me.call("flow_self", "mine", {})) as unknown as { words: { id: string; meaning: string }[] };
    await me.call("flow_self", "remove_word", { id: words.find((w) => w.meaning.startsWith("a"))?.id });
    assert.equal((await me.undo(two)).id, two.id);
    assert.equal(await me.size(), 3992);
    assert.deepEqual([await me.facts(), await me.skills()], [[], []]);
  },
  "an undo that makes a list that is too long shorter still works": async (me) => {
    const one = await me.bring({ words: [["dock", "y"]] });
    await me.bring({ words: [[null, "Be kind"]] });
    await me.over();
    await me.undo(one);
    assert.equal(await me.size(), 5007);
  },
};

export async function undoCases(db: Db, log: (name: string) => void = () => {}) {
  await pairCases(log);
  for (const [name, run] of Object.entries(cases)) {
    try {
      await run(await person(db));
    } catch (error) {
      // The people here are invented, so the values may be shown.
      console.error(`CASE ${name}: ${(error as Error).message}`);
      throw error;
    }
    log(name);
  }
  return Object.keys(cases).length;
}
