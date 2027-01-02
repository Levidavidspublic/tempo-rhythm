// Contract P14: Rooms screens. Render tests on the real components (static markup) plus the pure
// helpers behind the @ list, the status words and the "New room" picks. No model, no network.
import { describe, expect, test } from "bun:test";
import { AgentStatusBadge, AgentStrip } from "../../apps/web/components/rooms/AgentStrip";
import {
  activeMention,
  checkPicks,
  composerKey,
  handleFromPath,
  insertMention,
  matchAgents,
  STATUS_WORD,
} from "../../apps/web/components/rooms/mention";
import {
  EMPTY_FORM,
  NewRoomFormView,
  picksFrom,
  RoomListView,
} from "../../apps/web/components/rooms/RoomList";
import { RoomComposer } from "../../apps/web/components/rooms/RoomComposer";
import { roomReceipts, RoomViewBody, stopRequest } from "../../apps/web/components/rooms/RoomView";
import { LocaleProvider } from "../../apps/web/components/providers/LocaleProvider";
import { MESSAGES } from "../../apps/web/lib/i18n";
import { liveDeps, roomOptions, roomsOp } from "../../apps/web/lib/server/ops/rooms";
import type { AgentStatus, RoomAgent, RoomMessage } from "../../apps/web/lib/server/ops/rooms-db";
import { createElement, type ReactElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";

const U = "00000000-0000-4000-8000-0000000000aa";
const ROOM = "00000000-0000-4000-8000-000000000001";

const html = (el: ReactElement) => renderToStaticMarkup(createElement(LocaleProvider, null, el));
const count = (s: string, part: string) => s.split(part).length - 1;

function agent(handle: string, status: AgentStatus = "idle", name = handle): RoomAgent {
  return {
    id: `00000000-0000-4000-8000-${String(handle.length).padStart(12, "0")}`,
    room_id: ROOM,
    handle,
    display_name: name,
    kind: "builtin",
    connection_ref: null,
    model_label: null,
    status,
    timeout_s: 120,
  };
}
const AGENTS = [agent("conductor", "idle", "Conductor"), agent("coach", "idle", "Coach"), agent("writer", "idle", "Writer")];

describe("P14 @ list", () => {
  test("typing @ opens the agent list in the message box", () => {
    const out = html(createElement(RoomComposer, { agents: AGENTS, initialValue: "Hi @", onSend: () => true }));
    expect(out).toContain('role="listbox"');
    expect(count(out, 'role="option"')).toBe(3);
    expect(out).toContain("aria-activedescendant=");
    expect(out).toContain('aria-selected="true"');
  });

  test("the list narrows to what was typed", () => {
    const out = html(createElement(RoomComposer, { agents: AGENTS, initialValue: "Hi @co", onSend: () => true }));
    expect(count(out, 'role="option"')).toBe(2);
    expect(out).toContain('data-handle="conductor"');
    expect(out).toContain('data-handle="coach"');
    expect(out).not.toContain('data-handle="writer"');
  });

  test("no @ at the caret: no list", () => {
    const plain = html(createElement(RoomComposer, { agents: AGENTS, initialValue: "Hi there", onSend: () => true }));
    expect(plain).not.toContain('role="listbox"');
    const email = html(createElement(RoomComposer, { agents: AGENTS, initialValue: "mail me at a@co", onSend: () => true }));
    expect(email).not.toContain('role="listbox"');
  });

  test("an unknown name says so instead of an empty list", () => {
    const out = html(createElement(RoomComposer, { agents: AGENTS, initialValue: "@zz", onSend: () => true }));
    expect(out).toContain(MESSAGES.en["rooms.mentionNone"]);
    expect(count(out, 'role="option"')).toBe(0);
  });

  test("picking inserts the handle and a space, and keeps the rest of the text", () => {
    const m = activeMention("Hi @co", 6);
    expect(m).toEqual({ start: 3, query: "co" });
    expect(insertMention("Hi @co", m!, 6, "coach")).toEqual({ text: "Hi @coach ", caret: 10 });
    const mid = activeMention("Hi @co and you", 6)!;
    expect(insertMention("Hi @co and you", mid, 6, "coach")).toEqual({ text: "Hi @coach and you", caret: 10 });
    expect(activeMention("@", 1)).toEqual({ start: 0, query: "" });
  });

  test("confirming IME text neither sends nor completes a mention", () => {
    for (const open of [false, true]) {
      expect(composerKey("Enter", { open, count: 1, active: 0, keyCode: 229 })).toEqual({ action: "none" });
    }
  });

  test("Shift+Enter is a new line, with the list open or closed", () => {
    for (const open of [true, false])
      expect(composerKey("Enter", { open, count: 2, active: 0, shift: true })).toEqual({ action: "none" });
    expect(composerKey("Enter", { open: true, count: 2, active: 1 })).toEqual({ action: "pick", index: 1 });
  });

  test("completion stays open through the last valid handle character", () => {
    const query = "a".repeat(31);
    expect(activeMention("@" + query, 32)).toEqual({ start: 0, query });
    expect(activeMention("@" + query + "a", 33)).toBeNull();
  });

  test("keys: arrows move, Enter and Tab pick, Escape closes, Enter sends when closed", () => {
    const open = { open: true, count: 3, active: 0 };
    expect(composerKey("ArrowDown", open)).toEqual({ action: "move", active: 1 });
    expect(composerKey("ArrowUp", open)).toEqual({ action: "move", active: 2 });
    expect(composerKey("Enter", { ...open, active: 2 })).toEqual({ action: "pick", index: 2 });
    expect(composerKey("Tab", open)).toEqual({ action: "pick", index: 0 });
    expect(composerKey("Escape", open)).toEqual({ action: "close" });
    expect(composerKey("Tab", { open: false, count: 0, active: 0 })).toEqual({ action: "none" });
    expect(composerKey("Enter", { open: false, count: 0, active: 0 })).toEqual({ action: "send" });
    expect(composerKey("Enter", { open: false, count: 0, active: 0, shift: true })).toEqual({ action: "none" });
  });

  test("handles first, then names; at most 8", () => {
    expect(matchAgents(AGENTS, "wri").map((a) => a.handle)).toEqual(["writer"]);
    expect(matchAgents([agent("bot-a", "idle", "Helper"), agent("helper")], "help").map((a) => a.handle)).toEqual(["helper", "bot-a"]);
    const many = Array.from({ length: 12 }, (_, i) => agent(`a${i}x`));
    expect(matchAgents(many, "")).toHaveLength(8);
  });
});

describe("P14 status and Stop", () => {
  test("every status shows a word, not only a colour", () => {
    for (const status of Object.keys(STATUS_WORD) as AgentStatus[]) {
      const out = html(createElement(AgentStatusBadge, { status }));
      expect(out).toContain(`data-status="${status}"`);
      expect(out).toContain(MESSAGES.en[STATUS_WORD[status]]);
      expect(out).toContain('aria-hidden="true"');
    }
  });

  test("Stop shows only for the agent that is working", () => {
    const agents = [agent("conductor", "idle"), agent("writer", "working"), agent("coach", "waiting")];
    const out = html(createElement(AgentStrip, { agents, onStop: () => undefined }));
    expect(count(out, 'data-action="stop"')).toBe(1);
    expect(out).toContain('aria-label="Stop @writer"');
    expect(out).toContain("Ready");
    expect(out).toContain("Working");
    expect(out).toContain("Waiting for you");
  });

  test("no agent working: no Stop button; a Stop on its way is disabled", () => {
    const idle = html(createElement(AgentStrip, { agents: AGENTS, onStop: () => undefined }));
    expect(idle).not.toContain('data-action="stop"');
    const going = html(createElement(AgentStrip, { agents: [agent("writer", "working")], stopping: ["writer"], onStop: () => undefined }));
    expect(going).toMatch(/data-action="stop"[^>]*disabled=""/);
  });
});

describe("P14 room view", () => {
  const msg = (over: Partial<RoomMessage>): RoomMessage => ({
    id: `m-${Math.random()}`,
    room_id: ROOM,
    sender_kind: "human",
    sender_handle: null,
    verb: "chat",
    body: "",
    mentions: [],
    hop: 0,
    task_id: null,
    artifact: null,
    created_at: "2026-12-21T06:00:00Z",
    ...over,
  });

  test("only the matching system receipt or error ends the wait for each change", () => {
    const note = (changeId: string, body: string) => msg({ sender_kind: "system", artifact: { changeId }, body });
    const first = note("a", "Approved · @coach · paper append\nשלום");
    const second = note("b", "Approved · @writer · paper append");
    const now = 125;
    const seen = new Map([[first.id, now], [second.id, now + 30000]]);
    const confirmed = "The app confirmed the change.";
    const messages = [first, second, note("c", "Declined · @coach · paper append"), note("b", confirmed),
      { ...note("a", confirmed), sender_kind: "human" as const }];
    expect(roomReceipts(messages, now, seen).waiting).toBe(true);
    expect(roomReceipts([...messages, note("a", confirmed)], now, seen).waiting).toBe(false);
    const failed = [...messages, note("a", "No confirmation. Check the app before trying again.")];
    expect(roomReceipts(failed, now, seen).waiting).toBe(false);
    expect(roomReceipts(failed, now + 61000, seen).messages).toEqual(failed);
    expect(roomReceipts(messages, now + 59999, seen).waiting).toBe(true);
    const late = roomReceipts(messages, now + 60000, seen);
    expect(late.waiting).toBe(false);
    expect(late.messages[0].body).toBe(first.body + "\nNo confirmation yet. Check the app before trying again.");
    expect(late.messages.slice(1)).toEqual(messages.slice(1));
    expect(roomReceipts([first, second], now + 89999, seen).waiting).toBe(true);
    expect(roomReceipts([first, second], now + 90000, seen).waiting).toBe(false);
  });

  test("late room answers use the question they answer, even with two turns open", () => {
    for (const [replyTo, countNeeded] of [["symptom", 1], ["calendar", 0]] as const) {
      const out = html(createElement(RoomViewBody, {
        room: { id: ROOM, title: "Day", purpose: null },
        agents: AGENTS,
        messages: [
          msg({ id: "symptom", body: "I feel dizzy" }),
          msg({ id: "calendar", body: "Show my calendar." }),
          msg({ sender_kind: "agent", sender_handle: "coach", body: "Here you go.", artifact: { replyTo } }),
        ],
        onStop: () => undefined,
        onSend: () => true,
      }));
      expect(count(out, "ask your doctor or pharmacist.")).toBe(countNeeded);
    }
  });

  test("reverse replies and standalone answers keep medicine lines off the calendar reply", () => {
    const reply = (id: string, replyTo: string | null) => msg({
      id, sender_kind: "agent", sender_handle: "coach", body: id, artifact: { replyTo },
    });
    const out = html(createElement(RoomViewBody, {
      room: { id: ROOM, title: "Day", purpose: null },
      agents: AGENTS,
      messages: [
        msg({ id: "symptom", body: "I feel dizzy" }),
        msg({ id: "calendar", body: "Show my calendar." }),
        reply("Unknown answer", null),
        reply("Meeting at three", "calendar"),
        reply("Still unknown", null),
        reply("Symptom answer", "symptom"),
      ],
      onStop: () => undefined,
      onSend: () => true,
    }));
    const rows = out.split('<li data-sender="agent"').slice(1).map(row => row.split("</li>")[0]);
    expect(rows.map(row => row.includes("not linked to one question"))).toEqual([true, false, true, false]);
    expect(rows.map(row => row.includes("ask your doctor or pharmacist."))).toEqual([false, false, false, true]);
  });

  for (const [label, parent, expected] of [
    ["legacy", null, 1], ["ambiguous callback", undefined, 1],
    ["late legacy reply", "late", 1], ["symptom handoff", "symptom", 2], ["calendar handoff", "calendar", 0],
  ] as const) {
    test(`medicine lines for a room reply with ${label}`, () => {
      const reply = (id: string, replyTo?: string) => msg({
        id, sender_kind: "agent", sender_handle: id, body: "Here you go.", artifact: replyTo ? { replyTo } : null,
      });
      const out = html(createElement(RoomViewBody, {
        room: { id: ROOM, title: "Day", purpose: null },
        agents: AGENTS,
        messages: [
          msg({ id: "symptom", body: "I feel dizzy" }),
          ...(parent === null ? [] : [msg({ id: "calendar", body: "Show my calendar." })]),
          ...(parent === "late" ? [{ ...reply("coach", "calendar"), id: "early" }] : parent ? [reply("writer", parent)] : []),
          reply("coach", parent && parent !== "late" ? "writer" : undefined),
        ],
        onStop: () => undefined,
        onSend: () => true,
      }));
      expect(count(out, "ask your doctor or pharmacist.")).toBe(expected);
    });
  }

  test("shows messages with who said them, the agents and the message box", () => {
    const out = html(
      createElement(RoomViewBody, {
        room: { id: ROOM, title: "Launch week", purpose: "Ship the beta" },
        agents: [agent("coach", "working", "Coach")],
        messages: [
          msg({ body: "@coach help me plan" }),
          msg({ sender_kind: "agent", sender_handle: "coach", body: "Start with one small step." }),
          msg({ sender_kind: "system", body: "No reply from @coach in 2 minutes. Retry?" }),
        ],
        onStop: () => undefined,
        onSend: () => true,
      })
    );
    expect(out).toContain("Launch week");
    expect(out).toContain("Ship the beta");
    expect(out).toContain('role="log"');
    expect(out).toContain(">You<");
    expect(out).toContain("Start with one small step.");
    expect(out).toContain(" · @coach");
    expect(out).toContain(">Tempo<");
    expect(out).toContain('data-component="RoomComposer"');
    expect(count(out, 'data-action="stop"')).toBe(1);
  });

  test("only system decisions unpack the app input, including a late receipt", () => {
    const body = 'Approved · @coach · paper append\n{"line":"Two  rows"}';
    const out = html(createElement(RoomViewBody, {
      room: { id: ROOM, title: "Garden", purpose: null },
      agents: AGENTS,
      messages: [
        msg({ sender_kind: "agent", sender_handle: "coach", body: "Dear {name}" }),
        msg({ sender_kind: "agent", sender_handle: "coach", body: 'From paper, as it came.\nPaper received {"query":"peas"}' }),
        msg({ sender_kind: "system", artifact: { changeId: "a" }, body: body + "\nNo confirmation yet." }),
        msg({ sender_kind: "system", artifact: { changeId: "b" }, body: body.replace("Approved", "Declined") }),
      ],
      onStop: () => undefined,
      onSend: () => true,
    }));
    expect(out).toContain("Dear {name}");
    expect(out).toContain("@coach · agent");
    expect(out).toContain("No confirmation yet.");
    expect(count(out, "Two  rows")).toBe(2);
    expect(out).toContain("peas");
    expect(out).not.toContain("{&quot;");
    expect(out).not.toContain("<code");
    expect(out).toContain('data-slot="button"');
  });

  test("an archived room has no message box", () => {
    const out = html(
      createElement(RoomViewBody, {
        room: { id: ROOM, title: "Old", purpose: null, archived_at: "2026-12-20T00:00:00Z" },
        agents: [],
        messages: [],
        onStop: () => undefined,
        onSend: () => true,
      })
    );
    expect(out).not.toContain('data-component="RoomComposer"');
    expect(out).toContain(MESSAGES.en["rooms.noAgents"]);
  });
});

describe("P14 room list and new room", () => {
  test("rooms link to their page with agent and needs-you counts", () => {
    const out = html(
      createElement(RoomListView, {
        rooms: [
          { id: ROOM, title: "Launch week", purpose: "Ship it", agents: 2, pending: 1 },
          { id: "r2", title: "Solo", purpose: null, agents: 1, pending: 0 },
        ],
        state: "ready",
        onNew: () => undefined,
        onRetry: () => undefined,
      })
    );
    expect(out).toContain(`href="/rooms/${ROOM}"`);
    expect(out).toContain("2 agents");
    expect(out).toContain("1 agent<");
    expect(out).toContain("1 need you");
    const empty = html(createElement(RoomListView, { rooms: [], state: "ready", onNew: () => undefined, onRetry: () => undefined }));
    expect(empty).toContain(MESSAGES.en["rooms.empty"]);
  });

  test("the form offers Coach, Conductor, Executor tools and a webhook; the test agent only in e2e mode", () => {
    const base = {
      form: EMPTY_FORM,
      tools: [{ path: "tools.github.issues.create", read: false }, { path: "tools.calendar.list", read: true }],
      onChange: () => undefined,
      onCreate: () => undefined,
      onCancel: () => undefined,
    };
    const out = html(createElement(NewRoomFormView, { ...base, showFake: false }));
    expect(out).toContain("(@conductor)");
    expect(out).toContain("(@coach)");
    expect(out).toContain("github.issues.create");
    expect(out).toContain(MESSAGES.en["rooms.agent.writeTool"]);
    expect(out).toContain(MESSAGES.en["rooms.agent.readTool"]);
    expect(out).toContain(MESSAGES.en["rooms.form.webhook"]);
    expect(out).not.toContain("(@helper)");
    expect(html(createElement(NewRoomFormView, { ...base, showFake: true }))).toContain("(@helper)");
    const none = html(createElement(NewRoomFormView, { ...base, tools: [], showFake: false }));
    expect(none).toContain(MESSAGES.en["rooms.form.noTools"]);
  });

  test("picks become agents with valid, unique handles", () => {
    const names = { coach: "Coach", conductor: "Conductor", fake: "Test" };
    const picks = picksFrom(
      { ...EMPTY_FORM, title: "R", tools: ["tools.github.issues.create", "tools.github-issues.create"], webhook: true, webhookHandle: "code-bot", webhookName: "Code bot", webhookUrl: "https://example.com/hook", fake: true },
      names
    );
    expect(picks.map((p) => [p.handle, p.kind, p.connection_ref])).toEqual([
      ["conductor", "builtin", null],
      ["coach", "builtin", null],
      ["github-issues-create", "executor", "tools.github.issues.create"],
      ["github-issues-create-2", "executor", "tools.github-issues.create"],
      ["code-bot", "webhook", "https://example.com/hook"],
      ["helper", "builtin", "fake"],
    ]);
    expect(checkPicks("R", picks)).toBeNull();
    expect(checkPicks("  ", picks)).toBe("rooms.form.needName");
    expect(checkPicks("R", [...picks, picks[0]])).toBe("rooms.form.takenHandle");
    expect(checkPicks("R", [{ handle: "Bad Name", display_name: "x", kind: "webhook", connection_ref: null }])).toBe("rooms.form.badHandle");
    expect(checkPicks("R", [{ handle: "me", display_name: "x", kind: "webhook", connection_ref: null }])).toBe("rooms.form.badHandle");
    expect(handleFromPath("tools.9lives.x")).toBe("x-9lives-x");
    expect(handleFromPath(`tools.${"a".repeat(60)}.b`)).toHaveLength(31);
  });

  test("every new rooms word has an English and a Hebrew key", () => {
    const keys = Object.keys(MESSAGES.en).filter((k) => k.startsWith("rooms.") || k === "nav.rooms");
    expect(keys.length).toBeGreaterThan(40);
    for (const k of keys) {
      expect(MESSAGES.en[k as keyof typeof MESSAGES.en].trim().length).toBeGreaterThan(0);
      expect(Object.hasOwn(MESSAGES.he, k)).toBe(true);
    }
  });
});

describe("P14 server pieces for the screens", () => {
  test("options list only reviewed Executor tools; the test agent never in production", () => {
    const TOOLS = JSON.stringify([
      { path: "tools.github.issues.create", field: "title" },
      { path: "tools.calendar.list", field: "day", readOnly: true, reachesOutside: false },
      { path: "tools.atlas.lookup", field: "place", readOnly: true, reachesOutside: true },
      { path: "not-a-path", field: "x" },
    ]);
    expect(roomOptions({ TEMPO_AGENT_TOOLS: TOOLS, NODE_ENV: "test" })).toEqual({
      tools: [
        { path: "tools.github.issues.create", read: false },
        { path: "tools.calendar.list", read: true },
        { path: "tools.atlas.lookup", read: false },
      ],
      fake: false,
    });
    expect(roomOptions({ TEMPO_AGENT_TOOLS: "{oops", TEMPO_E2E_AUTH_BYPASS: "1", NODE_ENV: "development" })).toEqual({ tools: [], fake: true });
    expect(roomOptions({ TEMPO_E2E_AUTH_BYPASS: "1", NODE_ENV: "production" }).fake).toBe(false);
  });

  test("the test agent gets the fake adapter only on an e2e server", () => {
    const db = async () => ({});
    const fakeAgent = { ...agent("helper"), connection_ref: "fake" };
    const e2e = liveDeps(U, db, { TEMPO_E2E_AUTH_BYPASS: "1", NODE_ENV: "development" });
    expect(e2e.adapterFor?.(fakeAgent)?.kind).toBe("fake");
    expect(e2e.adapterFor?.(agent("coach"))?.kind).toBe("builtin");
    const prod = liveDeps(U, db, { TEMPO_E2E_AUTH_BYPASS: "1", NODE_ENV: "production" });
    expect(prod.adapterFor).toBeUndefined();
    expect(prod.adapters.fake).toBeUndefined();
  });

  test("Stop names the turns on the screen, and the server takes only real names", async () => {
    const turn = crypto.randomUUID();
    expect(stopRequest(ROOM, "coach", [turn])).toEqual({ op: "stop", room: ROOM, handle: "coach", turns: [turn] });
    // An agent whose turns have no names is stopped by its handle, as before.
    expect(stopRequest(ROOM, "coach", [])).toEqual({ op: "stop", room: ROOM, handle: "coach" });
    const sent: unknown[] = [];
    const db = async (_: string, args: Record<string, unknown>) => {
      sent.push(args.a);
      return { turns: [turn] };
    };
    expect(await roomsOp(U, stopRequest(ROOM, "coach", [turn]), { db, adapters: {} })).toEqual({ stopped: 1 });
    expect(sent).toEqual([{ room: ROOM, handle: "coach", turns: [turn] }]);
    for (const turns of [[], ["x"], "x", null, [turn, 1]])
      await expect(roomsOp(U, { op: "stop", room: ROOM, handle: "coach", turns }, { db, adapters: {} })).rejects.toThrow("bad_turns");
    expect(sent).toHaveLength(1);
  });

  test("Stop with a bad handle is refused before anything runs", async () => {
    const db = async () => {
      throw new Error("no call expected");
    };
    await expect(roomsOp(U, { op: "stop", room: ROOM, handle: "Not OK" }, { db, adapters: {} })).rejects.toThrow("bad_handle");
    const reads: unknown[] = [];
    const missing = async (name: string, args: unknown) => {
      reads.push({ name, args });
      return { turns: [] };
    };
    expect(await roomsOp(U, { op: "stop", room: ROOM, handle: "coach" }, { db: missing, adapters: {} })).toEqual({ stopped: 0 });
    expect(reads).toEqual([{ name: "room", args: { u: U, op: "stop", a: { room: ROOM, handle: "coach" } } }]);
  });
});
