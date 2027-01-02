// What "undo this import" may and may not do, against the real SQL. scripts/walk/self.ts runs every case on its throwaway
// Postgres, and so can a script with a database of its own. Each case makes its own invented person.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SQL } from "bun";
import type { OwnWord } from "./client";
import { type Answers, askInParts, type Candidate, checked, checkedAgain, firstLines, importCalls, reviewMemories, reviewSkills, reviewWords, tick, wordsAfter } from "./review";

/** Pairs that look alike. What the list says about the second one must be what saving it does. */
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
  // From the review of round 1.
  ["one\ntwo", "one two"],
  ["one\r\ntwo", "one two"],
  ["\tone", "one"],
  ["one\t", "one"],
  ["tea\u2003cup", "tea cup"],
  ["tea\u202fcup", "tea cup"],
  ["tea\u200bcup", "tea cup"],
  ["CAFÉ", "café"],
  ["İ", "i"],
  ["Ω", "ω"],
  ["Ё", "ё"],
  ["ẞ", "ß"],
  ["ß", "ss"],
  ["Ａ", "ａ"],
  ["４", "4"],
  ["5³", "53"],
  ["ﬂower", "flower"],
  ["école", "éCOLE"],
  ["נייר", "נייר"],
];

/** Where Postgres is: PG_BIN, or the usual folder of version 16 or 17. The cases need its programs and a user who is not root. */
function pgBin() {
  const bin = [process.env.PG_BIN, "/usr/lib/postgresql/16/bin", "/usr/lib/postgresql/17/bin"].find((dir) => dir && existsSync(join(dir, "initdb")));
  if (!bin) throw Error("These cases need the Postgres 16 programs (initdb, pg_ctl). Install them or set PG_BIN to their folder.");
  return bin;
}
const top = join(import.meta.dir, "../../../..");
const sqlFile = (path: string) => readFileSync(join(top, path), "utf8");
/** Two databases that fold case in two ways: C knows only A to Z, C.utf8 every letter. */
export const LOCALES = ["C", "C.utf8"] as const;

/** A throwaway Postgres of this locale with every migration, in a folder of its own. It is gone afterwards. */
export async function onPostgres<T>(locale: (typeof LOCALES)[number], use: (db: SQL, second: SQL) => Promise<T>): Promise<T> {
  const bin = pgBin();
  const home = mkdtempSync(join(tmpdir(), "self-cases-"));
  const run = (tool: string, ...args: string[]) => {
    const out = spawnSync(join(bin, tool), args, { encoding: "utf8", stdio: ["ignore", "ignore", "pipe"] });
    if (out.status !== 0) throw Error(`${tool} ${locale}: ${out.stderr}`);
  };
  try {
    run("initdb", "-D", `${home}/data`, "-U", "postgres", "-A", "trust", `--locale=${locale}`, "-E", "UTF8");
    run("pg_ctl", "-D", `${home}/data`, "-l", `${home}/log`, "-o", `-k '${home}' -h '' -p 5432 -c fsync=off`, "-w", "start");
    const connect = (max: number) => new SQL({ adapter: "postgres", path: `${home}/.s.PGSQL.5432`, username: "postgres", database: "postgres", max });
    const db = connect(1);
    try {
      await db.unsafe(sqlFile("scripts/insforge-local/stub.sql")).simple();
      await db`set role project_admin`;
      const functions = async () =>
        JSON.stringify(await db`select oid::regprocedure::text as name, pg_get_functiondef(oid) as body, proacl::text as open from pg_proc
          where pronamespace='public'::regnamespace and (proname ~ '^(self_|coach_)' or proname='flow_self') order by 1`);
      const check = "20261225170700_self-check.sql";
      let undone = false;
      for (const name of readdirSync(join(top, "insforge/migrations")).filter((n) => n.endsWith(".sql")).sort()) {
        const before = name === check ? await functions() : "";
        await db.unsafe(sqlFile(`insforge/migrations/${name}`)).simple();
        if (name !== check) continue;
        // Right after this step, before later ones change the same functions: its undo puts every
        // function back as it was, and it can run again.
        const after = await functions();
        assert.notEqual(after, before);
        await db.unsafe(sqlFile("insforge/undo/self_3-check.sql")).simple();
        assert.equal(await functions(), before);
        await db.unsafe(sqlFile(`insforge/migrations/${check}`)).simple();
        assert.equal(await functions(), after);
        undone = true;
      }
      assert.ok(undone);
    } finally {
      await db.close();
    }
    // Two connections of their own, not a pool of two: there Bun can give one query the rows of the other.
    const [first, second] = [connect(1), connect(1)];
    try {
      return await use(first, second);
    } finally {
      await Promise.all([first.close(), second.close()]);
    }
  } finally {
    spawnSync(join(bin, "pg_ctl"), ["-D", `${home}/data`, "-m", "fast", "-w", "stop"], { stdio: "ignore" });
    rmSync(home, { recursive: true, force: true });
  }
}

type Row = Record<string, unknown>;
/** The tagged template of a database connection that may do everything. */
export type Db = (text: TemplateStringsArray, ...values: unknown[]) => PromiseLike<Row[]>;
type Reply = { error?: string; proposals: { id: string }[]; full?: boolean; over?: number; id?: string; memory: { id: string }; words: number; memories: number; skills: number; changed?: number; yours?: number; replaced?: number };
type Brought = { memories?: string[]; words?: [string | null, string][]; skills?: [string, string][] };

/** What `check` said about each line, for a save. */
export const seenIn = (said: Answers) => Object.fromEntries(Object.entries(said).map(([box, all]) => [box, all.map((one) => one.seen)]));
const bullets = (lines: string[]) => lines.map((line) => `- ${line}`).join("\n");
const OLD = "you changed or forgot this before";
const told = (list: Candidate[]) => list.map((c) => [c.content, c.selected, c.note]);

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
    db,
    call,
    async bring({ memories = [], words = [], skills = [] }: Brought) {
      const id = crypto.randomUUID();
      const input = {
        memories: memories.map((content) => ({ content })),
        words: words.map(([word, meaning]) => ({ word, meaning })),
        skills: skills.map(([name, body]) => ({ name, description: `About ${name}`, body })),
      };
      const out = await call("flow_self", "import", { id, ...input, seen: seenIn((await call("flow_self", "check", input)) as never) });
      assert.equal(out.id, id);
      // The next import is a later one, also on a fast machine.
      await new Promise((done) => setTimeout(done, 3));
      return { id, out };
    },
    /** "Show me the list" on the screen. */
    async look({ memories = "", words = "", skills = [] }: { memories?: string; words?: string; skills?: string[] }) {
      const own = ((await call("flow_self", "mine", {})) as unknown as { words: OwnWord[] }).words;
      const all = [...reviewWords(words, "other"), ...reviewSkills(skills.map((text) => ({ name: "", text })), "other"), ...reviewMemories(memories, "other")];
      const { list, more } = firstLines(await checked(all, (input) => askInParts(input, (part) => call("flow_self", "check", part) as never)));
      return { list, more, own, size: (now: Candidate[]) => wordsAfter(own, now) };
    },
    /** "Save": the requests the screen makes. */
    async keep(list: Candidate[], own: OwnWord[] = [], id: string = crypto.randomUUID()) {
      const out = [];
      for (const input of importCalls(id, list, own)) out.push(await call("flow_self", "import", input));
      return { id, out };
    },
    /** The list after a save that did not go through whole. */
    again: (list: Candidate[], ids: string[]): Promise<Candidate[]> => checkedAgain(list, ids, (input) => askInParts(input, (part) => call("flow_self", "check", part) as never)),
    /** A list on the screen, with its presses of Save. `lose`: the answer got lost, so the page asks what arrived. */
    async list(typed: { memories?: string; words?: string; skills?: string[] }) {
      const ids: string[] = [];
      const it = {
        lines: (await me.look(typed)).list,
        ids,
        async press({ lose = false, meanwhile }: { lose?: boolean; meanwhile?: () => Promise<unknown> } = {}): Promise<string> {
          const { id } = await me.keep(it.lines);
          ids.push(id);
          await meanwhile?.();
          await new Promise((done) => setTimeout(done, 3));
          if (!lose) return id;
          assert.deepEqual(await call("flow_self", "settle", { id }), {});
          it.lines = await me.again(it.lines, ids);
          return id;
        },
        /** Memories, words and skills in the sentence at the end. */
        async live(): Promise<number[]> {
          const now = await call("flow_self", "live", { ids });
          return [now.memories, now.words, now.skills];
        },
        async undoAll(): Promise<void> {
          for (const id of [...ids].reverse()) await me.undo({ id });
        },
      };
      return it;
    },
    /** A paste of memories: the list as it is shown, without the lines the person unticks, saved in its parts. */
    async paste(lines: string[], untick: string[] = []) {
      const { list, more } = await me.look({ memories: bullets(lines) });
      const { id, out } = await me.keep(list.map((c) => (untick.includes(c.content) ? { ...c, selected: false } : c)));
      for (const one of out) assert.equal(one.id, id);
      return { id, more };
    },
    undo: ({ id }: { id: string }) => call("flow_self", "undo", { id }),
    /** What the Memory screen does with "Save correction", and without `old` with "Remember". */
    async type(content: string, old?: string, said?: string) {
      const out = await call("flow_coach", "remember", { content, ...(old ? { replaces: await me.find(old) } : {}) });
      assert.equal(out.error, undefined);
      // As if the fact came from this message in a chat.
      if (said)
        await db`with c as (insert into public.conversations(user_id,title,created_at,updated_at) values(${u},'x',1,1) returning id),
          m as (insert into public.messages(user_id,conversation_id,role,content,created_at,updated_at) select ${u},id,'user',${said},1,1 from c returning id)
          update public.memories set source_message_id=(select id from m) where id=${out.memory.id}`;
    },
    /** Another invented person in the same database. */
    fresh: () => person(db),
    forgetAll: async () => void (await db`update public.memories set deleted_at=1 where user_id=${u} and deleted_at is null`),
    everything: async () =>
      JSON.stringify([
        await db`select * from public.memories where user_id=${u} order by id`,
        await db`select * from public.self_words where user_id=${u} order by id`,
        await db`select * from public.connect_skills where user_id=${u} order by id`,
        await db`select * from public.self_imports where user_id=${u} order by id`,
        await db`select * from public.self_items where user_id=${u} order by import_id,ref`,
      ]),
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
    /** Does this database fold these two into one name? */
    folds: async (a: string, b: string) => Boolean((await db`select lower(${a}::text)=lower(${b}::text) as y`)[0].y),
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
    assert.deepEqual([wrong.out.memories, wrong.out.yours, wrong.out.changed], [1, 1, 0]);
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
  "what the list says about a line, a word or a skill is what saving it does": async (me) => {
    // The spaces around a line are not a part of it, so each pair stands in a sentence too.
    for (const [a, b] of SQL_PAIRS.flatMap(([x, y]) => [[x, y], [`My code is ${x} today`, `My code is ${y} today`]])) {
      const one = await me.fresh();
      await one.bring({ memories: [a], words: [[a, "blue"]], skills: [[a, "Begin small."]] });
      const said = (await one.call("flow_self", "check", { memories: [{ content: b }], words: [{ word: b, meaning: "blue" }], skills: [{ name: b, description: `About ${b}`, body: "Begin small." }] })) as unknown as Said;
      await one.bring({ memories: [b], words: [[b, "blue"]], skills: [[b, "Begin small."]] });
      const rows = [await one.facts(), await one.words(), await one.skills()].map((all) => all.length);
      assert.deepEqual([said.memories[0].is === "live", said.words[0].old !== null, said.skills[0].old !== null], rows.map((n) => n === 1), JSON.stringify([a, b]));
    }
  },
  "asking changes nothing, sees one person only, and has the limits of the save": async (me) => {
    await me.bring({ memories: ["Red apron"], words: [["dock", "first"]], skills: [["Slow start", "one"]] });
    await me.forget("Red apron");
    const other = await me.fresh();
    const input = { memories: [{ content: "red  APRON" }], words: [{ word: "Dock", meaning: "new" }], skills: [{ name: "slow start", description: "x", body: "y" }] };
    const before = await me.everything();
    const mine = (await me.call("flow_self", "check", input)) as unknown as Said;
    assert.deepEqual([mine.memories[0].is, mine.words[0].old, mine.skills[0].old], ["gone", { word: "dock", meaning: "first" }, "Slow start"]);
    const theirs = (await other.call("flow_self", "check", input)) as unknown as Said;
    assert.deepEqual([theirs.memories[0].is, theirs.words[0].old, theirs.skills[0].old], ["new", null, null]);
    assert.equal(await me.everything(), before);
    for (const bad of [
      { memories: Array(201).fill({ content: "a" }) }, { memories: "a" }, { memories: [{ content: "a".repeat(2001) }] }, { memories: [{ content: " " }] }, { memories: [{ content: "a", user_id: me.u }] },
      { words: [{ word: "a".repeat(61), meaning: "b" }] }, { words: [{ word: "a", meaning: "b".repeat(1001) }] }, { skills: [{ name: "a".repeat(101), description: "b", body: "c" }] }, { u: me.u },
    ])
      assert.deepEqual(await me.call("flow_self", "check", bad), { error: "validation" }, Object.keys(bad)[0]);
  },
  "the save and the list ask the same functions, and the index still helps": async (me) => {
    const [{ body }] = await me.db`select string_agg(prosrc,'') as body from pg_proc where proname in ('coach_ops','flow_self','self_check','self_save','self_live')`;
    assert.equal(/lower\((?:regexp_replace|name|word|meaning)/.test(String(body)), false);
    const [{ index }] = await me.db`select pg_get_indexdef('public.self_memory_text'::regclass) as index`;
    const plan = JSON.stringify(await me.db`explain (verbose) select from public.memories where public.self_fact(content)='a'`);
    // The function is put into the query as the very expression that the index has.
    const own = /lower\(regexp_replace\(btrim\(content\)/;
    assert.match(String(index), own);
    assert.match(plan.replaceAll("memories.", ""), own);
  },
  "a retired spelling stays off, also when the other spelling is live": async (me) => {
    const [whole, parts] = ["I write café on paper", "I write cafe\u0301 on paper"];
    for (const [old, now] of [[whole, parts], [parts, whole]]) {
      const one = await me.fresh();
      await one.type(old);
      await one.type(now, old);
      const { list } = await one.look({ memories: bullets([old, "A clean sheet", now]) });
      assert.deepEqual(told(list), [[old, false, OLD], ["A clean sheet", true, null], [now, true, "You already have this"]]);
      await one.keep(list);
      assert.deepEqual(await one.facts(), ["A clean sheet", now].sort());
      assert.deepEqual(await one.gone(), [old]);
    }
  },
  "a line that says the chat message of a forgotten fact stays off, and one of an undone import does not": async (me) => {
    await me.type("Red apron", undefined, "I still wear the red apron");
    await me.forget("Red apron");
    await me.undo(await me.bring({ memories: ["Green door"] }));
    const { list } = await me.look({ memories: bullets(["I still wear the red apron", "red apron", "Green door"]) });
    assert.deepEqual(told(list).map((line) => line[1]), [false, false, true]);
    // Live again in the same words: then it is not old.
    await me.type("Red apron");
    assert.deepEqual((await me.look({ memories: bullets(["red APRON"]) })).list.map((c) => [c.selected, c.here]), [[true, true]]);
  },
  "the same long file again reaches its last line": async (me) => {
    const notes = (word: string) => Array.from({ length: 2000 }, (_, i) => `${word} note ${i + 1}`);
    const folds = await me.folds("École", "école");
    await me.paste(notes("École"));
    const file = [...notes("école"), "Green ink"];
    // Where É and é are two letters, the first time brings 2,000 new facts and the second time the last one.
    for (let turn = folds ? 1 : 2; turn > 0; turn--) assert.equal((await me.paste(file)).more, turn - 1);
    const facts = await me.facts();
    assert.deepEqual([facts.length, facts.filter((text) => text === "Green ink").length], [folds ? 2001 : 4001, 1]);
  },
  "forgotten lines do not use up the places of a long file": async (me) => {
    const old = Array.from({ length: 2000 }, (_, i) => `Clay note ${i + 1}`);
    await me.paste(old);
    await me.forgetAll();
    const { list, more } = await me.look({ memories: bullets([...old, "Green ink"]) });
    assert.deepEqual([more, list.length, list.filter((c) => c.note === OLD).length], [0, 2001, 2000]);
    await me.keep(list);
    assert.deepEqual(await me.facts(), ["Green ink"]);
  },
  "two skills with one name: the second stays off until the person chooses it": async (me) => {
    const folds = await me.folds("Élan", "élan");
    const skills = ["# Élan\nBegin with a sketch", "# élan\nMake a list"];
    const { list } = await me.look({ skills });
    assert.deepEqual(list.map((c) => [c.selected, c.note?.includes("the same name twice") ?? false, c.duplicate]), [[true, false, false], [!folds, folds, false]]);
    await me.keep(list);
    assert.deepEqual(await me.skills(), folds ? [`Élan: ${skills[0]}`] : [`Élan: ${skills[0]}`, `élan: ${skills[1]}`].sort());
    const next = await me.fresh();
    const seen = (await next.look({ skills })).list;
    const chosen = folds ? tick(seen, seen[1].id) : seen;
    assert.deepEqual(chosen.map((c) => c.selected), [!folds, true]);
    await next.keep(chosen);
    const saved = await next.skills();
    assert.deepEqual([saved.length, saved.some((text) => text.endsWith("Make a list"))], [folds ? 1 : 2, true]);
    // One that is saved already says which one it takes the place of.
    const again = (await me.look({ skills: ["# ÉLAN\nThird"] })).list[0];
    // Only A to Z differ in these two names, so both databases say so.
    assert.equal(again.note, "instead of your skill “Élan”");
  },
  // "Blue" is another meaning than "blue", as for the save.
  "a word that is there twice: the second meaning stays off until the person chooses it": async (me) => {
    const { list } = await me.look({ words: "cave = blue\nCAVE = gold\ncave = Blue" });
    assert.deepEqual(list.map((c) => [c.selected, c.duplicate]), [[true, false], [false, false], [false, false]]);
    await me.keep(tick(list, list[1].id));
    assert.deepEqual(await me.words(), ["CAVE = gold"]);
  },
  // -- from the review at 1745718
  "a word that another screen changed after the list was made is not written over": async (me) => {
    await me.bring({ words: [["spot", "east"]] });
    const { list } = await me.look({ words: "spot = east\nmast = tall" });
    await me.bring({ words: [["spot", "north"]] });
    await me.keep(list);
    assert.deepEqual(await me.words(), ["mast = tall", "spot = north"]);
  },
  "a fact that was corrected after the list was made does not come back": async (me) => {
    await me.bring({ memories: ["I prefer sea green"] });
    const { list } = await me.look({ memories: bullets(["I prefer sea green", "Fresh markers"]) });
    await me.type("I prefer sea blue", "I prefer sea green");
    await me.keep(list);
    assert.deepEqual(await me.facts(), ["Fresh markers", "I prefer sea blue"]);
    assert.deepEqual(await me.gone(), ["I prefer sea green"]);
  },
  "a skill that changed after the list was made is not written over": async (me) => {
    await me.bring({ skills: [["Slow start", "one"]] });
    const { list } = await me.look({ skills: ["# Slow start\nMine", "# Fast start\nOther"] });
    await me.bring({ skills: [["Slow start", "two"], ["fast start", "three"]] });
    await me.keep(list);
    assert.deepEqual(await me.skills(), ["Slow start: two", "fast start: three"]);
  },
  "a meaning that differs only in its case is another meaning": async (me) => {
    for (const [old, now] of [["ÉCOLE", "école"], ["BLUE", "blue"]]) {
      const one = await me.fresh();
      await one.bring({ words: [["bay", old], [null, old]] });
      const { list } = await one.look({ words: `bay = ${now}` });
      assert.deepEqual(told(list), [[`bay = ${now}`, true, `instead of “${old}”`]]);
      const both = (await one.look({ words: `bay = ${old}\nbay = ${now}\nbay = ${now}` })).list;
      assert.deepEqual(both.map((c) => [c.selected, c.here, c.duplicate]), [[true, true, false], [false, false, false], [false, false, true]]);
      await one.keep(tick(both, both[1].id));
      assert.deepEqual(await one.words(), [`bay = ${now}`, old].sort());
    }
  },
  // -- until here
  "what changed comes back with what is there now, and the person chooses again": async (me) => {
    await me.bring({ words: [["spot", "east"], ["pier", "old"]], memories: ["I prefer sea green"], skills: [["Slow start", "one"]] });
    const { list } = await me.look({ words: "spot = east\npier = new\nmast = tall", memories: bullets(["I prefer sea green", "Fresh markers", "Red apron"]), skills: ["# Slow start\nMine"] });
    await me.bring({ words: [["spot", "north"]], memories: ["Red apron"], skills: [["Slow start", "two"]] });
    const { words } = (await me.call("flow_self", "mine", {})) as unknown as { words: OwnWord[] };
    await me.call("flow_self", "remove_word", { id: words.find((w) => w.word === "pier")?.id });
    await me.type("I prefer sea blue", "I prefer sea green");
    const { id, out } = await me.keep(list);
    assert.equal(out.reduce((n, one) => n + (one.changed ?? 0), 0), 5);
    const now = await me.again(list, [id]);
    const why = "Changed after you made this list: ";
    assert.deepEqual(now.map((c) => [c.content, c.saved, c.selected, c.note]), [
      ["spot = east", false, false, `${why}instead of “north”`],
      ["pier = new", false, false, `${why}you don’t have it any more`],
      ["mast = tall", true, true, "Saved"],
      ["Slow start: Mine", false, false, `${why}instead of your skill “Slow start”`],
      ["I prefer sea green", false, false, `${why}${OLD}`],
      ["Fresh markers", true, true, "Saved"],
      ["Red apron", false, false, `${why}You already have this`],
    ]);
    // Now each line says what is there, so a tick on it is a choice.
    const chosen = [0, 4].reduce((all, i) => tick(all, now[i].id), now);
    const second = await me.keep(chosen);
    assert.deepEqual(await me.words(), ["mast = tall", "spot = east"]);
    assert.deepEqual(await me.facts(), ["Fresh markers", "I prefer sea blue", "I prefer sea green", "Red apron"]);
    assert.deepEqual(await me.skills(), ["Slow start: two"]);
    // Each press is an import of its own. The newest first puts back what was there.
    await me.undo(second);
    assert.deepEqual([await me.words(), await me.facts()], [["mast = tall", "spot = north"], ["Fresh markers", "I prefer sea blue", "Red apron"]]);
    await me.undo({ id });
    assert.deepEqual([await me.words(), await me.facts()], [["spot = north"], ["I prefer sea blue", "Red apron"]]);
  },
  "after a lost answer the list knows what arrived, and what is still on its way comes too late": async (me) => {
    const { list } = await me.look({ memories: bullets(Array.from({ length: 201 }, (_, i) => `Pebble diary ${i + 1}`)) });
    const id = crypto.randomUUID();
    const [first, second] = importCalls(id, list);
    assert.equal((await me.call("flow_self", "import", first)).memories, 200);
    assert.deepEqual(await me.call("flow_self", "settle", { id }), {});
    assert.deepEqual(await me.call("flow_self", "import", second), { error: "stale" });
    const now = await me.again(list, [id]);
    assert.deepEqual([now.filter((c) => c.saved).length, now[200].saved, now[200].selected], [200, false, true]);
    assert.equal(tick(now, now[0].id)[0].selected, true); // locked
    // The rest is a new import. The same request twice makes one: the first closed it.
    const next = crypto.randomUUID();
    const [rest, ...more] = importCalls(next, now);
    assert.deepEqual([(rest.memories as unknown[]).length, more.length], [1, 0]);
    assert.equal((await me.call("flow_self", "import", rest)).memories, 1);
    assert.deepEqual(await me.call("flow_self", "import", rest), { error: "stale" });
    assert.deepEqual([(await me.facts()).length, await me.standing(), (await me.call("flow_self", "live", { ids: [id, next] })).memories], [201, 2, 201]);
    // The parts of one press share their id, and the first one again is harmless.
    const parted = importCalls(crypto.randomUUID(), (await me.look({ memories: bullets(Array.from({ length: 201 }, (_, i) => `Slate ${i + 1}`)) })).list);
    for (const part of [parted[0], parted[0], parted[1]]) assert.equal((await me.call("flow_self", "import", part)).changed, 0);
    assert.deepEqual([(await me.facts()).length, await me.standing()], [402, 3]);
    // Nothing had arrived: that id is shut, and it is no import of the person.
    const lost = crypto.randomUUID();
    assert.deepEqual(await me.call("flow_self", "settle", { id: lost }), {});
    assert.deepEqual(await me.call("flow_self", "import", importCalls(lost, (await me.look({ memories: "- Reply stone" })).list)[0]), { error: "stale" });
    assert.deepEqual([(await me.facts()).length, await me.standing()], [402, 3]);
    // Nobody else's import.
    const other = await me.fresh();
    assert.deepEqual(await other.call("flow_self", "settle", { id }), { error: "missing" });
    assert.deepEqual((await other.again(list.slice(0, 2), [id])).map((c) => c.saved), [false, false]);
  },
  // -- from the review at e57594c
  "a retry after a lost answer, and its undo, leave the skill of another tab as it was": async (me) => {
    const list = await me.list({ skills: ["# Arrow\nStart with a map"] });
    await list.press({ lose: true, meanwhile: () => me.bring({ skills: [["Arrow", "Start with a list"]] }) });
    assert.deepEqual(list.lines.map((c) => [c.saved, c.selected]), [[false, false]]);
    list.lines = tick(list.lines, list.lines[0].id);
    const last = await list.press();
    assert.deepEqual(await me.skills(), ["Arrow: # Arrow\nStart with a map"]);
    await me.undo({ id: last });
    assert.deepEqual(await me.skills(), ["Arrow: Start with a list"]);
    await list.undoAll();
    assert.deepEqual(await me.skills(), ["Arrow: Start with a list"]);
  },
  "a retry that replaces a saved meaning counts only the one that is live": async (me) => {
    await me.bring({ words: [["cove", "old"]] });
    const list = await me.list({ words: "cove = lime\ncove = purple\nmast = tall" });
    await list.press({ lose: true });
    assert.deepEqual(list.lines.map((c) => [c.saved, c.selected]), [[true, true], [false, false], [true, true]]);
    list.lines = tick(list.lines, list.lines[1].id);
    assert.deepEqual(list.lines.map((c) => [c.saved, c.selected]), [[true, false], [false, true], [true, true]]);
    await list.press();
    assert.deepEqual([await me.words(), await list.live()], [["cove = purple", "mast = tall"], [0, 2, 0]]);
    await list.undoAll();
    assert.deepEqual(await me.words(), ["cove = old"]);
  },
  "a saved fact that was corrected before the retry is not in the number": async (me) => {
    const list = await me.list({ memories: bullets(["Lake first", "Lake second"]) });
    list.lines = tick(list.lines, list.lines[1].id);
    await list.press({ lose: true });
    await me.type("Lake corrected", "Lake first");
    list.lines = tick(list.lines, list.lines[1].id);
    await list.press();
    assert.deepEqual([await me.facts(), await list.live()], [["Lake corrected", "Lake second"], [1, 0, 0]]);
    await list.undoAll();
    assert.deepEqual([await me.facts(), await me.gone()], [["Lake corrected"], ["Lake first"]]);
  },
  // -- until here
  "what became of a saved line is said as such, and an import of which every line was refused is none": async (me) => {
    const list = await me.list({ words: "mint = cool\nrowan = tree\nsage = grey", memories: "- Pine third", skills: ["# Arrow\nStart with a map"] });
    await list.press();
    await me.bring({ words: [["mint", "gold"]] });
    await me.type("Pine fourth", "Pine third");
    await me.bring({ skills: [["Arrow", "Start with a list"]] });
    const now = await me.again(list.lines, list.ids);
    assert.deepEqual(told(now), [
      ["mint = cool", false, "Saved, and changed or removed since: instead of “gold”"],
      ["rowan = tree", true, "Saved"],
      ["sage = grey", true, "Saved"],
      ["Arrow: Start with a map", false, "Saved, and changed or removed since: instead of your skill “Arrow”"],
      ["Pine third", false, "Saved, and changed or removed since"],
    ]);
    assert.deepEqual(await me.call("flow_self", "live", { ids: list.ids }), { ids: list.ids, memories: 0, words: 2, skills: 0, replaced: 3 });
    await me.undo({ id: list.ids[0] });
    assert.deepEqual((await me.again(list.lines, list.ids)).filter((c) => c.lost && c.note === "Saved, and taken back since").length, 5);
    assert.deepEqual([await me.words(), await me.facts(), await me.skills()], [["mint = gold"], ["Pine fourth"], ["Arrow: Start with a list"]]);
    // Every line refused: no import, and a line of the person's own makes none either.
    const standing = await me.standing();
    const stale = (await me.look({ words: "agate = blue" })).list;
    await me.bring({ words: [["agate", "red"]] });
    assert.equal((await me.keep(stale)).out[0].changed, 1);
    assert.equal((await me.keep((await me.look({ memories: "- Pine fourth" })).list)).out[0].yours, 1);
    assert.equal(await me.standing(), standing + 1);
    // Another person's imports say nothing, and a list has no more than 100.
    const other = await me.fresh();
    assert.deepEqual(await other.call("flow_self", "live", { ids: list.ids }), { ids: [], memories: 0, words: 0, skills: 0, replaced: 0 });
    for (const op of ["live", "check"]) for (const ids of ["x", ["x"], Array(101).fill(list.ids[0])]) assert.deepEqual(await me.call("flow_self", op, { ids }), { error: "validation" });
  },
  // -- from the review at 971a24c
  "a request that is delivered again brings nothing back that was changed since": async (me) => {
    const send = async (calls: Record<string, unknown>[]) => {
      const out = [];
      for (const one of calls) out.push(await me.call("flow_self", "import", one));
      return out;
    };
    // Blue was corrected to red, and the person brought blue back with a tick.
    await me.type("River blue");
    await me.type("River red", "River blue");
    const { list } = await me.look({ memories: "- River blue", words: "sun = gold", skills: ["# Arrow\nStart with a map"] });
    const id = crypto.randomUUID();
    const calls = importCalls(id, tick(list, list[2].id));
    assert.equal(calls.length, 3);
    await send(calls);
    assert.deepEqual(await me.facts(), ["River blue", "River red"]);
    await me.type("River purple", "River blue");
    const { words } = (await me.call("flow_self", "mine", {})) as unknown as { words: OwnWord[] };
    await me.call("flow_self", "remove_word", { id: words[0].id });
    await me.bring({ skills: [["Arrow", "Start with a list"]] });
    const before = await me.everything();
    await send(calls);
    assert.equal(await me.everything(), before);
    assert.deepEqual([await me.facts(), await me.words(), await me.skills()], [["River purple", "River red"], [], ["Arrow: Start with a list"]]);
    // Undo works as before, and never touches what took their place. After it a copy brings nothing either.
    await me.undo({ id });
    await send(calls);
    assert.deepEqual([await me.facts(), await me.words(), await me.skills()], [["River purple", "River red"], [], ["Arrow: Start with a list"]]);
  },
  "also while the press still runs, a part that comes twice brings nothing back": async (me) => {
    const { list } = await me.look({ memories: bullets(Array.from({ length: 401 }, (_, i) => `Copper ${i + 1}`)) });
    const [first, second, third] = importCalls(crypto.randomUUID(), list);
    await me.call("flow_self", "import", first);
    await me.type("Iron bridge", "Copper 7");
    await me.call("flow_self", "import", first);
    await me.call("flow_self", "import", second);
    await me.call("flow_self", "import", third);
    await me.call("flow_self", "import", first);
    const facts = await me.facts();
    assert.deepEqual([facts.length, facts.includes("Copper 7"), facts.includes("Iron bridge")], [401, false, true]);
  },
  // -- until here
  "the last request closes its import, and says so with its answer": async (me) => {
    const calls = async (memories: string) => importCalls(crypto.randomUUID(), (await me.look({ memories })).list);
    const parts = await calls(bullets(Array.from({ length: 201 }, (_, i) => `Slate ${i + 1}`)));
    assert.deepEqual(parts.map((one) => one.last), [undefined, true]);
    assert.equal((await me.call("flow_self", "import", parts[0])).changed, 0);
    assert.equal((await me.call("flow_self", "import", parts[0])).changed, 0);
    assert.equal((await me.call("flow_self", "import", parts[1])).memories, 201);
    for (const one of parts) assert.deepEqual(await me.call("flow_self", "import", one), { error: "stale" });
    // Every line was refused: it is no import of the person, and its id is shut too.
    const [stale] = await calls("- Pine first");
    await me.type("Pine first");
    assert.equal((await me.call("flow_self", "import", stale)).changed, 1);
    await me.forget("Pine first");
    const standing = await me.standing();
    assert.deepEqual(await me.call("flow_self", "import", stale), { error: "stale" });
    assert.deepEqual([await me.standing(), (await me.facts()).length], [standing, 201]);
    // Words that don't fit take the whole call back. Then the page shuts the id itself.
    const [full] = importCalls(crypto.randomUUID(), (await me.look({ words: ["a", "b", "c", "d", "e"].map((c) => c.repeat(900)).join("\n") })).list);
    assert.deepEqual(await me.call("flow_self", "import", full), { full: true });
    assert.deepEqual(await me.call("flow_self", "settle", { id: full.id }), {});
    assert.deepEqual([await me.standing(), await me.call("flow_self", "import", full)], [standing, { error: "stale" }]);
    assert.deepEqual(await me.call("flow_self", "import", { ...full, id: crypto.randomUUID(), last: "yes" }), { error: "validation" });
  },
  "a line that was forgotten before is saved only from a list that said so": async (me) => {
    await me.type("Red apron");
    const before = (await me.look({ memories: "- Red apron" })).list;
    await me.forget("Red apron");
    await me.keep(before);
    assert.deepEqual(await me.facts(), []);
    const { list } = await me.look({ memories: "- Red apron" });
    await me.keep(tick(list, list[0].id));
    assert.deepEqual(await me.facts(), ["Red apron"]);
    // No mark, a mark too few, or a date that is no number: refused, as in the question.
    const id = crypto.randomUUID();
    const memories = [{ content: "Green door" }];
    for (const bad of [{ memories }, { memories, seen: { memories: [] } }, { memories, seen: { memories: [null] } }, { memories: [{ content: "Green door", validFrom: id }], seen: { memories: ["new"] } }])
      assert.deepEqual(await me.call("flow_self", "import", { id, ...bad }), { error: "validation" });
    assert.deepEqual(await me.call("flow_self", "check", { memories: [{ content: "Green door", validFrom: id }] }), { error: "validation" });
    assert.deepEqual(await me.facts(), ["Red apron"]);
  },
  "a new meaning that fits is never full, and the count is the one that is saved": async (me) => {
    const folds = await me.folds("Élan", "élan");
    await me.bring({ words: [["Élan", "blue"], ...["a", "b", "c"].map((c) => [null, c.repeat(1000)] as [null, string]), [null, "d".repeat(989)]] });
    assert.equal(await me.size(), 4000);
    for (const text of ["élan = gold", "élan = blue"]) {
      const { list, size } = await me.look({ words: text });
      assert.equal(size(list), folds ? 4000 : 4011);
      assert.deepEqual((await me.keep(list)).out.map((one) => Boolean(one.full)), [!folds]);
      assert.equal(await me.size(), 4000);
    }
    assert.equal((await me.words()).includes(folds ? "élan = blue" : "Élan = blue"), true);
  },
  "many new meanings that fit together are never full in between": async (me) => {
    const words = (a: number, b: number) => Array.from({ length: 260 }, (_, i) => [`w${100 + i}`, "x".repeat(i < 130 ? a : b)] as [string, string]);
    const text = (all: [string, string][]) => all.map((pair) => pair.join(" = ")).join("\n");
    await me.keep((await me.look({ words: text(words(8, 8)) })).list);
    assert.equal(await me.size(), 3900);
    const { list, size, own } = await me.look({ words: text(words(14, 2)) });
    assert.equal(size(list), 3900);
    assert.deepEqual((await me.keep(list, own)).out.map((one) => one.full), [undefined, undefined]);
    assert.deepEqual(await me.words(), words(14, 2).map((pair) => pair.join(" = ")));
  },
};
type Said = { memories: { is: string }[]; words: { old: object | null }[]; skills: { old: string | null }[] };

/** Undoing the newest migration and applying it again shuts every import that is there. An old request can't come in again. */
export async function shutByReapply(db: SQL) {
  const me = await person(db as unknown as Db);
  const id = crypto.randomUUID();
  const { list } = await me.look({ words: "leaf = green\npine = wood" });
  // Another press saved pine first, so this one saves leaf only.
  await me.bring({ words: [["pine", "wood"]] });
  const [last] = importCalls(id, list);
  assert.equal((await me.call("flow_self", "import", last)).changed, 1);
  const { words } = (await me.call("flow_self", "mine", {})) as unknown as { words: OwnWord[] };
  await me.call("flow_self", "remove_word", { id: words.find((w) => w.word === "pine")?.id });
  // And one whose press had not ended.
  const open = importCalls(crypto.randomUUID(), (await me.look({ memories: bullets(Array.from({ length: 201 }, (_, i) => `Slate ${i + 1}`)) })).list);
  await me.call("flow_self", "import", open[0]);
  assert.deepEqual(await me.call("flow_self", "import", last), { error: "stale" });
  const before = [await me.words(), (await me.facts()).length, await me.standing()];
  await db`set role project_admin`;
  await db.unsafe(sqlFile("insforge/undo/self_3-check.sql")).simple();
  await db.unsafe(sqlFile("insforge/migrations/20261225170700_self-check.sql")).simple();
  await db`reset role`;
  for (const one of [last, ...open]) assert.deepEqual(await me.call("flow_self", "import", one), { error: "stale" });
  assert.deepEqual([await me.words(), (await me.facts()).length, await me.standing()], before);
  assert.deepEqual(before, [["leaf = green"], 200, 3]);
  // A new press works, and Undo of an old one too.
  await me.bring({ words: [["pine", "wood"]] });
  await me.undo({ id });
  assert.deepEqual(await me.words(), ["pine = wood"]);
}

/** `dbs`: one case at a time on each of these connections. */
export async function undoCases(dbs: Db | Db[], log: (name: string) => void = () => {}) {
  const failed: unknown[] = [];
  const waiting = Object.entries(cases);
  // Each case has a person of its own.
  await Promise.all(
    [dbs].flat().map(async (db) => {
      for (let next = waiting.shift(); next; next = waiting.shift()) {
        const [name, run] = next;
        try {
          await run(await person(db));
          log(name);
        } catch (error) {
          // The people here are invented, so the values may be shown.
          console.error(`CASE ${name}: ${(error as Error).message}`);
          failed.push(error);
        }
      }
    })
  );
  if (failed.length) throw failed[0];
  return Object.keys(cases).length;
}
