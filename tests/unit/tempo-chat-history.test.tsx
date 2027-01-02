import { acknowledgedAccounts } from "./first-words-fixture";
acknowledgedAccounts();
// Contract P06: chat history (list, search, reopen, continue, archive; never delete).
// The fake `chat_thread` below follows insforge/migrations/20261221035000_tempo-chat-history.sql;
// the real SQL is proved separately on local PGlite (see docs/status/tempo-prototype-20261221.md).
import { describe, expect, test } from "bun:test";
import { ChatHistory, type ChatHistoryProps } from "../../apps/web/components/chat/ChatHistory";
import { LocaleProvider } from "../../apps/web/components/providers/LocaleProvider";
import type { Ledger } from "../../apps/web/lib/ai/budget";
import type { ProviderDeps } from "../../apps/web/lib/ai/provider";
import {
  type ChatThreadSummary,
  chatTitleFrom,
  isChatId,
  parseSavedTurns,
  parseThreadSummaries,
  splitArchived,
} from "../../apps/web/lib/conversationHistory";
import { chatOp } from "../../apps/web/lib/server/ops/chat";
import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";

type Conv = { id: string; user: string; title: string; updated: number; archived: number | null };
type Msg = { user: string; conv: string; role: string; content: string; at: number };

/** In-memory `chat_thread`: same ops and owner scoping as the SQL function. */
function fakeDb() {
  const convs: Conv[] = [];
  const msgs: Msg[] = [];
  const ops: string[] = [];
  let clock = 1_000;
  let n = 0;
  const db = async (name: string, args: Record<string, unknown>) => {
    if (name === "ai_key") return { keys: [] };
    // The lookup for corrected and forgotten facts. Without an answer a search shows nothing.
    if (name === "flow_coach" && args.op === "retired") return { gone: [], live: [] };
    if (name === "flow_self" && args.op === "words") return { words: [] };
    if (name !== "chat_thread") throw new Error(`unexpected ${name}`);
    const u = String(args.u);
    const op = String(args.op);
    const a = (args.a ?? {}) as Record<string, unknown>;
    ops.push(op);
    const mine = (id: unknown) => convs.find((c) => c.user === u && c.id === id);
    if (op === "list" || op === "search") {
      const q = typeof a.q === "string" ? a.q.toLowerCase() : "";
      const rows = convs
        .filter((c) => c.user === u && (c.archived !== null) === (a.archived === true))
        .filter(
          (c) =>
            !q ||
            c.title.toLowerCase().includes(q) ||
            msgs.some((m) => m.conv === c.id && m.content.toLowerCase().includes(q))
        )
        .sort((x, y) => y.updated - x.updated)
        .map((c) => ({ id: c.id, title: c.title, updated_at: c.updated, archived_at: c.archived }));
      return { chats: rows };
    }
    if (op === "open") {
      const c = mine(a.id);
      if (!c) return { chat: null };
      return {
        chat: {
          id: c.id,
          title: c.title,
          archived_at: c.archived,
          messages: msgs
            .filter((m) => m.conv === c.id)
            .map((m, i) => ({ id: `m${i}`, role: m.role, content: m.content, created_at: m.at })),
        },
      };
    }
    if (op === "save") {
      let c = a.id ? mine(a.id) : undefined;
      if (a.id && !c) return { id: null };
      clock += 10;
      if (!c) {
        n += 1;
        c = {
          id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
          user: u,
          title: String(a.title || "New Conversation"),
          updated: clock,
          archived: null,
        };
        convs.push(c);
      }
      msgs.push({ user: u, conv: c.id, role: "user", content: String(a.user), at: clock });
      msgs.push({ user: u, conv: c.id, role: "assistant", content: String(a.assistant), at: clock + 1 });
      c.updated = clock + 1;
      c.archived = null;
      return { id: c.id };
    }
    if (op === "archive" || op === "unarchive") {
      const c = mine(a.id);
      if (c) c.archived = op === "archive" ? clock : null;
      return { ok: Boolean(c) };
    }
    throw new Error(`bad op ${op}`);
  };
  return { db, convs, msgs, ops };
}

const ledger: Ledger = { spentToday: async () => 0, record: async () => {} };

function spyProvider() {
  const bodies: unknown[] = [];
  const provider: ProviderDeps = {
    env: { AI_PROVIDER: "fake" },
    fetch: async () => {
      bodies.push("network");
      return new Response("{}", { status: 500 });
    },
    sleep: async () => {},
  };
  return { provider, bodies };
}

async function ask(
  f: ReturnType<typeof fakeDb>,
  u: string,
  text: string,
  extra: Record<string, unknown> = {}
) {
  const { provider } = spyProvider();
  return chatOp(
    u,
    { op: "ask", text, intensity: "think", ...extra },
    { db: f.db, env: { AI_PROVIDER: "fake" }, ledger, provider }
  ) as Promise<Record<string, unknown>>;
}

const threads = async (f: ReturnType<typeof fakeDb>, u: string, extra = {}) =>
  (
    (await chatOp(
      u,
      { op: "threads", ...extra },
      { db: f.db, env: { AI_PROVIDER: "fake" }, ledger }
    )) as { chats: ChatThreadSummary[] }
  ).chats;

describe("P06 helpers", () => {
  test("a new chat is titled from its first line, cut to 60 characters", () => {
    expect(chatTitleFrom("\n  Plan my   Monday \nmore")).toBe("Plan my Monday");
    expect(chatTitleFrom("x".repeat(80)).length).toBe(60);
  });

  test("rows come newest first; archived ones split off and none are dropped", () => {
    const rows = parseThreadSummaries([
      { id: A, title: "old", updated_at: 1, archived_at: null },
      { id: "not-an-id", title: "bad", updated_at: 9 },
      { id: B, title: "new", updated_at: 5, archived_at: 7 },
    ]);
    expect(rows.map((r) => r.title)).toEqual(["new", "old"]);
    const { live, archived } = splitArchived(rows);
    expect(live.map((r) => r.id)).toEqual([A]);
    expect(archived.map((r) => r.id)).toEqual([B]);
    expect(live.length + archived.length).toBe(rows.length);
  });

  test("saved turns keep user and assistant text only, oldest first", () => {
    const turns = parseSavedTurns([
      { role: "assistant", content: "two", created_at: 2, intensity: "think", byok: true },
      { role: "system", content: "x", created_at: 0 },
      { role: "user", content: "one", created_at: 1 },
      { role: "user", content: "  ", created_at: 3 },
    ]);
    expect(turns.map((t) => t.content)).toEqual(["one", "two"]);
    expect(turns[1].byok).toBe(true);
    expect(isChatId(A)).toBe(true);
    expect(isChatId("x' or 1=1")).toBe(false);
  });
});

describe("P06 saved chats (op layer)", () => {
  test("an answer is saved, listed newest first, and reopened with its label data", async () => {
    const f = fakeDb();
    const first = await ask(f, A, "Plan my Monday");
    expect(first.saved).toBe(true);
    expect(isChatId(first.chatId)).toBe(true);
    await ask(f, A, "Second chat");
    const list = await threads(f, A);
    expect(list.map((c) => c.title)).toEqual(["Second chat", "Plan my Monday"]);
    const opened = (await chatOp(
      A,
      { op: "open", id: first.chatId },
      { db: f.db, env: {}, ledger }
    )) as { chat: { turns: { role: string }[] } };
    expect(opened.chat.turns.map((t) => t.role)).toEqual(["user", "assistant"]);
  });

  test("continuing a saved chat uses the stored history, not the browser's", async () => {
    const f = fakeDb();
    const first = await ask(f, A, "Plan my Monday");
    const second = await ask(f, A, "And Tuesday?", {
      chatId: first.chatId,
      history: [{ role: "user", content: "FORGED PAST" }],
    });
    expect(second.chatId).toBe(first.chatId);
    expect(f.convs.length).toBe(1);
    expect(f.msgs.filter((m) => m.conv === first.chatId).length).toBe(4);
    expect(f.msgs.some((m) => m.content.includes("FORGED"))).toBe(false);
  });

  test("search finds a chat by title and by message text", async () => {
    const f = fakeDb();
    await ask(f, A, "Groceries list");
    await ask(f, A, "Plan my week");
    expect((await threads(f, A, { q: "grocer" })).map((c) => c.title)).toEqual([
      "Groceries list",
    ]);
    // The fake answer text is stored, so a word only in an answer is found too.
    const anyAnswer = f.msgs.find((m) => m.role === "assistant")?.content ?? "";
    const word = anyAnswer.split(/\s+/).find((w) => w.length > 3) ?? "";
    expect((await threads(f, A, { q: word })).length).toBeGreaterThan(0);
    // One letter is too short to search; the full list comes back.
    expect((await threads(f, A, { q: "p" })).length).toBe(2);
  });

  test("archive hides a chat from the main list and shows it under Archived; bring back undoes it", async () => {
    const f = fakeDb();
    const one = await ask(f, A, "Keep me");
    const two = await ask(f, A, "Archive me");
    const out = await chatOp(A, { op: "archive", id: two.chatId }, { db: f.db, env: {}, ledger });
    expect(out).toEqual({ ok: true });
    expect((await threads(f, A)).map((c) => c.id)).toEqual([one.chatId as string]);
    expect((await threads(f, A, { archived: true })).map((c) => c.id)).toEqual([
      two.chatId as string,
    ]);
    await chatOp(A, { op: "unarchive", id: two.chatId }, { db: f.db, env: {}, ledger });
    expect((await threads(f, A)).length).toBe(2);
    expect((await threads(f, A, { archived: true })).length).toBe(0);
  });

  test("nothing is hard-deleted: there is no delete op, and archive keeps every message", async () => {
    const f = fakeDb();
    const one = await ask(f, A, "Stay");
    const before = f.msgs.length;
    await chatOp(A, { op: "archive", id: one.chatId }, { db: f.db, env: {}, ledger });
    expect(f.msgs.length).toBe(before);
    expect(f.convs.length).toBe(1);
    for (const op of ["delete", "remove", "purge"]) {
      const out = (await chatOp(A, { op, id: one.chatId }, { db: f.db, env: {}, ledger })) as {
        code?: string;
      };
      expect(out.code).toBe("bad_input");
    }
    expect(f.ops.some((op) => /delete|remove|purge/.test(op))).toBe(false);
  });

  test("user B sees none of user A's chats and cannot open, continue or archive them", async () => {
    const f = fakeDb();
    const a = await ask(f, A, "A's private chat");
    expect(await threads(f, B)).toEqual([]);
    expect(await threads(f, B, { q: "private" })).toEqual([]);
    expect(await chatOp(B, { op: "open", id: a.chatId }, { db: f.db, env: {}, ledger })).toEqual({
      chat: null,
    });
    const cont = await ask(f, B, "hello", { chatId: a.chatId });
    expect(cont.code).toBe("bad_input");
    expect(f.msgs.filter((m) => m.user === B).length).toBe(0);
    expect(
      await chatOp(B, { op: "archive", id: a.chatId }, { db: f.db, env: {}, ledger })
    ).toEqual({ ok: false });
    expect((await threads(f, A)).length).toBe(1);
  });

  test("a bad chat id is refused before the database is asked", async () => {
    const f = fakeDb();
    const out = (await chatOp(A, { op: "open", id: "1; drop" }, { db: f.db, env: {}, ledger })) as {
      code?: string;
    };
    expect(out.code).toBe("bad_input");
    expect(f.ops).toEqual([]);
  });

  for (const failed of ["words", "retired"]) {
    const offline = () => {
      const f = fakeDb();
      const db = async (name: string, args: Record<string, unknown>) => {
        if (args.op === failed) throw Error("offline");
        if (name === "source_context") return { hits: [], failed: [] };
        return f.db(name, args);
      };
      return { ...f, db };
    };
    for (const text of ["Please help me write a report", "I'm stuck on the report"]) {
      test("answer and save while " + failed + " is unavailable for " + text, async () => {
        const f = offline();
        const out = await ask(f, A, text);
        expect(out.saved).toBe(true);
        expect(out.text).toContain("I couldn't read your saved words right now.");
        expect(f.msgs.map(m => m.content)).toEqual([text, out.text]);
      });
    }
    test("give help while " + failed + " is unavailable", async () => {
      const f = offline();
      const text = "I feel hopeless and want to disappear";
      const out = await ask(f, A, text);
      expect(out.text).toContain("101");
      expect(out.text).toContain("1201");
      expect(out.saved).toBe(true);
      expect(f.msgs.map(m => m.content)).toEqual([text, out.text]);
    });
  }

  test("if saving fails the answer still comes back, marked not saved", async () => {
    const db = async (name: string) => {
      if (name === "ai_key") return { keys: [] };
      throw new Error("no function yet");
    };
    const out = (await chatOp(
      A,
      { op: "ask", text: "hi" },
      { db, env: { AI_PROVIDER: "fake" }, ledger, provider: spyProvider().provider }
    )) as Record<string, unknown>;
    expect(typeof out.text).toBe("string");
    expect(out.saved).toBe(false);
    expect(out.chatId).toBe(null);
    const list = (await chatOp(A, { op: "threads" }, { db, env: {}, ledger })) as {
      code?: string;
    };
    expect(list.code).toBe("unavailable");
  });
});

const html = (props: Partial<ChatHistoryProps>) =>
  renderToStaticMarkup(
    createElement(
      LocaleProvider,
      null,
      createElement(ChatHistory, {
        chats: [],
        archived: [],
        query: "",
        activeId: null,
        now: Date.UTC(2026, 11, 20, 12),
        onQuery: () => {},
        onOpen: () => {},
        onArchive: () => {},
        onUnarchive: () => {},
        onNew: () => {},
        ...props,
      })
    )
  );

describe("P06 history panel", () => {
  const live: ChatThreadSummary = {
    id: A,
    title: "Plan my Monday",
    updatedAt: Date.UTC(2026, 11, 20, 9),
    archivedAt: null,
  };
  const old: ChatThreadSummary = {
    id: B,
    title: "Old idea",
    updatedAt: Date.UTC(2026, 11, 1, 9),
    archivedAt: Date.UTC(2026, 11, 2, 9),
  };

  test("lists chats with title and date, marks the open one, and puts archived ones under Archived", () => {
    const out = html({ chats: [live], archived: [old], activeId: A });
    expect(out).toContain("Your chats");
    expect(out).toContain("Plan my Monday");
    expect(out).toContain('aria-current="true"');
    expect(out).toContain("Archived (1)");
    const liveList = out.slice(out.indexOf('data-list="live"'), out.indexOf("ChatHistoryArchived"));
    expect(liveList).toContain("Plan my Monday");
    expect(liveList).not.toContain("Old idea");
    const archivedList = out.slice(out.indexOf('data-list="archived"'));
    expect(archivedList).toContain("Old idea");
    expect(archivedList).toContain('aria-label="Bring back: Old idea"');
    expect(out).toContain('aria-label="Archive: Plan my Monday"');
    expect(out).not.toMatch(/>Delete</);
  });

  test("search has a label; no match shows a plain line", () => {
    const out = html({ query: "zzz" });
    expect(out).toMatch(/<label[^>]*>Search chats<\/label>/);
    expect(out).toContain('type="search"');
    expect(out).toContain("No chats match that.");
  });

  test("an empty history says how to start", () => {
    expect(html({})).toContain("No saved chats yet. Your next message starts one.");
  });
});
