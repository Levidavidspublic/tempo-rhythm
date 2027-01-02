import { acknowledgedAccounts } from "./first-words-fixture";
acknowledgedAccounts();
// Contract P11: OpenUI saved with the chat, and Tempo's seed knowledge.
// The fake `chat_extras` below follows insforge/migrations/20261221070000_tempo-chat-extras.sql;
// the real SQL is proved separately on local PGlite (see docs/status/tempo-prototype-20261221.md).
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ChatArtifactView } from "../../apps/web/components/chat/ChatArtifact";
import { LazyArtifact } from "../../apps/web/components/chat/LazyArtifact";
import { artifactDrawable } from "../../apps/web/components/chat/openui/ChatOpenUiLibrary";
import { SourceChips } from "../../apps/web/components/chat/SourceChips";
import { toTurns, UniversalChatView } from "../../apps/web/components/chat/UniversalChat";
import { LocaleProvider } from "../../apps/web/components/providers/LocaleProvider";
import type { Ledger } from "../../apps/web/lib/ai/budget";
import { fakeChat } from "../../apps/web/lib/ai/fake-provider";
import { DEFAULT_MODEL_ID } from "../../apps/web/lib/ai/models";
import type { ProviderDeps } from "../../apps/web/lib/ai/provider";
import {
  KNOWLEDGE_DOCS,
  KNOWLEDGE_SEED,
  knowledgeSources,
  searchKnowledge,
} from "../../apps/web/lib/knowledge/seed";
import {
  ARTIFACT_PROMPT,
  fallbackText,
  parseArtifact,
  splitArtifact,
} from "../../apps/web/lib/openui/chat-artifact";
import { chatOp } from "../../apps/web/lib/server/ops/chat";
import { searchContext } from "../../apps/web/lib/sources/search";
import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";

const U = "00000000-0000-4000-8000-00000000000a";
const OTHER = "00000000-0000-4000-8000-00000000000b";
const CHAT = "00000000-0000-4000-8000-0000000000c1";

const CHECKLIST =
  'root = Checklist("Morning start", ["Drink water", "Open the calendar", "Pick one task"])';
const BROKEN = 'root = Checklist("Morning start", ["Drink water"';

const html = (el: ReturnType<typeof createElement>) =>
  renderToStaticMarkup(createElement(LocaleProvider, null, el));

function ledger() {
  const l: Ledger = { spentToday: async () => 0, record: async () => {} };
  return l;
}

function noNetwork(): ProviderDeps {
  return {
    env: { AI_PROVIDER: "fake" },
    fetch: async () => {
      throw new Error("no network in tests");
    },
    sleep: async () => {},
  };
}

type Row = {
  id: string;
  user: string;
  chat: string;
  role: "user" | "assistant";
  content: string;
  created_at: number;
  artifact: unknown;
  sources: unknown;
};

/** A fake database that keeps chats and their extras, per user, like the two SQL functions. */
function memoryDb(contextHits: Record<string, unknown>[] = []) {
  const rows: Row[] = [];
  const chats = new Map<string, string>();
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  let clock = 1;
  let n = 0;
  const db = async (name: string, args: Record<string, unknown>) => {
    calls.push({ name, args });
    const u = String(args.u);
    const a = (args.a ?? {}) as Record<string, unknown>;
    if (name === "ai_key") return { keys: [] };
    // The lookup for corrected and forgotten facts. Without an answer a search shows nothing.
    if (name === "flow_coach" && args.op === "retired") return { gone: [], live: [] };
    if (name === "flow_self" && args.op === "words") return { words: [] };
    if (name === "source_context") return { hits: contextHits, failed: [] };
    if (name === "chat_thread" && args.op === "save") {
      const id = (a.id as string | null) ?? CHAT;
      if (a.id && chats.get(id) !== u) return { id: null };
      chats.set(id, u);
      for (const [role, content] of [
        ["user", a.user],
        ["assistant", a.assistant],
      ] as const) {
        rows.push({
          id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`,
          user: u,
          chat: id,
          role,
          content: String(content),
          created_at: clock++,
          artifact: null,
          sources: null,
        });
      }
      return { id, message_id: rows.at(-1)?.id };
    }
    if (name === "chat_thread" && args.op === "open") {
      if (chats.get(String(a.id)) !== u) return { chat: null };
      return {
        chat: {
          id: a.id,
          title: "t",
          archived_at: null,
          messages: rows
            .filter((r) => r.chat === a.id && r.user === u)
            .map((r) => ({ id: r.id, role: r.role, content: r.content, created_at: r.created_at })),
        },
      };
    }
    if (name === "chat_extras" && args.op === "set") {
      if (chats.get(String(a.id)) !== u) return { ok: false };
      const last = rows.find(r => r.chat === a.id && r.user === u && r.role === "assistant" && r.id === a.message_id);
      if (!last) return { ok: false };
      last.artifact = a.artifact ?? null;
      last.sources = a.sources ?? null;
      return { ok: true, message_id: last.id };
    }
    if (name === "chat_extras" && args.op === "list") {
      if (chats.get(String(a.id)) !== u) return { extras: [] };
      return {
        extras: rows
          .filter((r) => r.chat === a.id && r.user === u && (r.artifact || r.sources))
          .map((r) => ({ id: r.id, artifact: r.artifact, sources: r.sources })),
      };
    }
    throw new Error(`unexpected ${name}`);
  };
  return { db, rows, calls };
}

function deps(db: ReturnType<typeof memoryDb>["db"]) {
  return { db, env: { AI_PROVIDER: "fake" }, ledger: ledger(), provider: noNetwork() };
}

function viewWith(turns: Parameters<typeof UniversalChatView>[0]["turns"]) {
  return html(
    createElement(UniversalChatView, {
      models: [{ id: DEFAULT_MODEL_ID, label: "", byok: false }],
      model: DEFAULT_MODEL_ID,
      intensity: "fast",
      turns,
      input: "",
      busy: false,
      error: null,
      onModel: () => {},
      onIntensity: () => {},
      onInput: () => {},
      onSend: () => {},
    })
  );
}

describe("artifact in the answer", () => {
  test("the openui block leaves the text and becomes the artifact, with its words as fallback", () => {
    const out = splitArtifact(`Here is a start.\n\n\`\`\`openui\n${CHECKLIST}\n\`\`\``);
    expect(out.text).toBe("Here is a start.");
    expect(out.artifact?.kind).toBe("openui");
    expect(out.artifact?.program).toBe(CHECKLIST);
    expect(out.artifact?.fallback).toBe("Morning start\nDrink water\nOpen the calendar\nPick one task");
  });

  test("an answer with no block has no artifact; an empty block is dropped", () => {
    expect(splitArtifact("Just text.")).toEqual({ text: "Just text.", artifact: null });
    expect(splitArtifact("Hi\n```openui\n```").artifact).toBeNull();
  });

  test("a stored artifact is checked before use", () => {
    expect(parseArtifact({ kind: "openui", program: CHECKLIST, fallback: "x" })?.fallback).toBe("x");
    expect(parseArtifact({ kind: "openui", program: CHECKLIST })?.fallback).toBe(fallbackText(CHECKLIST));
    expect(parseArtifact({ kind: "html", program: CHECKLIST })).toBeNull();
    expect(parseArtifact({ kind: "openui", program: "" })).toBeNull();
    expect(parseArtifact({ kind: "openui", program: "x".repeat(7000) })).toBeNull();
    expect(parseArtifact("root = Card()")).toBeNull();
    expect(parseArtifact(null)).toBeNull();
  });

  test("OpenUI's own parser reads the checklist, card and table, and refuses broken programs", () => {
    expect(artifactDrawable(CHECKLIST)).toBe(true);
    expect(artifactDrawable('root = Card("Tip", "Drink water first.")')).toBe(true);
    expect(
      artifactDrawable('root = Table("Week", ["Day", "Task"], [["Mon", "Gym"], ["Tue", "Read"]])')
    ).toBe(true);
    expect(artifactDrawable(BROKEN)).toBe(false);
    expect(artifactDrawable('root = Rocket("x")')).toBe(false);
    expect(artifactDrawable("this is not a program")).toBe(false);
    expect(artifactDrawable('root = Checklist("No items")')).toBe(false);
  });

  test("the prompt tells the model the three components and one block", () => {
    expect(ARTIFACT_PROMPT).toContain("```openui");
    expect(ARTIFACT_PROMPT).toContain("Checklist(title, items)");
    expect(ARTIFACT_PROMPT).toContain("at most one block");
  });
});

describe("drawing", () => {
  test("a valid checklist draws with OpenUI: a tick box per item", () => {
    const out = html(
      createElement(ChatArtifactView, {
        artifact: { kind: "openui", program: CHECKLIST, fallback: fallbackText(CHECKLIST) },
      })
    );
    expect(out).toContain('data-renderer="openui"');
    expect(out).toContain('data-component="ChatChecklist"');
    expect(out.match(/role="checkbox"/g)?.length).toBe(3);
    expect(out).toContain("Open the calendar");
    expect(out).toContain('aria-label="Card in this answer"');
  });

  test("until the drawing part is there the saved words stand in its place, and the chat does not bring it along", () => {
    const out = html(createElement(LazyArtifact, { artifact: { kind: "openui", program: CHECKLIST, fallback: "Open the calendar\nDrink water" } }));
    expect(out).toContain("Open the calendar\nDrink water");
    expect(out).not.toContain('role="checkbox"');
    for (const file of ["UniversalChat", "CoachThread", "LazyArtifact"]) {
      const code = readFileSync(join(import.meta.dir, `../../apps/web/components/chat/${file}.tsx`), "utf8");
      expect(code).not.toMatch(/from "(\.\/ChatArtifact|\.\/openui\/[^"]*|@openuidev\/[^"]*)"/);
    }
  });

  test("an invalid spec shows its fallback text instead", () => {
    const out = html(
      createElement(ChatArtifactView, {
        artifact: { kind: "openui", program: BROKEN, fallback: "Morning start\nDrink water" },
      })
    );
    expect(out).toContain('data-renderer="fallback"');
    expect(out).toContain("This card could not be shown. Here is its text.");
    expect(out).toContain("Morning start\nDrink water");
    expect(out).not.toContain("role=\"checkbox\"");
  });
});

/** The chat once its card is there: the drawing part comes a moment after the words. */
async function drawn(turns: Parameters<typeof viewWith>[0]) {
  for (let i = 0; i < 200 && viewWith(turns).includes('data-renderer="text"'); i++) await Bun.sleep(20);
  return viewWith(turns);
}

describe("saved with the chat", () => {
  test("asking for a checklist answers with an artifact and saves it on that answer", async () => {
    const m = memoryDb();
    const out = await chatOp(U, { op: "ask", text: "Make me a checklist for the morning" }, deps(m.db));
    if (!("text" in out)) throw new Error(JSON.stringify(out));
    expect(out.text).not.toContain("```");
    expect(out.artifact?.program).toContain("Checklist(");
    expect(out.saved).toBe(true);
    const set = m.calls.find((c) => c.name === "chat_extras");
    expect(set?.args.op).toBe("set");
    expect((set?.args.a as Record<string, unknown>).id).toBe(CHAT);
    expect(m.rows.at(-1)?.artifact).toEqual(out.artifact);
    expect(m.rows.at(-1)?.content).not.toContain("openui");
  });

  test("a reopened chat (after reload) re-renders the saved checklist", async () => {
    const m = memoryDb();
    await chatOp(U, { op: "ask", text: "Make me a checklist for the morning" }, deps(m.db));
    const opened = await chatOp(U, { op: "open", id: CHAT }, deps(m.db));
    if (!("chat" in opened) || !opened.chat) throw new Error("not opened");
    const turns = toTurns(JSON.parse(JSON.stringify(opened.chat.turns)));
    expect(turns.map((t) => t.role)).toEqual(["user", "assistant"]);
    expect(turns[1]?.artifact?.program).toContain("Checklist(");
    const page = await drawn(turns);
    expect(page).toContain('data-component="ChatArtifact"');
    expect(page).toContain('data-renderer="openui"');
    expect(page).toContain("Set a 10-minute timer");
  });

  test("a reopened chat whose saved spec is broken shows the fallback", async () => {
    const m = memoryDb();
    await chatOp(U, { op: "ask", text: "Make me a checklist" }, deps(m.db));
    const last = m.rows.at(-1);
    if (!last) throw new Error("no row");
    last.artifact = { kind: "openui", program: BROKEN, fallback: "Morning start\nDrink water" };
    const opened = await chatOp(U, { op: "open", id: CHAT }, deps(m.db));
    if (!("chat" in opened) || !opened.chat) throw new Error("not opened");
    const page = await drawn(toTurns(opened.chat.turns));
    expect(page).toContain('data-renderer="fallback"');
    expect(page).toContain("Drink water");
  });

  test("another user cannot open the chat or its artifact", async () => {
    const m = memoryDb();
    await chatOp(U, { op: "ask", text: "Make me a checklist" }, deps(m.db));
    const opened = await chatOp(OTHER, { op: "open", id: CHAT }, deps(m.db));
    expect(opened).toEqual({ chat: null });
  });

  test("a partial chat is marked until its saved card loads on retry", async () => {
    const m = memoryDb();
    await chatOp(U, { op: "ask", text: "Make me a checklist" }, deps(m.db));
    const broken = deps(async (name, args) => {
      if (name === "chat_extras") throw Error("offline");
      return m.db(name, args);
    });
    const open = { op: "open", id: CHAT };
    expect(await chatOp(U, open, broken)).toMatchObject({ chat: { extrasUnavailable: true } });
    const retried = await chatOp(U, open, deps(m.db));
    if (!("chat" in retried) || !retried.chat) throw Error("not opened");
    expect(retried.chat).not.toHaveProperty("extrasUnavailable");
    expect(retried.chat.turns[1]?.artifact?.program).toContain("Checklist(");
  });

  test("a mismatched card receipt keeps the answer visible with a save warning", async () => {
    const m = memoryDb();
    const out = await chatOp(U, { op: "ask", text: "Make me a checklist" }, deps(async (name, args) =>
      name === "chat_extras" ? { ok: true, message_id: OTHER } : m.db(name, args)));
    expect(out).toMatchObject({ saved: false, artifact: { kind: "openui" } });
  });

  test("a failed extras save keeps the answer and its card on screen", async () => {
    const m = memoryDb();
    const db = async (name: string, args: Record<string, unknown>) => {
      if (name === "chat_extras") throw new Error("not migrated");
      return m.db(name, args);
    };
    const out = await chatOp(U, { op: "ask", text: "Make me a checklist" }, deps(db));
    if (!("text" in out)) throw new Error(JSON.stringify(out));
    expect(out.saved).toBe(false);
    expect(out.artifact).not.toBeNull();
    const opened = await chatOp(U, { op: "open", id: CHAT }, deps(db));
    if (!("chat" in opened) || !opened.chat) throw new Error("not opened");
    expect(opened.chat.turns.length).toBe(2);
  });

  test("a plain question saves no extras", async () => {
    const m = memoryDb();
    const out = await chatOp(U, { op: "ask", text: "Hello there" }, deps(m.db));
    if (!("text" in out)) throw new Error(JSON.stringify(out));
    expect(out.artifact).toBeNull();
    expect(m.calls.some((c) => c.name === "chat_extras")).toBe(false);
  });

  test("the fake provider adds a checklist block only when asked", () => {
    const ask = (text: string) =>
      fakeChat({ messages: [{ role: "user", content: text }] } as Parameters<typeof fakeChat>[0]).text;
    expect(ask("Give me a checklist")).toContain("```openui");
    expect(ask("Hello")).not.toContain("```openui");
  });
});

describe("seed knowledge", () => {
  const dir = join(import.meta.dir, "../../apps/web/lib/knowledge/seed");
  const files = readdirSync(dir).filter((f) => f.endsWith(".md")).sort();

  test("6 to 10 Markdown guides, and the app copy matches the files exactly", () => {
    expect(files.length).toBeGreaterThanOrEqual(6);
    expect(files.length).toBeLessThanOrEqual(10);
    expect(Object.keys(KNOWLEDGE_SEED).sort()).toEqual(files.map((f) => f.replace(/\.md$/, "")));
    for (const f of files) {
      expect(KNOWLEDGE_SEED[f.replace(/\.md$/, "")]).toBe(readFileSync(join(dir, f), "utf8"));
    }
  });

  test("the six required topics are there, short, with keywords and no shame words", () => {
    for (const slug of [
      "task-breakdown",
      "time-blindness",
      "bad-day-plan",
      "body-doubling",
      "transitions",
      "rejection-sensitivity",
    ]) {
      expect(KNOWLEDGE_DOCS.some((d) => d.slug === slug)).toBe(true);
    }
    for (const d of KNOWLEDGE_DOCS) {
      expect(d.title.length).toBeGreaterThan(3);
      expect(d.keywords.length).toBeGreaterThanOrEqual(5);
      expect(d.body.length).toBeLessThan(1200);
      expect(d.body).not.toMatch(/\b(lazy|stupid|should have|just try harder)\b/i);
    }
  });

  test("the seed op loads every guide as a source of kind 'knowledge'", () => {
    const sources = knowledgeSources();
    expect(sources.length).toBe(files.length);
    for (const s of sources) {
      expect(s.kind).toBe("knowledge");
      expect(s.status).toBe("ready");
      expect(s.id).toMatch(/^knowledge:[a-z-]+$/);
      expect(s.chunks.length).toBeGreaterThan(0);
    }
  });

  test("a question with a guide's keywords finds that guide; others find none", () => {
    expect(searchKnowledge("I always lose track of time at work")[0]?.id).toBe(
      "knowledge:time-blindness"
    );
    expect(searchKnowledge("This project is too big and I feel overwhelmed")[0]?.id).toBe(
      "knowledge:task-breakdown"
    );
    expect(searchKnowledge("יש לי עיוורון זמן")[0]?.id).toBe("knowledge:time-blindness");
    expect(searchKnowledge("How do I start my morning?")).toEqual([]);
    expect(searchKnowledge("Hello there")).toEqual([]);
    expect(searchKnowledge("")).toEqual([]);
    expect(searchKnowledge("bad day, low energy, rough day, body doubling", 1).length).toBe(1);
  });

  test("guides join the search after the person's own sources, at most 8 in all", async () => {
    const own = Array.from({ length: 10 }, (_, i) => ({
      kind: "file",
      id: `00000000-0000-4000-8000-0000000000${String(10 + i)}`,
      name: `f${i}.md`,
      content: `note ${i}`,
    }));
    const db = async (name: string) => {
      if (name === "source_context") return { hits: own, failed: [] };
      throw new Error(name);
    };
    const ctx = await searchContext(U, "I keep losing track of time", null, { db });
    expect(ctx.items.length).toBe(8);
    expect(ctx.items.at(-1)?.kind).toBe("knowledge");
    expect(ctx.items.map((i) => i.ref)).toEqual(["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8"]);
    const down = await searchContext(U, "I keep losing track of time", null, {
      db: async () => {
        throw new Error("down");
      },
    });
    expect(down.items.map((i) => i.kind)).toEqual(["knowledge"]);
  });

  test("a question matching a seed file cites it, and the chip is saved with the chat", async () => {
    const m = memoryDb();
    const out = await chatOp(
      U,
      { op: "ask", text: "I always lose track of time. Any tips?" },
      deps(m.db)
    );
    if (!("text" in out)) throw new Error(JSON.stringify(out));
    expect(out.text).toContain("[S1]");
    expect(out.sources[0]).toEqual({
      ref: "S1",
      kind: "knowledge",
      id: "knowledge:time-blindness",
      name: "Time blindness",
    });
    const opened = await chatOp(U, { op: "open", id: CHAT }, deps(m.db));
    if (!("chat" in opened) || !opened.chat) throw new Error("not opened");
    expect(opened.chat.turns[1]?.sources?.[0]?.id).toBe("knowledge:time-blindness");
    const page = viewWith(toTurns(opened.chat.turns));
    expect(page).toContain("Time blindness");
    expect(page).toContain("Tempo guide");
  });

  test("the guide chip has its own label", () => {
    const out = html(
      createElement(SourceChips, {
        sources: [{ ref: "S1", kind: "knowledge", id: "knowledge:time-blindness", name: "Time blindness" }],
      })
    );
    expect(out).toContain('data-kind="knowledge"');
    expect(out).toContain("Tempo guide");
  });
});

test("a card after a long paragraph keeps the words and the complete fence", () => {
  const words = "A short note. ".repeat(100) + "Next";
  const out = splitArtifact(words + " ~~~~openui\n" + CHECKLIST + "\n~~~~");
  expect(out.text).toBe(words);
  expect(out.artifact?.program).toBe(CHECKLIST.trim());
}, 2000);

test("late extras attach only to the answer that requested them", async () => {
  const m = memoryDb();
  const db = async (name: string, args: Record<string, unknown>) => {
    if (name === "chat_extras" && args.op === "set") {
      await m.db("chat_thread", { u: U, op: "save", a: { id: CHAT, user: "second", assistant: "later" } });
    }
    return m.db(name, args);
  };
  const out = await chatOp(U, { op: "ask", text: "Make me a checklist" }, deps(db));
  if (!("text" in out)) throw Error("missing answer");
  expect(out.saved).toBe(true);
  expect(m.rows[1].artifact).toEqual(out.artifact);
  expect(m.rows[3].artifact).toBeNull();
});

for (const failure of ["throws", "missing", "private"]) {
  test("past chat " + failure + " keeps readable matches and distinguishes an incomplete search", async () => {
    const broken = { kind: "chat", id: CHAT, name: "Old garden", content: "Lost words" };
    const readable = { kind: "chat", id: OTHER, name: "New garden", content: "Plant sage" };
    for (const hits of [[broken], [broken, readable]]) {
      const m = memoryDb(hits);
      const db = deps(async (name, args) => {
        if (name !== "chat_thread" || args.op !== "open") return m.db(name, args);
        if ((args.a as { id: string }).id === OTHER)
          return { chat: { messages: [{ role: "user", content: readable.content }] } };
        if (failure === "throws") throw Error("offline");
        return { chat: failure === "private" ? { private: true, messages: [] } : null };
      });
      const out = await chatOp(U, { op: "ask", text: "Which garden?" }, db);
      if (!("text" in out)) throw Error("No answer");
      expect(out.sources.map(source => source.id)).toEqual(hits.length === 2 ? [OTHER] : []);
      expect(out.text.includes("I couldn't search your sources right now.")).toBe(failure !== "private");
    }
  });
}
