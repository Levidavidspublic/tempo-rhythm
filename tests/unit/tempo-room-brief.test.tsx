// Contract P16: room brief (TRD §6.3). The fake `room` below keeps one brief with the same version
// check as `brief_put` in insforge/migrations/20261221080000_tempo-rooms.sql. AI: the fake provider only.
import { describe, expect, test } from "bun:test";
import { RoomBriefView } from "../../apps/web/components/rooms/RoomBrief";
import { RoomViewBody } from "../../apps/web/components/rooms/RoomView";
import { LocaleProvider } from "../../apps/web/components/providers/LocaleProvider";
import { fakeChat } from "../../apps/web/lib/ai/fake-provider";
import { FAKE_REPLIES } from "../../apps/web/lib/ai/fake-replies";
import type { ChatInput } from "../../apps/web/lib/ai/provider";
import { MESSAGES } from "../../apps/web/lib/i18n";
import {
  applyAutoPatch,
  applyUserEdit,
  type Brief,
  briefToDraft,
  draftToEdit,
  editFromInput,
  normalizeBrief,
  parseBriefPatch,
} from "../../apps/web/lib/rooms/brief";
import type { Input } from "../../apps/web/lib/server/ops/connect";
import { autoPatchBrief, briefPrompt, saveUserBrief } from "../../apps/web/lib/server/ops/room-brief";
import { type Envelope, type EngineDeps, postMessage, type RoomAdapter, roomsOp } from "../../apps/web/lib/server/ops/rooms";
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
  const room = { id: ROOM, title: "Beta", answer_rule: "conductor", max_hops: 6, archived_at: null };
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
      case "approval_add": {
        const approval = { id: id(), room_id: a.room, reason: a.reason, payload: a.payload, status: "pending" };
        cards.push(approval);
        return { approval };
      }
      case "approvals":
        return { approvals: cards.filter((card) => card.status === "pending") };
      case "decide": {
        const approval = cards.find((card) => card.id === a.id && card.status === "pending");
        if (!approval) return { ok: false };
        approval.status = a.decision;
        return { ok: true, approval };
      }
      case "get":
        return { room, agents, rules: [], brief: structuredClone(brief), messages: [...messages] };
      case "brief_get":
        return { brief: structuredClone(brief) };
      case "brief_put": {
        puts.push(a);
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
    decide: (decision: "approved" | "declined", index = 0) =>
      roomsOp(U, { op: "decide", id: cards[index].id, decision }, { db, adapters: {} }),
    brief: () => normalizeBrief(brief) as Brief,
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
    expect(out.changed).toBe(true);
    expect(w.brief().decisions).toEqual([]);
    expect(w.brief().roles).toEqual([]);
    expect(w.brief().open_questions).toEqual([{ text: "Who tests it on a phone?", by: "auto" }]);
    expect(w.cards).toHaveLength(1);
    expect(w.cards[0].payload).toMatchObject({
      text: "Update the room brief?\nDecision: Ship the beta on Friday\nDuty: @conductor — Keeps the group on track",
    });
    expect(await w.decide("approved")).toMatchObject({ ok: true });
    expect(await w.decide("approved")).toMatchObject({ ok: false });
    const b = w.brief();
    expect(b.decisions).toHaveLength(1);
    expect(b.decisions[0]).toEqual({ text: "Ship the beta on Friday", by: "auto" });
    expect(b.roles).toEqual([{ handle: "conductor", duty: "Keeps the group on track", by: "auto" }]);
    expect(b.version).toBe(3);
    expect(w.puts).toHaveLength(2);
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
      text: "Update the room brief?\nDuty: @host — Welcome visitors → Open doors",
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
    expect(w.cards.length).toBeGreaterThan(1);
    const previews = w.cards.map((card) => String((card.payload as Row).text));
    for (const preview of previews) expect(preview.length).toBeLessThanOrEqual(2000);
    for (const item of items) expect(previews.join("\n")).toContain(item);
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
    expect(out).toEqual({ changed: false, brief: w.brief() });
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
    w.clashOnce();
    const out = await autoPatchBrief(U, ROOM, ROUND, { db: w.db, chat: async (i) => fakeChat(i) });
    expect(out.changed).toBe(true);
    expect(w.puts).toHaveLength(2);
    expect(await w.decide("approved")).toMatchObject({ ok: true });
    expect(w.brief().decisions.map((d) => d.text)).toEqual(["Other writer", "Ship the beta on Friday"]);
    expect(w.puts).toHaveLength(3);
  });

  test("the same patch twice adds nothing the second time", async () => {
    const w = world();
    await autoPatchBrief(U, ROOM, ROUND, { db: w.db, chat: async (i) => fakeChat(i) });
    expect(await w.decide("approved")).toMatchObject({ ok: true });
    const again = await autoPatchBrief(U, ROOM, ROUND, { db: w.db, chat: async (i) => fakeChat(i) });
    expect(again.changed).toBe(false);
    expect(w.brief().decisions).toHaveLength(1);
    expect(w.cards).toHaveLength(1);
    expect(w.puts).toHaveLength(2);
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
    expect(w.brief().version).toBe(3);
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
