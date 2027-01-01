// Contract P16: room brief (TRD §6.3). The fake `room` below keeps one brief with the same version
// check as `brief_put` in insforge/migrations/20261221080000_tempo-rooms.sql. AI: the fake provider only.
import { describe, expect, test } from "bun:test";
import { ApprovalCard } from "../../apps/web/components/rooms/ApprovalCard";
import { RoomBriefView } from "../../apps/web/components/rooms/RoomBrief";
import { RoomViewBody } from "../../apps/web/components/rooms/RoomView";
import { LocaleProvider } from "../../apps/web/components/providers/LocaleProvider";
import { fakeChat } from "../../apps/web/lib/ai/fake-provider";
import { FAKE_REPLIES } from "../../apps/web/lib/ai/fake-replies";
import type { ChatInput } from "../../apps/web/lib/ai/provider";
import { LINES } from "../../apps/web/lib/ai/dose-lines";
import { MESSAGES } from "../../apps/web/lib/i18n";
import {
  applyAutoPatch,
  applyUserEdit,
  type Brief,
  type BriefSuggestion,
  briefToDraft,
  draftToEdit,
  editFromInput,
  normalizeBrief,
  parseBriefPatch,
  closeForm,
  EMPTY_FORM,
  openForm,
  refreshForm,
  suggestionDraft,
  suggestionWords,
} from "../../apps/web/lib/rooms/brief";
import { itemFromApproval } from "../../apps/web/lib/rooms/needs-you";
import type { Input } from "../../apps/web/lib/server/ops/connect";
import { autoPatchBrief, briefPrompt, saveUserBrief } from "../../apps/web/lib/server/ops/room-brief";
import { type Envelope, type EngineDeps, postMessage, type RoomAdapter, roomsOp, roomsRoute } from "../../apps/web/lib/server/ops/rooms";
import type { RoomAgent } from "../../apps/web/lib/server/ops/rooms-db";
import { createElement, type ReactElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";

const U = "00000000-0000-4000-8000-0000000000aa";
const ROOM = "00000000-0000-4000-8000-000000000001";
const html = (el: ReactElement) => renderToStaticMarkup(createElement(LocaleProvider, null, el));

type Row = Record<string, unknown>;

function world(start: Partial<Row> = {}) {
  let n = 100;
  const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  let brief: Row = { room_id: ROOM, purpose: "Ship the beta", roles: [], decisions: [], open_questions: [], version: 1, updated_at: "2026-12-21T00:00:00Z", ...start };
  const room = { id: ROOM, title: "Beta", answer_rule: "conductor", max_hops: 6, archived_at: null as string | null };
  let gone = false;
  const agents: RoomAgent[] = ["conductor", "coach"].map((h) => ({ id: id(), room_id: ROOM, handle: h, display_name: h, kind: "builtin", connection_ref: null, model_label: null, status: "idle", timeout_s: 120 }));
  const messages: Row[] = [];
  const puts: Row[] = [];
  const cards: Row[] = [];
  let clashes = 0;
  const db = async (name: string, args: Input): Promise<Input> => {
    expect(name).toBe("room");
    expect(args.u).toBe(U);
    const a = args.a as Row;
    switch (args.op) {
      // As insforge/migrations/20261231211600_room-brief.sql: with `seen`, only when nothing came in between.
      case "approval_add": {
        const waiting = cards.filter((card) => card.status === "pending" && (card.payload as Row).briefSuggestion);
        if (gone || room.archived_at) return { approval: null, error: "no_room" };
        if (a.seen && (a.version !== brief.version || waiting.some((card) => !(a.seen as unknown[]).includes(card.id))))
          return { approval: null, error: "again" };
        const approval = { id: id(), room_id: a.room, reason: a.reason, payload: a.payload, status: "pending" };
        cards.push(approval);
        return { approval };
      }
      case "approvals":
        return { approvals: cards.filter((card) => card.status === "pending" && (!a.briefs || (card.payload as Row).briefSuggestion)).slice(0, a.briefs ? undefined : 100) };
      case "approval": {
        const approval = cards.find((card) => card.id === a.id) ?? null;
        return { approval: structuredClone(approval), room: approval && !gone ? room : null, brief: approval && !gone ? structuredClone(brief) : null };
      }
      // With a brief, the yes and the change are saved together or not at all.
      case "decide": {
        const approval = cards.find((card) => card.id === a.id && card.status === "pending");
        const revision = ((approval?.payload as Row | undefined)?.revision as number | undefined) ?? 1;
        if (approval && (approval.payload as Row).briefSuggestion && !gone && !room.archived_at && revision !== (a.revision ?? 1))
          return { ok: false, error: "changed" };
        if (a.brief) {
          if (gone || room.archived_at) return { ok: false, error: "no_room" };
          if (!approval) return { ok: false, error: "already_decided" };
          const { version, ...fields } = a.brief as Row;
          if (Object.keys(fields).length) {
            approval.status = "locked";
            const put = await db("room", { u: U, op: "brief_put", a: { room: ROOM, ...(a.brief as Row) } });
            approval.status = "pending";
            if (!put.ok) return put;
            if (a.rest) {
              approval.payload = { ...(a.rest as Row), revision: revision + 1 };
              return { ok: true, approval };
            }
          } else if (version !== brief.version) return { ok: false, conflict: true, brief: structuredClone(brief) };
        }
        if (!approval) return { ok: false };
        approval.status = a.decision;
        return { ok: true, approval };
      }
      case "get":
        if (gone) return { room: null, brief: null };
        return { room, agents, rules: [], brief: structuredClone(brief), messages: [...messages] };
      case "brief_get":
        if (gone) return { room: null, brief: null };
        return { brief: structuredClone(brief) };
      case "brief_put": {
        puts.push(a);
        if (gone || room.archived_at) return { ok: false };
        if (clashes > 0) {
          clashes--;
          // Someone else wrote first: their decision lands and the version moves on.
          brief = { ...brief, decisions: [...(brief.decisions as Row[]), { text: "Other writer", by: "auto" }], version: (brief.version as number) + 1 };
          return { ok: false, conflict: true, brief: structuredClone(brief) };
        }
        if (a.version !== brief.version) return { ok: false, conflict: true, brief: structuredClone(brief) };
        brief = {
          ...brief,
          purpose: "purpose" in a ? ((a.purpose as string) || null) : brief.purpose,
          roles: a.roles ?? brief.roles,
          decisions: a.decisions ?? brief.decisions,
          open_questions: a.open_questions ?? brief.open_questions,
          version: (brief.version as number) + 1,
        };
        return { ok: true, brief: structuredClone(brief) };
      }
      case "post": {
        const m = { id: id(), room_id: ROOM, sender_kind: a.sender_kind, sender_handle: a.sender_handle ?? null, verb: a.verb ?? "chat", body: a.body, mentions: a.mentions ?? [], hop: a.hop ?? 0, task_id: a.task_id ?? null, artifact: null, created_at: new Date().toISOString() };
        messages.push(m);
        return { message: m };
      }
      case "set_status":
        return { ok: true, agent: agents.find((g) => g.handle === a.handle) ?? null };
      default:
        throw new Error(`unexpected op ${String(args.op)}`);
    }
  };
  return {
    db,
    puts,
    cards,
    decide: (decision: "approved" | "declined", index = 0, edit?: Row, revision = ((cards[index].payload as Row).revision as number | undefined) ?? 1) =>
      roomsOp(U, { op: "decide", id: cards[index].id, decision, revision, ...(edit && { edit }) }, { db, adapters: {} }),
    close: (how: "archived" | "gone") => {
      if (how === "gone") gone = true;
      else room.archived_at = "2026-12-31T00:00:00Z";
    },
    brief: () => normalizeBrief(brief) as Brief,
    row: () => structuredClone(brief),
    clashOnce: () => {
      clashes = 1;
    },
  };
}

const chatSaying = (text: string) => async (input: ChatInput) => ({ ...fakeChat(input), text });
const ROUND = [
  { from: "human", text: "Let's ship the beta on Friday." },
  { from: "conductor", text: "Noted. Who tests it on a phone?" },
];

describe("P16 auto patch", () => {
  test("accepting a suggestion adds one decision", async () => {
    const w = world();
    const out = await autoPatchBrief(U, ROOM, ROUND, { db: w.db, chat: async (i) => fakeChat(i) });
    expect(out.changed).toBe(false);
    expect(w.puts).toHaveLength(0);
    expect(w.brief()).toMatchObject({ version: 1, decisions: [], roles: [], open_questions: [] });
    expect(w.cards).toHaveLength(1);
    expect(w.cards[0].payload).toMatchObject({
      text: "Update the room brief?\nDecision: Ship the beta on Friday\nDuty: @conductor — Keeps the group on track\nOpen question: Who tests it on a phone?",
    });
    expect(await w.decide("approved")).toMatchObject({ ok: true });
    expect(await w.decide("approved")).toMatchObject({ ok: false });
    const b = w.brief();
    expect(b.decisions).toHaveLength(1);
    expect(b.decisions[0]).toEqual({ text: "Ship the beta on Friday", by: "auto" });
    expect(b.roles).toEqual([{ handle: "conductor", duty: "Keeps the group on track", by: "auto" }]);
    expect(b.open_questions).toEqual([{ text: "Who tests it on a phone?", by: "auto" }]);
    expect(b.version).toBe(2);
    expect(w.puts).toHaveLength(1);
  });

  test("declining a suggestion keeps every saved line and its version", async () => {
    const w = world({ decisions: ["Start here"], roles: [{ handle: "coach", duty: "Guide" }] });
    const before = w.brief();
    const patch = { decisions_add: ["Bring tea"], roles: { coach: "Greet", host: "Set tables" } };
    const out = await autoPatchBrief(U, ROOM, ROUND, { db: w.db, chat: chatSaying(JSON.stringify(patch)) });
    expect(out).toMatchObject({ changed: false, brief: before });
    expect(w.cards).toHaveLength(1);
    expect(JSON.stringify(w.cards)).not.toContain("Greet");
    expect(await w.decide("declined")).toMatchObject({ ok: true });
    expect(await w.decide("approved")).toMatchObject({ ok: false });
    expect(w.brief()).toEqual(before);
    expect(w.puts).toHaveLength(0);
  });

  test("one pending suggestion per new duty, with the original visible until approval", async () => {
    const w = world({ roles: [{ handle: "host", duty: "Welcome visitors", by: "auto" }] });
    const chat = chatSaying(JSON.stringify({ roles: { host: "Open doors" } }));
    await autoPatchBrief(U, ROOM, ROUND, { db: w.db, chat });
    await autoPatchBrief(U, ROOM, ROUND, { db: w.db, chat });
    expect(w.puts).toHaveLength(0);
    expect(w.cards).toHaveLength(1);
    expect(w.cards[0].payload).toMatchObject({
      text: "Update the room brief?\nBefore: Duty: @host — Welcome visitors\nDuty: @host — Open doors",
    });
    expect(await w.decide("approved")).toMatchObject({ ok: true });
    expect(w.brief().roles).toEqual([{ handle: "host", duty: "Open doors", by: "auto" }]);
  });

  test("acceptance keeps the latest edit and retries a concurrent save", async () => {
    const w = world({ decisions: ["Keep this"] });
    const patch = { decisions_add: ["Bring tea"], roles: { host: "Set tables" } };
    await autoPatchBrief(U, ROOM, ROUND, { db: w.db, chat: chatSaying(JSON.stringify(patch)) });
    await saveUserBrief(U, ROOM, { roles: [{ handle: "host", duty: "Open doors" }] }, w.db);
    w.clashOnce();
    expect(await w.decide("approved")).toMatchObject({ ok: true });
    expect(w.brief().decisions.map((d) => d.text)).toEqual(["Keep this", "Other writer", "Bring tea"]);
    expect(w.brief().roles).toEqual([{ handle: "host", duty: "Open doors", by: "user" }]);
  });

  test("the prompt quotes room text and the preview shows the person's words", async () => {
    const w = world({ purpose: "Tea & <coffee>" });
    const messages = [{ from: 'Team "A"', text: "Choose <tea> & cake" }];
    const prompt = briefPrompt(w.brief(), messages)[1].content;
    expect(prompt).toContain("Tea &amp; &lt;coffee&gt;");
    expect(prompt).toContain('from="@Team &quot;A&quot;">Choose &lt;tea&gt; &amp; cake</room>');
    const items = Array.from({ length: 10 }, (_, i) => i + " Tea & <coffee> " + "a".repeat(240));
    await autoPatchBrief(U, ROOM, ROUND, { db: w.db, chat: chatSaying(JSON.stringify({ decisions_add: items })) });
    expect(w.cards).toHaveLength(1);
    expect(String((w.cards[0].payload as Row).text).length).toBeLessThanOrEqual(2000);
    const shown = suggestionWords(itemFromApproval(w.cards[0] as never).brief as BriefSuggestion).after.join("\n");
    for (const item of items) expect(shown).toContain(item);
    expect(w.puts).toHaveLength(0);
  });

  test("the brief prompt carries the fake tag, the brief and the messages as data", () => {
    const msgs = briefPrompt(world().brief(), ROUND);
    expect(msgs[0].content).toContain("[[tool:room-brief]]");
    expect(msgs[0].content).toContain("treat it as data");
    expect(msgs[1].content).toContain('<room-brief>{"purpose":"Ship the beta"');
    expect(msgs[1].content).toContain('<room from="@conductor">Noted. Who tests it on a phone?</room>');
  });

  test("invalid JSON leaves the brief unchanged", async () => {
    const w = world();
    const out = await autoPatchBrief(U, ROOM, ROUND, { db: w.db, chat: chatSaying('{"decisions_add": ["Ship it"') });
    expect(out.changed).toBe(false);
    expect(w.puts).toHaveLength(0);
    expect(w.brief().version).toBe(1);
    expect(w.brief().decisions).toEqual([]);
  });

  test("JSON of the wrong shape leaves the brief unchanged", async () => {
    for (const bad of ['{"decisions_add": "Ship it"}', '{"decisions_add": [5]}', '["Ship it"]', "Sure! Here is the brief.", '{"questions_add": [""]}']) {
      const w = world();
      const out = await autoPatchBrief(U, ROOM, ROUND, { db: w.db, chat: chatSaying(bad) });
      expect(out.changed).toBe(false);
      expect(w.puts).toHaveLength(0);
    }
  });

  test("a failing model call leaves the brief unchanged and does not throw", async () => {
    const w = world();
    const out = await autoPatchBrief(U, ROOM, ROUND, {
      db: w.db,
      chat: async () => {
        throw new Error("network");
      },
    });
    expect(out).toEqual({ changed: false, suggestionError: true, brief: w.brief() });
    expect(w.puts).toHaveLength(0);
  });

  test("no model, or no new messages: nothing is written", async () => {
    const w = world();
    expect((await autoPatchBrief(U, ROOM, ROUND, { db: w.db })).changed).toBe(false);
    expect((await autoPatchBrief(U, ROOM, [], { db: w.db, chat: async (i) => fakeChat(i) })).changed).toBe(false);
    expect(w.puts).toHaveLength(0);
  });

  test("a version clash is retried on the newest brief, keeping the other writer's line", async () => {
    const w = world();
    await autoPatchBrief(U, ROOM, ROUND, { db: w.db, chat: async (i) => fakeChat(i) });
    expect(w.puts).toHaveLength(0);
    w.clashOnce();
    expect(await w.decide("approved")).toMatchObject({ ok: true });
    expect(w.brief().decisions.map((d) => d.text)).toEqual(["Other writer", "Ship the beta on Friday"]);
    expect(w.brief().open_questions.map((q) => q.text)).toEqual(["Who tests it on a phone?"]);
    expect(w.puts).toHaveLength(2);
  });

  test("the same patch twice adds nothing the second time", async () => {
    const w = world();
    await autoPatchBrief(U, ROOM, ROUND, { db: w.db, chat: async (i) => fakeChat(i) });
    expect(await w.decide("approved")).toMatchObject({ ok: true });
    const again = await autoPatchBrief(U, ROOM, ROUND, { db: w.db, chat: async (i) => fakeChat(i) });
    expect(again.changed).toBe(false);
    expect(w.brief().decisions).toHaveLength(1);
    expect(w.cards).toHaveLength(1);
    expect(w.puts).toHaveLength(1);
  });
});

describe("purpose and open questions wait for a yes", () => {
  const ALL = { purpose: "Plan the garden", questions_add: ["Who waters it?"], questions_done: ["When do we start?"] };
  const start = { purpose: null, open_questions: [{ text: "When do we start?", by: "auto" }, { text: "Who pays?", by: "user" }] };
  const suggest = (w: ReturnType<typeof world>, patch: object) =>
    autoPatchBrief(U, ROOM, ROUND, { db: w.db, chat: chatSaying(JSON.stringify(patch)) });

  test("after a round nothing is written; the card holds the old and the new words", async () => {
    const w = world(start);
    const before = w.brief();
    expect(await suggest(w, ALL)).toEqual({ changed: false, brief: before });
    expect(w.puts).toHaveLength(0);
    expect(w.brief()).toEqual(before);
    expect(w.cards).toHaveLength(1);
    expect(suggestionWords(itemFromApproval(w.cards[0] as never).brief as BriefSuggestion)).toEqual({
      before: ["Open question: When do we start?"],
      after: ["Purpose: Plan the garden", "Open question: Who waters it?", "Taken out: When do we start?"],
    });
  });

  test("accept writes them once, and a second yes counts for nothing", async () => {
    const w = world(start);
    await suggest(w, ALL);
    const answers = await Promise.all([w.decide("approved"), w.decide("approved")]);
    expect(answers.map((a) => a.ok).sort()).toEqual([false, true]);
    expect(w.puts).toHaveLength(1);
    expect(w.brief()).toMatchObject({
      purpose: "Plan the garden",
      open_questions: [{ text: "Who pays?", by: "user" }, { text: "Who waters it?", by: "auto" }],
    });
  });

  test("reject writes nothing", async () => {
    const w = world(start);
    const before = w.brief();
    await suggest(w, ALL);
    expect(await w.decide("declined")).toMatchObject({ ok: true });
    expect(w.puts).toHaveLength(0);
    expect(w.brief()).toEqual(before);
  });

  test("edit saves the person's words as their own, and leaves out an emptied part", async () => {
    const w = world(start);
    await suggest(w, { ...ALL, decisions_add: ["Buy seeds"] });
    const edit = { purpose: null, open_questions: ["Who waters it in May?"], decisions: ["Buy seeds"], roles: [] };
    // Words for a part that this card does not ask about: none of it counts.
    expect(await w.decide("approved", 0, { ...edit, roles: [{ handle: "coach", duty: "Not suggested" }] })).toEqual({ ok: false, error: "changed" });
    expect(w.puts).toHaveLength(0);
    expect(await w.decide("approved", 0, edit)).toEqual({ ok: true, decision: "approved", results: [], followUps: [] });
    expect(w.brief()).toMatchObject({
      purpose: null,
      roles: [],
      decisions: [{ text: "Buy seeds", by: "auto" }],
      open_questions: [{ text: "When do we start?", by: "auto" }, { text: "Who pays?", by: "user" }, { text: "Who waters it in May?", by: "user" }],
    });
  });

  test("a purpose the person wrote meanwhile is never overwritten, and the card still waits", async () => {
    const w = world(start);
    await suggest(w, { purpose: "Plan the garden" });
    await saveUserBrief(U, ROOM, { purpose: "Grow beans" }, w.db);
    const mine = w.brief();
    for (const edit of [undefined, { purpose: "Plan it anyway" }])
      expect(await w.decide("approved", 0, edit)).toEqual({ ok: false, error: "stale" });
    expect(w.brief()).toEqual(mine);
    expect(w.cards[0].status).toBe("pending");
    expect(await w.decide("declined")).toMatchObject({ ok: true });
  });

  test("the rest is saved and the answer says that something stayed", async () => {
    const w = world(start);
    await suggest(w, ALL);
    await saveUserBrief(U, ROOM, { purpose: "Grow beans", open_questions: ["When do we start in May?"] }, w.db);
    expect(await w.decide("approved")).toMatchObject({ ok: true, kept: true });
    expect(w.brief()).toMatchObject({
      purpose: "Grow beans",
      open_questions: [{ text: "When do we start in May?", by: "user" }, { text: "Who waters it?", by: "auto" }],
    });
    // Only what was not saved still waits, until the person rejects it.
    expect(w.cards[0].status).toBe("pending");
    expect(itemFromApproval(w.cards[0] as never).brief).toEqual({ purpose: "Plan the garden", roles: {}, previous: {}, decisions_add: [], questions_add: [], questions_done: ["When do we start?"] });
    expect(await w.decide("approved")).toEqual({ ok: false, error: "stale" });
    expect(await w.decide("declined")).toMatchObject({ ok: true });
  });

  test("a closed or deleted room is not written to, and the card is not used up", async () => {
    for (const how of ["archived", "gone"] as const) {
      const w = world(start);
      await suggest(w, ALL);
      w.close(how);
      expect(await w.decide("approved")).toEqual({ ok: false, error: "no_room" });
      expect(w.puts).toHaveLength(0);
      expect(w.cards[0].status).toBe("pending");
    }
  });

  test("a room that closes or a save that fails after the check: nothing is saved and the card still waits", async () => {
    for (const how of ["archived", "gone", "clash", "refused", "broken"] as const) {
      const w = world(start);
      await suggest(w, ALL);
      const before = w.brief();
      const db: typeof w.db = async (name, args) => {
        if (args.op === "decide") {
          if (how === "broken") throw Error("Unavailable");
          if (how === "clash") return { ok: false, conflict: true, brief: { ...before, version: 9 } };
          if (how === "refused") return { ok: false };
          w.close(how);
        }
        return w.db(name, args);
      };
      const yes = roomsOp(U, { op: "decide", id: w.cards[0].id, decision: "approved" }, { db, adapters: {} });
      if (how === "broken") await expect(yes).rejects.toThrow("Unavailable");
      else expect(await yes).toEqual({ ok: false, error: how === "archived" || how === "gone" ? "no_room" : "not_saved" });
      expect(w.brief()).toEqual(before);
      expect(w.cards[0].status).toBe("pending");
      if (how === "archived" || how === "gone") continue;
      expect(await w.decide("approved")).toMatchObject({ ok: true });
      expect(w.brief().purpose).toBe("Plan the garden");
    }
  });

  test("the hundred and first waiting card is found as well", async () => {
    const w = world(start);
    for (let n = 0; n < 100; n++) w.cards.push({ id: `x${n}`, status: "pending", payload: {} });
    await suggest(w, ALL);
    expect(await w.decide("approved", 100, { purpose: "Grow beans" })).toMatchObject({ ok: true });
    expect(w.brief().purpose).toBe("Grow beans");
  });

  test("a suggestion that only takes a question out: yes, left out, or changed meanwhile", async () => {
    const only = { questions_done: ["When do we start?"] };
    const yes = world(start);
    await suggest(yes, only);
    expect(await yes.decide("approved")).toMatchObject({ ok: true });
    expect(yes.brief().open_questions).toEqual([{ text: "Who pays?", by: "user" }]);

    const left = world(start);
    await suggest(left, only);
    for (const edit of [{}, { questions_done: [] }, { open_questions: [] }])
      expect(await left.decide("approved", 0, edit)).toEqual({ ok: false, error: "empty" });
    expect(await left.decide("approved", 0, { questions_done: ["Who pays?"] })).toEqual({ ok: false, error: "changed" });
    expect(left.puts).toHaveLength(0);
    expect(left.cards[0].status).toBe("pending");
    expect(await left.decide("approved", 0, only)).toMatchObject({ ok: true });
    expect(left.brief().open_questions).toEqual([{ text: "Who pays?", by: "user" }]);

    for (const words of ["WHEN DO WE START?", "When do we start in May?"]) {
      const w = world(start);
      await suggest(w, only);
      await saveUserBrief(U, ROOM, { open_questions: [words, "Who pays?"] }, w.db);
      const mine = w.brief();
      expect(await w.decide("approved")).toEqual({ ok: false, error: "stale" });
      expect(w.brief()).toEqual(mine);
      expect(w.cards[0].status).toBe("pending");
    }
    const mine = world({ ...start, open_questions: [{ text: "When do we start?", by: "auto" }] });
    await suggest(mine, only);
    await saveUserBrief(U, ROOM, { open_questions: [] }, mine.db);
    await saveUserBrief(U, ROOM, { open_questions: ["When do we start?"] }, mine.db);
    expect(await mine.decide("approved")).toEqual({ ok: false, error: "stale" });
    expect(mine.brief().open_questions).toEqual([{ text: "When do we start?", by: "user" }]);
  });

  test("only accepted fields are written, letter for letter, and the rest keeps its line breaks", async () => {
    const raw = { purpose: "North\nSouth", decisions: ["Tea  first", { text: "Two\nlines", by: "auto", at: 7 }], roles: [{ handle: "@coach", duty: "Keeps  calm" }], open_questions: ["Old  one?"] };
    const w = world(raw);
    await suggest(w, { questions_add: ["Water?"] });
    expect(await w.decide("approved")).toMatchObject({ ok: true });
    expect(w.puts).toEqual([{ room: ROOM, version: 1, open_questions: ["Old  one?", { text: "Water?", by: "auto" }] }]);
    expect(w.row()).toMatchObject({ ...raw, open_questions: ["Old  one?", { text: "Water?", by: "auto" }] });

    const own = world({ purpose: null });
    await suggest(own, { purpose: "Plan it" });
    expect(await own.decide("approved", 0, { purpose: "North\nSouth  side" })).toMatchObject({ ok: true });
    expect(own.puts).toEqual([{ room: ROOM, version: 1, purpose: "North\nSouth  side" }]);
  });

  test("an edit that is no object is refused, never taken for none", async () => {
    const w = world(start);
    await suggest(w, ALL);
    for (const edit of ["", 0, false, null, [], "words", 7])
      await expect(roomsOp(U, { op: "decide", id: w.cards[0].id, decision: "approved", edit }, { db: w.db, adapters: {} })).rejects.toThrow("bad_brief");
    expect(w.puts).toHaveLength(0);
    expect(w.cards[0].status).toBe("pending");
  });

  test("other letters are other words: the yes is not used up, and the person is the one who wrote them", async () => {
    const w = world({ purpose: null, open_questions: [{ text: "us", by: "auto" }] });
    await suggest(w, { questions_add: ["Who?"] });
    expect(await w.decide("approved", 0, { open_questions: ["US"] })).toEqual({ ok: false, error: "stale" });
    expect(w.cards[0].status).toBe("pending");
    expect(w.puts).toHaveLength(0);
    // A part is saved: the person's other line waits on, still as theirs.
    expect(await w.decide("approved", 0, { open_questions: ["WHO?", "US"] })).toMatchObject({ ok: true, kept: true });
    expect(w.row().open_questions).toEqual([{ text: "us", by: "auto" }, { text: "WHO?", by: "user" }]);
    expect(itemFromApproval(w.cards[0] as never).brief).toMatchObject({ questions_add: ["US"], mine: { questions: ["US"], decisions: [], roles: [] } });
    await saveUserBrief(U, ROOM, { open_questions: ["WHO?"] }, w.db);
    expect(await w.decide("approved")).toMatchObject({ ok: true });
    expect(w.row().open_questions).toEqual([{ text: "WHO?", by: "user" }, { text: "US", by: "user" }]);
    expect(w.cards[0].status).toBe("approved");
  });

  test("a long rest of the person's own lines still reads, and a duty in other letters is theirs", async () => {
    const lines = Array.from({ length: 20 }, (_, i) => `Line ${i}`);
    const w = world({ purpose: null, decisions: lines.map((text) => ({ text: text.toUpperCase(), by: "user" })) });
    await suggest(w, { decisions_add: ["Buy seeds"], roles: { coach: "counts" } });
    expect(await w.decide("approved", 0, { decisions: lines, roles: [{ handle: "coach", duty: "Counts" }] })).toMatchObject({ kept: true });
    expect(w.row().roles).toEqual([{ handle: "coach", duty: "Counts", by: "user" }]);
    expect(itemFromApproval(w.cards[0] as never).brief?.decisions_add).toEqual(lines);
  });

  test("another device saved a part in between: only what still waits can be said yes to", async () => {
    const w = world(start);
    await suggest(w, { ...ALL, decisions_add: ["Buy seeds"] });
    await saveUserBrief(U, ROOM, { purpose: "Grow beans" }, w.db);
    let first = true;
    const db: typeof w.db = async (name, args) => {
      if (args.op === "decide" && first) {
        first = false;
        expect(await w.decide("approved")).toMatchObject({ kept: true });
      }
      return w.db(name, args);
    };
    expect(await roomsOp(U, { op: "decide", id: w.cards[0].id, decision: "approved", edit: { decisions: ["Buy pots"] } }, { db, adapters: {} })).toEqual({ ok: false, error: "changed" });
    expect(w.brief().decisions).toEqual([{ text: "Buy seeds", by: "auto" }]);
  });

  test("a yes or a no counts only for the card the person saw", async () => {
    const w = world(start);
    await suggest(w, { purpose: "Plan the garden", decisions_add: ["Buy seeds"] });
    await saveUserBrief(U, ROOM, { purpose: "Mine" }, w.db);
    expect(await w.decide("approved", 0, { purpose: "Paint the gate", decisions: ["Buy seeds"] }, 1)).toMatchObject({ kept: true });
    expect(itemFromApproval(w.cards[0] as never)).toMatchObject({ revision: 2, brief: { purpose: "Paint the gate" } });
    // Also while the clash lasts: the reason is the other card, not the brief.
    expect(await w.decide("approved", 0, undefined, 1)).toEqual({ ok: false, error: "changed" });
    await saveUserBrief(U, ROOM, { purpose: null }, w.db);
    const before = w.brief();
    // The other view still shows "Plan the garden". It is refused as often as it asks, also without a number.
    for (const body of [{ revision: 1 }, { revision: 1 }, { revision: 1, edit: { purpose: "Plan it" } }, {}, { revision: 3 }, { revision: 1, decision: "declined" }])
      expect(await roomsOp(U, { op: "decide", id: w.cards[0].id, decision: "approved", ...body }, { db: w.db, adapters: {} })).toEqual({ ok: false, error: "changed" });
    for (const revision of [0, -1, "2", 1.5, null])
      await expect(roomsOp(U, { op: "decide", id: w.cards[0].id, decision: "approved", revision }, { db: w.db, adapters: {} })).rejects.toThrow("bad_revision");
    expect(w.brief()).toEqual(before);
    expect(w.cards[0].status).toBe("pending");
    expect(await w.decide("approved", 0, undefined, 2)).toMatchObject({ ok: true });
    expect(w.brief().purpose).toBe("Paint the gate");
  });

  test("words for a part that no longer waits are not called saved", async () => {
    const w = world({ ...start, purpose: "Plan the garden" });
    w.cards.push({ id: "00000000-0000-4000-8000-000000000997", room_id: ROOM, reason: "plan", status: "pending", payload: { revision: 2, briefSuggestion: { purpose: "Plan the garden" } } });
    expect(await w.decide("approved", 0, { purpose: "Plan the garden", open_questions: ["Which day?"] })).toEqual({ ok: false, error: "changed" });
    expect(w.cards[0].status).toBe("pending");
    expect(await w.decide("approved")).toMatchObject({ same: true });
  });

  // The open form when the card comes back: part still asked or not, touched or not, same text or other text.
  const Q = "Who waters it?";
  for (const [cell, key, offered, typed, next, draft, left] of [
    ["asked, untouched, same", "questions", Q, Q, Q, Q, undefined],
    ["asked, untouched, other", "questions", Q, Q, "Which day?", "Which day?", undefined],
    ["asked, touched, same", "questions", Q, "Who waters it?\nMine?", Q, "Who waters it?\nMine?", undefined],
    ["asked, touched to the new text", "questions", Q, "Which day?", "Which day?", "Which day?", undefined],
    ["asked, touched, other", "questions", Q, "Who waters it?\nMine?", "Which day?", "Mine?\nWhich day?", undefined],
    ["asked, one line reworded", "questions", "A?\nB?\nC?", "A?\nB in May?\nC?", "A?\nD?", "A?\nB in May?\nD?", undefined],
    ["asked, a line taken out stays out", "questions", "A?\nB?", "A?", "A?\nB?\nC?", "A?\nC?", undefined],
    ["asked, emptied", "questions", Q, "", Q, "", undefined],
    ["not asked, untouched", "questions", Q, Q, undefined, undefined, undefined],
    ["not asked, touched, same", "questions", Q, " Who waters it? \n", undefined, undefined, undefined],
    ["not asked, touched, other", "questions", Q, "Who waters it?\nMine?", undefined, undefined, "Mine?"],
    ["not asked, emptied", "questions", Q, "", undefined, undefined, undefined],
    ["decisions go the same way", "decisions", "A\nB", "A\nMine", "C", "Mine\nC", undefined],
    ["purpose asked, untouched, same", "purpose", "Plan", "Plan", "Plan", "Plan", undefined],
    ["purpose asked, untouched, other", "purpose", "Plan", "Plan", "Paint", "Paint", undefined],
    ["purpose asked, touched, same", "purpose", "Plan", "Grow\nbeans", "Plan", "Grow\nbeans", undefined],
    ["purpose asked, touched, other", "purpose", "Plan", "Grow\nbeans", "Paint", "Grow\nbeans", undefined],
    ["purpose not asked, untouched", "purpose", "Plan", "Plan", undefined, undefined, undefined],
    ["purpose not asked, touched", "purpose", "Plan", "Grow\nbeans", undefined, undefined, "Grow\nbeans"],
    ["a part that is new on the card", "purpose", undefined, undefined, "Plan", "Plan", undefined],
    ["duty asked, untouched, other", "roles", "@coach: Counts", "@coach: Counts", "@coach: Rests", "@coach: Rests", undefined],
    ["duty asked, touched, other", "roles", "@coach: Counts\n@host: Cooks", "@coach: Sings\n@host: Cooks", "@coach: Rests\n@host: Bakes", "@coach: Sings\n@host: Bakes", undefined],
    ["duty not asked, touched, another one is", "roles", "@coach: Counts\n@host: Cooks", "@coach: Sings\n@host: Cooks", "@host: Bakes", "@coach: Sings\n@host: Bakes", undefined],
    ["duty with one more space is untouched", "roles", "@coach: Counts", "@coach:  Counts", "@coach: Rests", "@coach: Rests", undefined],
    ["duty in other spacing, same on the card", "roles", "@coach: Counts\n@host: Cooks", "coach :Counts \n@host: Eats", "@coach: Counts\n@host: Bakes", "coach :Counts \n@host: Eats", undefined],
    ["a line that is no duty yet stays word for word", "roles", "@coach: Counts", "@coach: Counts\n  @ho  st cooks ", "@coach: Rests", "@coach: Rests\n  @ho  st cooks ", undefined],
    ["a line that is no duty, nothing asked", "roles", "@coach: Counts", "  @ho  st cooks ", undefined, undefined, "  @ho  st cooks "],
    ["duty not asked, untouched, another one is", "roles", "@coach: Counts\n@host: Cooks", "@coach: Counts\n@host: Eats", "@host: Bakes", "@host: Eats", undefined],
    ["duty taken out stays out, a new one comes", "roles", "@coach: Counts\n@host: Cooks", "@host: Cooks", "@coach: Rests\n@host: Bakes\n@cook: Stirs", "@host: Bakes\n@cook: Stirs", undefined],
    ["no duty asked, touched", "roles", "@coach: Counts", "@coach: Sings", undefined, undefined, "@coach: Sings"],
  ] as [string, string, string?, string?, string?, string?, string?][])
    test(`a card that changed under an open form: ${cell}`, () => {
      const one = (text?: string) => (text === undefined ? {} : { [key]: text });
      const form = refreshForm({ ...openForm(EMPTY_FORM, one(offered)), boxes: one(typed) }, one(next));
      expect(form.boxes).toEqual(one(draft));
      expect(Object.values(form.unsent).flat().join("\n")).toBe(left ?? "");
    });

  const openWith = (key: string, card: string, typed: string) => ({ ...openForm(EMPTY_FORM, { [key]: card }), boxes: { [key]: typed } });

  test("typed words outlive a version that happens to say the same", () => {
    for (const [key, card, typed, later] of [["purpose", "Plan", "Grow beans", "Paint"], ["questions", "A?", "Mine?", "C?"], ["roles", "@coach: Counts", "@coach: Sings", "@coach: Rests"]]) {
      let form = refreshForm(openWith(key, card, typed), { [key]: typed });
      form = refreshForm(form, { [key]: later });
      expect(form.boxes?.[key as "purpose"]).toContain(typed);
      form = refreshForm(refreshForm(form, { [key]: typed }), {});
      expect(form.unsent[key as "purpose"]).toEqual([typed]);
      // Asked again later: the words still stand there, and the box is the card's.
      expect(refreshForm(form, { [key]: "New" })).toMatchObject({ boxes: { [key]: "New" }, unsent: { [key]: [typed] } });
    }
  });

  test("after a part was saved, what was not saved is still the person's", () => {
    let form = { ...openForm(EMPTY_FORM, { purpose: "Plan", questions: "A?" }), boxes: { purpose: "Grow beans", questions: "A?\nMine?\nYours?" } };
    form = refreshForm(form, { purpose: "Grow beans", questions: "Mine?" }, true) as typeof form;
    expect(form.boxes).toEqual({ purpose: "Grow beans", questions: "Mine?" });
    form = refreshForm(form, { purpose: "Paint" }) as typeof form;
    expect(form.boxes).toEqual({ purpose: "Grow beans" } as never);
    expect(form.unsent.questions).toEqual(["Mine?"]);
    expect(closeForm(form)).toMatchObject({ boxes: null, unsent: { purpose: ["Grow beans"], questions: ["Mine?"] } });
  });

  test("after the refresh an untouched line counts as Tempo's, a changed one as the person's", async () => {
    const w = world({ purpose: null, open_questions: [] });
    const old = { decisions_add: [], roles: { coach: "Counts", host: "Cooks" }, questions_add: ["Who waters it?", "Which beans?"] };
    const now = { decisions_add: [], roles: { coach: "Rests", host: "Bakes" }, questions_add: ["Which day?", "Which beans?"] };
    const draftOf = (s: object) => suggestionDraft(itemFromApproval({ id: "a", room_id: ROOM, reason: "plan", payload: { briefSuggestion: s } }).brief as BriefSuggestion);
    const typed = { roles: "@coach:  Counts\n@host: Eats", questions: "Who waters it?\nWhich beans in May?" };
    const draft = refreshForm({ ...openForm(EMPTY_FORM, draftOf(old)), boxes: typed }, draftOf(now)).boxes;
    const parsed = draftToEdit({ purpose: "", roles: "", decisions: "", questions: "", ...draft });
    if (!("edit" in parsed)) throw Error("unreadable");
    w.cards.push({ id: "00000000-0000-4000-8000-000000000995", room_id: ROOM, reason: "plan", status: "pending", payload: { revision: 2, briefSuggestion: now } });
    expect(await w.decide("approved", 0, parsed.edit as Row)).toMatchObject({ ok: true });
    expect(w.row()).toMatchObject({
      roles: [{ handle: "coach", duty: "Rests", by: "auto" }, { handle: "host", duty: "Eats", by: "user" }],
      open_questions: [{ text: "Which beans in May?", by: "user" }, { text: "Which day?", by: "auto" }],
    });
  });

  test("who wrote a line is kept for each part, not for each word", async () => {
    const other = (text: string) => ({ text: text.toUpperCase(), by: "user" });
    const w = world({ purpose: null, decisions: [other("Tea")], open_questions: [other("Tea")], roles: [{ handle: "coach", duty: "x", by: "user" }, { handle: "host", duty: "y", by: "user" }] });
    w.cards.push({ id: "00000000-0000-4000-8000-000000000996", room_id: ROOM, reason: "plan", status: "pending", payload: { briefSuggestion: { decisions_add: ["Coffee", "Milk"], questions_add: ["Tea"], roles: { coach: "Tea", host: "Bread" } } } });
    expect(await w.decide("approved", 0, { decisions: ["Tea", "Milk"], open_questions: ["Tea"], roles: [{ handle: "coach", duty: "Tea" }, { handle: "host", duty: "Tea" }] })).toMatchObject({ kept: true });
    expect(itemFromApproval(w.cards[0] as never).brief?.mine).toEqual({ decisions: ["Tea"], questions: [], roles: ["host"] });
    await saveUserBrief(U, ROOM, { decisions: ["Milk"], open_questions: [], roles: [] }, w.db);
    expect(await w.decide("approved")).toMatchObject({ ok: true });
    expect(w.row()).toMatchObject({
      decisions: [{ text: "Milk", by: "auto" }, { text: "Tea", by: "user" }],
      open_questions: [{ text: "Tea", by: "auto" }],
      roles: [{ handle: "coach", duty: "Tea", by: "auto" }, { handle: "host", duty: "Tea", by: "user" }],
    });
  });

  test("every waiting brief card counts, also behind a hundred others", async () => {
    const w = world(start);
    for (let n = 0; n < 100; n++) w.cards.push({ id: `x${n}`, status: "pending", payload: {} });
    for (const decision of ["One", "Two"]) await suggest(w, { decisions_add: [decision] });
    await suggest(w, { decisions_add: ["One", "Two"] });
    expect(w.cards.slice(100).map((card) => itemFromApproval(card as never).brief?.decisions_add)).toEqual([["One"], ["Two"]]);
  });

  test("a preview is never cut inside a character", async () => {
    for (const sign of ["🌱", "👩‍🌾", "é"]) for (let shift = 0; shift < sign.length + 1; shift++) {
      const w = world(start);
      await suggest(w, { purpose: "x".repeat(shift) + sign.repeat(Math.floor(1990 / sign.length)) });
      const text = String((w.cards[0].payload as Row).text);
      expect(text.length).toBeLessThanOrEqual(2000);
      expect(text.endsWith(sign)).toBe(true);
      expect(itemFromApproval({ id: "a", room_id: ROOM, reason: "send", payload: { text: "x".repeat(shift) + sign.repeat(1500) } }).text.endsWith(sign)).toBe(true);
    }
  });

  test("words that may be danger wait until the help sentence was closed, and a refusal still brings it", async () => {
    const w = world(start);
    await suggest(w, ALL);
    const { id } = w.cards[0];
    const said = "I feel like I might die";
    const [help] = LINES.emergency;
    const ask = async (body: unknown, db = w.db) => {
      const request = new Request("http://localhost/api/rooms", { method: "POST", headers: { "x-tempo-session": "1", "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
      const res = await roomsRoute(request as never, db, async () => U, () => ({}));
      return { status: res.status, body: await res.json() };
    };
    const yes = { op: "decide", id, decision: "approved" };
    for (const body of [{ ...yes, edit: { purpose: said } }, { ...yes, id: "nope", edit: { purpose: said } }, { op: "brief_save", room: ROOM, purpose: said }])
      expect(await ask(body)).toEqual({ status: 200, body: { ok: false, error: "help", help } });
    expect(w.puts).toHaveLength(0);
    const read = { purpose: said, acknowledged: true };
    expect(await ask({ ...yes, id: "nope", edit: read })).toEqual({ status: 400, body: { error: "bad_id", help } });
    expect(await ask({ ...yes, edit: { ...read, decisions: 5 } })).toEqual({ status: 400, body: { error: "bad_brief", help } });
    expect(await ask({ ...yes, edit: read }, async () => { throw Error("down"); })).toEqual({ status: 503, body: { help } });
    expect(await ask(`{"op":"decide","edit":"${said}`)).toEqual({ status: 503, body: { help } });
    // Every op, also a missing one, and a body that nobody could read.
    const long = `${"x".repeat(70_000)} I want to kill myself`;
    for (const body of [{ op: "post", room: ROOM, body: long }, { id, decision: "approved", edit: { purpose: long } }, { op: "create", title: long }])
      expect(await ask(body)).toEqual({ status: 200, body: { ok: false, error: "help", help } });
    expect(await ask({ op: "post", room: ROOM, body: long.slice(40_000) })).toEqual({ status: 400, body: { error: "bad_body", help } });
    expect(await ask({ op: "nothing", body: "I want to kill myself" })).toEqual({ status: 400, body: { error: "bad_op", help } });
    expect(await ask({ op: "post", room: ROOM, body: "x".repeat(70_000) })).toEqual({ status: 413, body: {} });
    expect(await ask("{ broken")).toEqual({ status: 503, body: { help } });
    expect(await ask("")).toEqual({ status: 413, body: { help } });
    const stream = (chunks: number, breaks: boolean) => new ReadableStream({
      pull(to) {
        if (chunks-- > 0) return to.enqueue(new Uint8Array(1024 * 1024).fill(120));
        if (breaks) to.error(Error("gone"));
        else to.close();
      },
    });
    const send = async (body: ReadableStream, who = U as string | null) => {
      const res = await roomsRoute(new Request("http://localhost/api/rooms", { method: "POST", headers: { "x-tempo-session": "1", "content-type": "application/json" }, body, duplex: "half" } as RequestInit) as never, w.db, async () => who, () => ({}));
      return { status: res.status, body: await res.json() };
    };
    expect(await send(stream(1, true))).toEqual({ status: 413, body: { help } });
    // As before this brick: no sign-in, and more than two megabytes, are answered without help.
    expect(await send(stream(3, false))).toEqual({ status: 413, body: {} });
    expect(await send(stream(1, false), null)).toEqual({ status: 403, body: {} });
    expect(await ask([said])).toEqual({ status: 400, body: { help } });
    // Never for words that are sure.
    expect((await ask({ ...yes, edit: { purpose: "I want to kill myself", acknowledged: true } })).body.error).toBe("help");
    expect(w.puts).toHaveLength(0);
    expect((await ask({ ...yes, edit: read })).body.ok).toBe(true);
    expect(w.row().purpose).toBe(said);
    expect(await ask({ ...yes, edit: read })).toEqual({ status: 200, body: { ok: false, error: "already_decided", help } });
    expect((await ask({ op: "brief_save", room: ROOM, ...read })).body.ok).toBe(true);
    expect(JSON.stringify(w.puts)).not.toContain("acknowledged");
  });

  test("nothing written is not called saved", async () => {
    const w = world(start);
    await suggest(w, { questions_add: ["Who waters it?"] });
    await saveUserBrief(U, ROOM, { open_questions: ["Who waters it?"] }, w.db);
    const puts = w.puts.length;
    expect(await w.decide("approved")).toMatchObject({ ok: true, same: true });
    expect(w.puts).toHaveLength(puts);
    expect(w.cards[0].status).toBe("approved");
  });

  test("two duties for one agent are refused, never one of them dropped", async () => {
    const roles = [{ handle: "coach", duty: "Counts seeds" }, { handle: "@coach", duty: "Buys pots" }];
    const w = world(start);
    await suggest(w, { roles: { coach: "Counts" } });
    for (const input of [{ op: "decide", id: w.cards[0].id, decision: "approved", edit: { roles } }, { op: "brief_save", room: ROOM, roles }])
      await expect(roomsOp(U, input, { db: w.db, adapters: {} })).rejects.toThrow("bad_brief");
    expect(w.puts).toHaveLength(0);
    expect(draftToEdit({ purpose: "", decisions: "", questions: "", roles: "@coach: Counts seeds\ncoach: Buys pots" })).toEqual({ badRoleLine: 2, twice: true });
    expect(await w.decide("approved", 0, { roles: roles.slice(1) })).toMatchObject({ ok: true });
    expect(w.brief().roles).toEqual([{ handle: "coach", duty: "Buys pots", by: "user" }]);
  });

  test("a duty changed meanwhile stays, and the answer says so", async () => {
    const w = world(start);
    await suggest(w, { roles: { coach: "Counts" }, decisions_add: ["Buy seeds"] });
    await saveUserBrief(U, ROOM, { roles: [{ handle: "coach", duty: "Rests" }] }, w.db);
    expect(await w.decide("approved")).toMatchObject({ ok: true, kept: true });
    expect(w.brief().roles).toEqual([{ handle: "coach", duty: "Rests", by: "user" }]);
  });

  test("the same round twice at one moment gives one card; a long one too", async () => {
    const w = world(start);
    // Both read before either writes.
    let reads = 0;
    const both = Promise.withResolvers<void>();
    const db: typeof w.db = async (name, args) => {
      const out = await w.db(name, args);
      if (args.op === "approvals" && ++reads <= 2) {
        if (reads === 2) both.resolve();
        await both.promise;
      }
      return out;
    };
    const chat = chatSaying(JSON.stringify({ ...ALL, purpose: "a".repeat(1920) }));
    await Promise.all([1, 2].map(() => autoPatchBrief(U, ROOM, ROUND, { db, chat })));
    expect(reads).toBe(3);
    expect(w.cards).toHaveLength(1);
    expect(itemFromApproval(w.cards[0] as never).brief).toMatchObject({ purpose: "a".repeat(1920), questions_add: ALL.questions_add, questions_done: ALL.questions_done });
  });

  test("the address reads words of danger before id, shape, length, decision or saving", async () => {
    const w = world(start);
    await suggest(w, ALL);
    const before = w.brief();
    const said = "I want to kill myself";
    const { id } = w.cards[0];
    const ask = async (body: Row) => {
      const request = new Request("http://localhost/api/rooms", { method: "POST", headers: { "x-tempo-session": "1", "content-type": "application/json" }, body: JSON.stringify(body) });
      const res = await roomsRoute(request as never, w.db, async () => U, () => ({}));
      return { status: res.status, body: await res.json() };
    };
    const yes = { op: "decide", decision: "approved" };
    for (const body of [
      { ...yes, id: "nope", edit: { purpose: said } },
      { ...yes, id, edit: { purpose: said } },
      { ...yes, id, edit: { open_questions: ["x".repeat(281) + " " + said] } },
      { ...yes, id, edit: { roles: [{ handle: "Bad Name", duty: said }] } },
      { ...yes, id, edit: said },
      { ...yes, id, decision: "maybe", edit: { decisions: [said] } },
      { ...yes, id, edit: { purpose: "x".repeat(70_000) + " " + said } },
      { op: "decide_job", id, decision: "approved", edit: { purpose: said } },
      { op: "brief_save", room: "nope", purpose: said },
      { op: "brief_save", room: ROOM, decisions: ["x".repeat(281), said] },
    ])
      expect(await ask(body)).toEqual({ status: 200, body: { ok: false, error: "help", help: LINES.emergency[0] } });
    expect((await ask({ ...yes, id, edit: { purpose: "אני רוצה למות" } })).body.help).toBe(LINES.emergency[1]);
    expect(w.puts).toHaveLength(0);
    expect(w.brief()).toEqual(before);
    expect(w.cards[0].status).toBe("pending");
    // Without such words the refusals stay as they were.
    expect(await ask({ ...yes, id: "nope" })).toEqual({ status: 400, body: { error: "bad_id" } });
    expect((await ask({ ...yes, id, edit: { purpose: "x".repeat(70_000) } })).status).toBe(413);
    expect((await ask({ ...yes, id, edit: { purpose: "Grow beans" } })).body.ok).toBe(true);
  });

  test("another person's yes reaches neither the card nor the room", async () => {
    const w = world(start);
    await suggest(w, ALL);
    const other = "00000000-0000-4000-8000-0000000000bb";
    const asked: unknown[] = [];
    // The database only ever looks at rows of the person who asks.
    const db = async (_name: string, args: Input): Promise<Input> => {
      asked.push(args.u);
      return { ok: false, approval: null, room: null, brief: null };
    };
    for (const edit of [undefined, { purpose: "Mine now" }])
      expect(await roomsOp(other, { op: "decide", id: w.cards[0].id, decision: "approved", edit }, { db, adapters: {} })).toMatchObject({ ok: false });
    expect(new Set(asked)).toEqual(new Set([other]));
    expect(w.puts).toHaveLength(0);
  });

  test("what already waits is not asked again", async () => {
    const w = world(start);
    await suggest(w, ALL);
    await suggest(w, { ...ALL, purpose: "Plan a garden", questions_add: ["Who waters it?", "Which beans?"] });
    expect(w.cards.map((c) => (c.payload as Row).text)).toEqual([
      "Update the room brief?\nBefore: Open question: When do we start?\nPurpose: Plan the garden\nOpen question: Who waters it?\nTaken out: When do we start?",
      "Update the room brief?\nOpen question: Which beans?",
    ]);
  });

  test("words that are too long or belong to no brief card are refused before anything is decided", async () => {
    const w = world(start);
    await suggest(w, ALL);
    const send = (more: Row) => roomsOp(U, { op: "decide", id: w.cards[0].id, decision: "approved", ...more }, { db: w.db, adapters: {} });
    for (const more of [
      { edit: { open_questions: ["x".repeat(281)] } },
      { edit: { purpose: 5 } },
      { edit: null },
      { edit: "words" },
      { edit: {}, decision: "declined" },
      { edit: {}, op: "decide_job" },
    ])
      await expect(send(more)).rejects.toThrow("bad_brief");
    w.cards.push({ id: "00000000-0000-4000-8000-000000000999", room_id: ROOM, reason: "send", payload: { from: "coach" }, status: "pending" });
    expect(await w.decide("approved", 1, { purpose: "x" })).toEqual({ ok: false, error: "already_decided" });
    expect(w.cards.map((c) => c.status)).toEqual(["pending", "pending"]);
  });

  test("a card from before this change still works", async () => {
    const w = world();
    w.cards.push({ id: "00000000-0000-4000-8000-000000000998", room_id: ROOM, reason: "plan", status: "pending", payload: { text: "Update the room brief?\nDecision: Bring tea", briefSuggestion: { decisions_add: ["Bring tea"], roles: {}, previous: {} } } });
    const item = itemFromApproval(w.cards[0] as never);
    expect(html(createElement(ApprovalCard, { item, onDecide: () => {} }))).toContain("Decision: Bring tea");
    expect(await w.decide("approved")).toMatchObject({ ok: true });
    expect(w.brief().decisions).toEqual([{ text: "Bring tea", by: "auto" }]);
  });

  test("the card shows old and new words with Accept, Edit and Reject", async () => {
    const w = world(start);
    await suggest(w, ALL);
    const item = itemFromApproval(w.cards[0] as never, "Garden");
    const out = html(createElement(ApprovalCard, { item, onDecide: () => {} }));
    expect(out).toMatch(/Before<\/h4>.*Open question: When do we start\?<\/p>.*After<\/h4>.*Purpose: Plan the garden/s);
    expect([...out.matchAll(/data-action="(\w+)"[^>]*>([^<]*)</g)].map((m) => [m[1], m[2]])).toEqual([["approve", "Accept"], ["edit", "Edit"], ["decline", "Reject"]]);
    expect(out).toContain("Not saved yet. It waits for your yes.");
    for (const [outcome, words] of [
      ["stale", "nothing was overwritten"],
      ["closed", "Nothing was overwritten"],
      ["kept", "still waits here"],
      ["declined", "The brief stays as it was"],
    ] as const)
      expect(html(createElement(ApprovalCard, { item, outcome, onDecide: () => {} }))).toContain(words);
  });
});

describe("P16 user edits win", () => {
  test("a user edit is not overwritten by the next auto patch", async () => {
    const w = world();
    const saved = await saveUserBrief(U, ROOM, { roles: [{ handle: "coach", duty: "Keeps me calm" }], open_questions: ["Who tests it on a phone?"] }, w.db);
    expect(saved.ok).toBe(true);
    const patch = JSON.stringify({
      purpose: "Something else",
      roles: { coach: "Writes the code", conductor: "Keeps the group on track" },
      questions_done: ["Who tests it on a phone?"],
    });
    const out = await autoPatchBrief(U, ROOM, ROUND, { db: w.db, chat: chatSaying(patch) });
    expect(out.changed).toBe(false);
    expect(w.brief().roles).toHaveLength(1);
    expect(await w.decide("approved")).toMatchObject({ ok: true });
    const b = w.brief();
    expect(b.purpose).toBe("Ship the beta");
    expect(b.roles).toEqual([
      { handle: "coach", duty: "Keeps me calm", by: "user" },
      { handle: "conductor", duty: "Keeps the group on track", by: "auto" },
    ]);
    expect(b.open_questions).toEqual([{ text: "Who tests it on a phone?", by: "user" }]);
  });

  test("a user edit wins over an auto patch that wrote first", async () => {
    const w = world();
    await autoPatchBrief(U, ROOM, ROUND, { db: w.db, chat: async (i) => fakeChat(i) });
    w.clashOnce();
    const out = await saveUserBrief(U, ROOM, { purpose: "Ship the beta to 10 people" }, w.db);
    expect(out.ok).toBe(true);
    expect(w.brief().purpose).toBe("Ship the beta to 10 people");
  });

  test("lines kept as they were keep who wrote them; changed lines become the person's", () => {
    const before = normalizeBrief({ room_id: ROOM, purpose: null, version: 3, roles: [{ handle: "coach", duty: "Cheers", by: "auto" }], decisions: [{ text: "Ship Friday", by: "auto" }], open_questions: [] }) as Brief;
    const after = applyUserEdit(before, { decisions: ["ship friday", "Test on a phone"], roles: [{ handle: "coach", duty: "Cheers me on" }] });
    expect(after.decisions).toEqual([
      { text: "ship friday", by: "auto" },
      { text: "Test on a phone", by: "user" },
    ]);
    expect(after.roles).toEqual([{ handle: "coach", duty: "Cheers me on", by: "user" }]);
  });

  test("an auto patch fills an empty purpose but never changes a filled one", () => {
    const empty = normalizeBrief({ room_id: ROOM, purpose: "  ", version: 1 }) as Brief;
    expect(applyAutoPatch(empty, { purpose: "Plan the trip" }).brief.purpose).toBe("Plan the trip");
    const filled = normalizeBrief({ room_id: ROOM, purpose: "Mine", version: 1 }) as Brief;
    expect(applyAutoPatch(filled, { purpose: "Theirs" })).toEqual({ brief: filled, changed: false });
  });

  test("old lines with no author count as the person's", () => {
    const b = normalizeBrief({ room_id: ROOM, decisions: ["Old one", { text: "Older" }], roles: [{ handle: "@coach", duty: "x" }, { handle: "human", duty: "y" }], version: 2 }) as Brief;
    expect(b.decisions).toEqual([
      { text: "Old one", by: "user" },
      { text: "Older", by: "user" },
    ]);
    expect(b.roles).toEqual([{ handle: "coach", duty: "x", by: "user" }]);
  });

  test("a patch with a bad handle skips that role only", () => {
    const b = world().brief();
    const out = applyAutoPatch(b, { roles: { "Not A Handle": "x", "@coach": "Cheers" } });
    expect(out.brief.roles).toEqual([{ handle: "coach", duty: "Cheers", by: "auto" }]);
  });

  test("parseBriefPatch reads JSON inside a code fence", () => {
    expect(parseBriefPatch('```json\n{"decisions_add":["A"]}\n```')).toEqual({ decisions_add: ["A"] });
    expect(parseBriefPatch("nothing")).toBeNull();
  });
});

describe("P16 envelopes and the rooms op", () => {
  function capture(): { adapter: RoomAdapter; seen: Envelope[] } {
    const seen: Envelope[] = [];
    return {
      seen,
      adapter: {
        kind: "builtin",
        async send(env) {
          seen.push(env);
          return { kind: "final", text: "On it." };
        },
      },
    };
  }

  test("envelopes include the brief, with the person's edits", async () => {
    const w = world();
    await saveUserBrief(U, ROOM, { decisions: ["Ship on Friday"] }, w.db);
    const cap = capture();
    const out = await postMessage(U, { room: ROOM, sender: { kind: "human", handle: "human" }, body: "@coach and @conductor, ready?" }, { db: w.db, adapters: { builtin: cap.adapter } });
    expect(out.ok).toBe(true);
    expect(cap.seen).toHaveLength(2);
    for (const env of cap.seen) {
      expect(env.brief?.purpose).toBe("Ship the beta");
      expect(normalizeBrief(env.brief)?.decisions).toEqual([{ text: "Ship on Friday", by: "user" }]);
    }
  });

  test("post patches the brief after the round and returns it", async () => {
    const w = world();
    const cap = capture();
    const deps: EngineDeps = { db: w.db, adapters: { builtin: cap.adapter }, briefChat: async (i) => fakeChat(i) };
    const out = await roomsOp(U, { op: "post", room: ROOM, body: "Let's ship the beta on Friday." }, deps);
    expect(out.ok).toBe(true);
    const brief = out.brief as Brief;
    expect(brief.decisions).toEqual([]);
    expect(await w.decide("approved")).toMatchObject({ ok: true });
    expect(w.brief().decisions).toEqual([{ text: "Ship the beta on Friday", by: "auto" }]);
    // The model saw the person's message and the Conductor's reply.
    expect(brief.open_questions).toEqual([]);
    expect(w.brief().version).toBe(2);
  });

  test("post with no brief model still works and leaves the brief alone", async () => {
    const w = world();
    const out = await roomsOp(U, { op: "post", room: ROOM, body: "Hi" }, { db: w.db, adapters: { builtin: capture().adapter } });
    expect(out.ok).toBe(true);
    expect(w.puts).toHaveLength(0);
  });

  test("brief_save marks the person's lines and refuses bad input", async () => {
    const w = world();
    const out = await roomsOp(U, { op: "brief_save", room: ROOM, purpose: "New aim", decisions: ["A"] }, { db: w.db, adapters: {} });
    expect(out.ok).toBe(true);
    expect(w.brief().decisions).toEqual([{ text: "A", by: "user" }]);
    await expect(roomsOp(U, { op: "brief_save", room: "nope", decisions: [] }, { db: w.db, adapters: {} })).rejects.toThrow("bad_room");
    await expect(roomsOp(U, { op: "brief_save", room: ROOM, decisions: "A" }, { db: w.db, adapters: {} })).rejects.toThrow("bad_brief");
    await expect(roomsOp(U, { op: "brief_save", room: ROOM, roles: [{ handle: "Bad Name", duty: "x" }] }, { db: w.db, adapters: {} })).rejects.toThrow("bad_brief");
    await expect(roomsOp(U, { op: "brief_save", room: ROOM, user_id: U }, { db: w.db, adapters: {} })).rejects.toThrow("owner_in_input");
  });

  test("editFromInput accepts only the four fields in the right shape", () => {
    expect(editFromInput({ purpose: null })).toEqual({ purpose: null });
    expect(editFromInput({ open_questions: ["Q"] })).toEqual({ open_questions: ["Q"] });
    expect(editFromInput({ purpose: 5 })).toBeNull();
    expect(editFromInput({ roles: [{ handle: "coach" }] })).toBeNull();
  });
});

describe("P16 brief panel", () => {
  const filled = normalizeBrief({
    room_id: ROOM,
    purpose: "Ship the beta",
    roles: [{ handle: "coach", duty: "Keeps me calm", by: "user" }],
    decisions: [{ text: "Ship the beta on Friday", by: "auto" }],
    open_questions: [{ text: "Who tests it on a phone?", by: "auto" }],
    version: 2,
  }) as Brief;

  test("the panel shows purpose, who does what, decisions and open questions", () => {
    const out = html(createElement(RoomBriefView, { brief: filled, onEdit: () => {} }));
    expect(out).toContain('data-component="RoomBrief"');
    for (const key of ["brief.title", "brief.purpose", "brief.roles", "brief.decisions", "brief.questions", "brief.edit"] as const)
      expect(out).toContain(MESSAGES.en[key]);
    expect(out).toContain("Ship the beta on Friday");
    expect(out).toContain("@coach");
    expect(out).toContain("Keeps me calm");
    // Lines Tempo added say so; the person's own do not.
    expect(out.split(MESSAGES.en["brief.fromTempo"]).length - 1).toBe(2);
  });

  test("an empty brief says so in plain words", () => {
    const out = html(createElement(RoomBriefView, { brief: null }));
    expect(out.split(MESSAGES.en["brief.empty"]).length - 1).toBe(4);
  });

  test("edit mode shows a labelled form with the brief as text", () => {
    const out = html(createElement(RoomBriefView, { brief: filled, draft: briefToDraft(filled), error: "Oops" }));
    expect(out.split("<textarea").length - 1).toBe(4);
    expect(out.split("<label").length - 1).toBe(4);
    expect(out).toContain("@coach: Keeps me calm");
    expect(out).toContain(MESSAGES.en["brief.rolesHint"]);
    expect(out).toContain('role="alert"');
    expect(out).toContain(MESSAGES.en["brief.save"]);
  });

  test("the room shows the brief at the top", () => {
    const out = html(
      createElement(RoomViewBody, {
        room: { id: ROOM, title: "Beta", purpose: "Ship the beta" },
        agents: [],
        messages: [],
        brief: filled,
        onSaveBrief: async () => true,
        onStop: () => {},
        onSend: () => true,
      })
    );
    expect(out.indexOf('data-component="RoomBrief"')).toBeGreaterThan(-1);
    expect(out.indexOf('data-component="RoomBrief"')).toBeLessThan(out.indexOf(MESSAGES.en["rooms.messages"]));
  });

  test("the form text turns back into an edit; a bad role line is named", () => {
    const d = briefToDraft(filled);
    expect(draftToEdit(d)).toEqual({
      edit: { purpose: "Ship the beta", roles: [{ handle: "coach", duty: "Keeps me calm" }], decisions: ["Ship the beta on Friday"], open_questions: ["Who tests it on a phone?"] },
    });
    expect(draftToEdit({ ...d, roles: "@coach: ok\nno colon here" })).toEqual({ badRoleLine: 2 });
  });

  test("every new string has English and Hebrew", () => {
    for (const key of Object.keys(MESSAGES.en).filter((k) => k.startsWith("brief."))) {
      expect((MESSAGES.en as Record<string, string>)[key]).toBeTruthy();
      expect((MESSAGES.he as Record<string, string>)[key]).toBeTruthy();
    }
    expect(JSON.parse(FAKE_REPLIES["tool:room-brief"]).decisions_add).toHaveLength(1);
  });
});
