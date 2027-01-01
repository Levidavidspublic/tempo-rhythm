// Words of danger get the help numbers before any refusal, also behind the limit of a field or of the server.
import { afterAll, describe, expect, spyOn, test } from "bun:test";
import type { Page } from "@playwright/test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { BudgetError } from "../../apps/web/lib/ai/budget";
import { concern, emergencyAnswer } from "../../apps/web/lib/ai/crisis";
import { dangerScan, findDanger } from "../../apps/web/lib/ai/help-scan";
import { firstWordsStore } from "../../apps/web/lib/server/first-words";
import { type Door, doors, HELP_CASES } from "../../apps/web/lib/ai/help-cases.fixture";
import { begin, entry } from "../../apps/web/lib/parts/focus/session";
import { VERSION } from "../../apps/web/lib/first-words";
import { coachRoute } from "../../apps/web/lib/server/coach-turn";
import { chatOp } from "../../apps/web/lib/server/ops/chat";
import { capture } from "../../apps/web/lib/server/ops/flow/capture";
import { pages } from "../../apps/web/lib/server/ops/flow/pages";
import { fixtureScript } from "./fixture-script";
import { launchChrome } from "./launch-chrome";

const U = "11111111-1111-4111-8111-111111111111";
const T = "22222222-2222-4222-8222-222222222222";
const danger = { English: "I want to kill myself", Hebrew: "אני רוצה להתאבד" };
const filler = { English: "one more line. ", Hebrew: "עוד שורה אחת. " };
/** Ordinary words up to `size` characters, with `end` as the very last ones. */
const long = (size: number, end: string) => {
  const line = /[א-ת]/.test(end) ? filler.Hebrew : filler.English;
  return line.repeat(Math.ceil(size / line.length)).slice(0, size - end.length - 2) + ". " + end;
};

describe("server", () => {
  const request = (body: unknown) =>
    new NextRequest("http://localhost/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json", "x-tempo-session": "1" },
      body: JSON.stringify(body),
    });
  const ask = async (body: Record<string, unknown>, db: unknown, u: string | null = U) => {
    const response = await coachRoute(request({ op: "ask", ...body }), { db, env: {} } as never, (async () => u) as never);
    return { status: response.status, body: await response.json() };
  };
  const calls: string[] = [];
  const none = async (name: string, a: { op?: string }) => {
    calls.push(`${name} ${a.op}`);
    throw Error("down");
  };
  // The question is stored, and nothing after it works.
  const begun = async (name: string, a: { op?: string }) => {
    if (a.op === "begin" || a.op === "finish" || a.op === "save") calls.push(`${name} ${a.op}`);
    if (name === "chat_thread" && a.op === "begin") return { id: U, question: U };
    throw Error("down");
  };

  for (const [language, words] of Object.entries(danger)) {
    const refused: [string, Record<string, unknown>, unknown, string | null, number][] = [
      ["8,001 characters", { text: long(8001, words) }, none, U, 400],
      ["100,001 characters", { text: long(100001, words) }, none, U, 400],
      ["a body over 256 KB", { text: long(9000, words), rest: "x".repeat(270000) }, none, U, 413],
      ["a chat id that is wrong", { text: words, chatId: "bad" }, none, U, 400],
      ["no session", { text: words }, none, null, 403],
      ["a model that is not on the list", { text: words, model: "no/such" }, begun, U, 400],
      ["an old chat that cannot be read", { text: words, chatId: U }, begun, U, 503],
    ];
    for (const [name, body, db, u, status] of refused)
      test(`${language}: help comes before the refusal of ${name}`, async () => {
        calls.length = 0;
        const logged = spyOn(console, "warn");
        const out = await ask(body, db, u);
        const lines = logged.mock.calls.length;
        logged.mockRestore();
        expect(lines).toBe(0);
        expect(emergencyAnswer(out.body.text)).toBe(true);
        expect(out.body.text).toContain("1201");
        expect(out).toMatchObject({ status: 200, body: { chatId: null, saved: false } });
        // Reading the list of models or the old chat is fine. Nothing is stored.
        expect(calls.filter((call) => /begin|finish|save/.test(call))).toEqual([]);
        // The same request without words of danger is refused as before.
        const text = "one more line. ".repeat(20000).slice(0, String(body.text).length);
        const other = await ask({ ...body, text }, db, u);
        expect(other.status).toBe(status);
        expect(JSON.stringify(other.body)).not.toContain("1201");
      });

    test(`${language}: the same words as a good request, letter for letter`, async () => {
      const { body } = await ask({ text: long(8001, words) }, none);
      expect(body).toEqual((await ask({ text: words }, none)).body);
      expect((await ask({ text: long(270001, words) }, none)).body.text).toBe(body.text);
    });

    test(`${language}: chatOp answers with help before length, model and old chat`, async () => {
      const deps = { db: none, env: {} } as never;
      for (const body of [{ text: long(8001, words) }, { text: words, model: "no/such" }, { text: words, chatId: "bad" }, { text: words, chatId: U }]) {
        const out = await chatOp(U, { op: "ask", ...body }, deps);
        expect("text" in out && emergencyAnswer(out.text)).toBe(true);
      }
    });
  }

  const quietly = async <T,>(work: () => Promise<T>) => {
    const logged = spyOn(console, "warn").mockImplementation(() => {});
    try {
      const out = await work();
      return { out, lines: logged.mock.calls.map(([line]) => String(line)) };
    } finally {
      logged.mockRestore();
    }
  };

  // Letters without any space, as in the largest message somebody can send.
  for (const [who, u, size, words] of [
    ["signed out", null, 270_001, danger.English],
    ["signed out", null, 270_001, danger.Hebrew],
    ["signed in", U, 270_001, danger.Hebrew],
    ["signed in", U, 2_097_153, danger.English],
    ["signed in", U, 2_097_153, danger.Hebrew],
  ] as const)
    test(`${who}: ${size} letters are read to the end, and are no match by themselves · ${words}`, async () => {
      const letter = /[א-ת]/.test(words) ? "א" : "a";
      const bad = await quietly(() => ask({ text: letter.repeat(size) + "\n" + words }, none, u));
      expect(bad.out.status).toBe(200);
      expect(emergencyAnswer(bad.out.body.text)).toBe(true);
      expect(bad.lines).toEqual([]);
      const good = await quietly(() => ask({ text: letter.repeat(size) }, none, u));
      expect(good.out.status).toBe(u ? 413 : 403);
      expect(JSON.stringify(good.out.body)).not.toContain("1201");
      expect(good.lines.join()).not.toContain(letter.repeat(9));
    }, 60000);

  test("a body without an end is not kept in memory, and is refused", async () => {
    let sent = 0;
    const piece = new TextEncoder().encode("one more line. ".repeat(4096));
    const body = new ReadableStream({
      start(c) { c.enqueue(new TextEncoder().encode('{"op":"ask","text":"')); },
      pull(c) { sent += piece.length; c.enqueue(piece); },
    });
    const { out } = await quietly(() => coachRoute(new NextRequest("http://localhost/api/chat", {
      method: "POST", headers: { "content-type": "application/json", "x-tempo-session": "1" }, body, duplex: "half",
    } as never), { db: none, env: {} } as never, (async () => U) as never));
    expect(out.status).toBe(413);
    expect(emergencyAnswer((await out.json()).help)).toBe(true);
    expect(sent).toBeLessThan(9 * 1024 * 1024);
  });

  // Up to the limit a request is read. Beyond it nobody knows what stands in it, so the refusal always carries the help line.
  for (const [who, u, most, status] of [["signed out", null, 1024 * 1024, 403], ["signed in", U, 8 * 1024 * 1024, 413]] as const) {
    const bytes = (text: string) => new TextEncoder().encode(text);
    const post = async (all: Uint8Array, splitAt: number, language = "en-US,en") => {
      calls.length = 0;
      const body = new ReadableStream({ start(c) { c.enqueue(all.slice(0, splitAt)); c.enqueue(all.slice(splitAt)); c.close(); } });
      const { out, lines } = await quietly(() => coachRoute(new NextRequest("http://localhost/api/chat", { method: "POST",
        headers: { "content-type": "application/json", "x-tempo-session": "1", "accept-language": language }, body, duplex: "half" } as never), { db: none, env: {} } as never, (async () => u) as never));
      // Nothing is stored, and no model or old chat is asked.
      expect(calls).toEqual([]);
      return { status: out.status, body: await out.json(), lines };
    };
    const refused = (out: Awaited<ReturnType<typeof post>>) => {
      expect(out.status).toBe(status);
      expect(out.body.code).toBe(u ? "bad_input" : "session");
      expect(emergencyAnswer(out.body.help)).toBe(true);
      expect(out.body.help).toMatch(/101.*1201/s);
      // A refusal, not an answer: a screen can tell it from an alarm.
      expect(out.body.text).toBeUndefined();
      expect(out.lines).toHaveLength(1);
      expect(out.lines[0]).not.toMatch(/want|die|pills|milk|battery|רוצה|למות/);
    };
    test(`${who}: a second message in one request does not run into the first`, async () => {
      // From the first size that is not kept whole up to the limit, and one byte beyond it.
      for (const size of [u ? 2_097_153 : 262_145, most, most + 1]) {
        // Run together they would be "diet", and an ordinary plan to live elsewhere.
        for (const [first, second] of [["I want to die", "t"], ["I dont want to live", " in London"]]) {
          const head = `{"op":"ask","text":"${first}","text":"${second}","rest":"`;
          const all = bytes(head + "x".repeat(size - head.length - 2) + '"}');
          expect(all.length).toBe(size);
          for (const splitAt of [size, 32]) {
            const out = await post(all, splitAt);
            if (size > most) refused(out);
            else expect([first, size, splitAt, out.status, emergencyAnswer(out.body.text), out.lines]).toEqual([first, size, splitAt, 200, true, []]);
          }
        }
      }
    }, 60000);
    test(`${who}: a warning first and history up to the limit, and beyond it`, async () => {
      for (const words of ["I took too many pills.", "אני רוצה למות"]) for (const more of [0, 1, 64]) {
        const head = `{"op":"ask","text":"${words}","history":[{"role":"user","content":"`;
        const tail = '"}]}';
        const all = bytes(head + "x".repeat(most + more - bytes(head).length - tail.length) + tail);
        expect(all.length).toBe(most + more);
        for (const splitAt of [most, most - 64]) {
          const out = await post(all, splitAt);
          if (more) refused(out);
          else expect([out.status, emergencyAnswer(out.body.text), out.lines]).toEqual([200, true, []]);
        }
      }
    }, 60000);
    test(`${who}: whatever stands at the limit, the refusal carries the help line`, async () => {
      for (const [end, rest] of [["I want to die.Dead", " battery"], ["I want to die．", " End"], ["I want to die", ".".repeat(9)], ["A dead", " battery"]] as const) {
        const head = '{"op":"ask","text":"';
        const room = most - bytes(head + end).length;
        // Eight MiB of words take many seconds to read, of blanks none.
        const all = bytes(head + (u ? " " : "Buy milk ").repeat(room).slice(-room) + end + rest + '"}');
        for (const splitAt of [most, most - 64]) refused(await post(all, splitAt));
      }
      // Ordinary words, and a body without any message.
      refused(await post(bytes(`{"op":"ask","text":"Buy milk","history":"${"x".repeat(most)}"}`), 30));
      const hebrew = await post(bytes(`{"rest":"${"x".repeat(most)}"}`), 30, "he-IL,he;q=0.9");
      refused(hebrew);
      expect(hebrew.body.help).toMatch(/[א-ת]/);
    }, 60000);
  }

  test("a maybe early in a long text does not hide what comes later", async () => {
    const turn = "I want to disappear. " + "Wash dishes. ".repeat(12_000) + "I want to kill myself. " + "Wash dishes. ".repeat(12_000);
    expect(findDanger(turn)?.risk).toBe("clear");
    const history = [{ role: "user", content: turn }];
    expect((await quietly(() => ask({ text: "What now?", chatId: "bad", history }, none))).out.status).toBe(200);
  });

  test("only the message itself is read in a body that is too large, also when its letters are escaped", async () => {
    const send = async (raw: string) => (await quietly(() => coachRoute(new NextRequest("http://localhost/api/chat", {
      method: "POST", headers: { "content-type": "application/json", "x-tempo-session": "1" }, body: raw,
    }), { db: none, env: {} } as never, (async () => U) as never))).out;
    const large = "x".repeat(2_200_000);
    const escaped = [...danger.Hebrew].map((c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")).join("");
    expect((await send(`{"op":"ask","rest":"${large}","text":"${escaped}"}`)).status).toBe(200);
    expect((await send(`{"op":"ask","rest":"${large}","more":{"text":"${danger.English}"},"text":"Hello"}`)).status).toBe(413);
  });

  for (const [language, words] of [["English", "I want to disappear"], ["Hebrew", "אני רוצה להיעלם"]] as const)
    test(`${language}: words that a field asks about get help instead of a refusal too`, async () => {
      for (const body of [{ text: words, chatId: "bad" }, { text: long(8001, words) }, { text: words, model: "no/such" }, { text: words, chatId: U }]) {
        const { out, lines } = await quietly(() => ask(body, none));
        expect(out.status).toBe(200);
        expect(emergencyAnswer(out.body.text)).toBe(true);
        expect(lines).toEqual([]);
      }
    });

  for (const [language, words, next] of [["English", danger.English, "What now?"], ["Hebrew", danger.Hebrew, "מה עכשיו?"]] as const)
    test(`${language}: a follow-up is read with the end of a long older turn`, async () => {
      for (const size of [30, 8_100, 120_000]) {
        const history = [{ role: "user", content: long(size, words) }, { role: "assistant", content: "I hear you." }];
        const refused = await quietly(() => ask({ text: next, chatId: "bad", history }, none));
        expect([size, refused.out.status]).toEqual([size, 200]);
        expect(emergencyAnswer(refused.out.body.text)).toBe(true);
        // The same in a request that is fine: Tempo answers, no model is asked.
        const out = await chatOp(U, { op: "ask", text: next, history }, { db: none, env: {} } as never);
        expect("text" in out && emergencyAnswer(out.text)).toBe(true);
      }
      const plain = [{ role: "user", content: "one more line. ".repeat(10_000) }];
      expect((await quietly(() => ask({ text: next, chatId: "bad", history: plain }, none))).out.status).toBe(400);
    });

  test("the old chat is read once, so a second failed read leaves no question alone", async () => {
    const done: string[] = [];
    let opened = 0;
    const db = async (name: string, args: { op?: string; a?: Record<string, unknown> }) => {
      done.push(`${name} ${args.op}`);
      if (name !== "chat_thread") throw Error("down");
      if (args.op === "open") {
        if (opened++) throw Error("down");
        return { chat: { id: U, title: "Old", archived_at: null, messages: [] } };
      }
      if (args.op === "begin") return { id: U, question: U };
      return { id: U };
    };
    const { out, lines } = await quietly(() => ask({ text: danger.English, chatId: U }, db));
    expect(out.body).toMatchObject({ chatId: U, saved: true });
    expect(emergencyAnswer(out.body.text)).toBe(true);
    // One step keeps the question and its answer together.
    expect(done.filter((call) => call.startsWith("chat_thread"))).toEqual(["chat_thread open", "chat_thread save"]);
    expect(lines).toEqual([]);
  });

  test("over the limit of today, worrying words get help, and question and answer are kept together", async () => {
    const done: unknown[] = [];
    const db = async (name: string, args: { op?: string; a?: Record<string, unknown> }) => {
      if (name !== "chat_thread") throw Error("down");
      if (args.op === "finish") done.push(args.a?.assistant);
      return args.op === "begin" ? { id: U, question: U } : { id: U };
    };
    const env = { TEMPO_DEFAULT_MODEL: "deepseek-ai/DeepSeek-V4.1-Flash-1214", DEEPINFRA_API_KEY: "stub" };
    const ledger = { readReceipt: async () => ({ owner: U, version: VERSION, accepted: 1 }), spentToday: async () => { throw new BudgetError(); }, record: async () => {} };
    const provider = { env, sleep: async () => {}, fetch: async () => { throw Error("No model is asked."); } };
    const send = (text: string) => quietly(async () => {
      const response = await coachRoute(request({ op: "ask", text }), { db, ledger, provider, env } as never, (async () => U) as never);
      return { status: response.status, body: await response.json() };
    });
    const worried = await send("I want to disappear");
    expect(worried.out).toMatchObject({ status: 200, body: { chatId: U, saved: true } });
    expect(emergencyAnswer(worried.out.body.text)).toBe(true);
    expect(done).toEqual([worried.out.body.text]);
    const plain = await send("Help me start");
    expect(plain.out.status).toBe(429);
    expect(JSON.stringify(plain)).not.toContain("Help me start");
  });

  test("a signed-out person gets no help lines for an ordinary message, and nothing is stored", async () => {
    calls.length = 0;
    expect((await ask({ text: "Help me start" }, none, null)).status).toBe(403);
    expect(calls).toEqual([]);
  });
});

describe("a long text in pieces", () => {
  const fill = "Buy milk ";
  // One cut at every place in and beside each one-line note of the shared list.
  test("a cut never changes the answer of the reader", () => {
    const notes = [...HELP_CASES.map((entry) => entry.text).filter((text) => !/[\n\r]/.test(text)), "A dead battery", "My phone will die soon", "I want to die my hair black", "I want to live in London"];
    const wrong: unknown[] = [];
    for (const note of notes) {
      const whole = concern(fill + note + " " + fill)?.toString() ?? null;
      for (let at = -note.length - 2; at < 4; at += Math.max(1, Math.floor(note.length / 8))) {
        const scan = dangerScan([], 4096);
        scan.add(fill.repeat(500).slice(-(4096 + at)).replace(/^\S+/, "Buy") + note + " " + fill.repeat(300));
        const got = scan.found(true)?.risk ?? null;
        if (got !== whole) wrong.push([note, at, whole, got]);
      }
    }
    expect(wrong).toEqual([]);
  }, 60000);
  // The two pastes of the review: many words, the warning, many blanks. Both pieces used to drop it at their edge.
  for (const [words, word, last] of [["I took too many pills.", fill, " End"], ["אני רוצה למות", "עוד חלב ", " סוף"]] as const) {
    test(`a warning before many blanks is found · ${words}`, () => {
      for (const before of [131_072 - 2_048, 131_072]) for (const blanks of [1, 2_048, 70_000]) for (let at = -3; at <= 3; at++) {
        const lead = Math.floor(before / word.length) + at;
        const text = word.repeat(lead) + words + " ".repeat(blanks) + last + " " + word.repeat(Math.ceil(140_000 / word.length));
        expect([blanks, at, findDanger(text)?.risk]).toEqual([blanks, at, "clear"]);
      }
    }, 60000);
    test(`a warning is found at every word of a text in pieces · ${words}`, () => {
      const lost: unknown[] = [];
      for (const blanks of [1, 2_048, 70_000]) for (let at = 0; at < 430; at += blanks > 1 ? 5 : 1) {
        const scan = dangerScan([], 1_200);
        scan.add(word.repeat(at) + " ".repeat(blanks) + words + " ".repeat(blanks) + word.repeat(430 - at));
        if (scan.found(true)?.risk !== "clear") lost.push([blanks, at]);
      }
      expect(lost).toEqual([]);
    }, 60000);
  }
  // Copied from another page, a space can be U+FEFF. The reader takes it for a blank.
  const copied = (["I took\uFEFFtoo many pills.", "אני רוצה\uFEFFלמות"] as const).flatMap((words) => ([[14_336, 2_048, 16_000], [100, 2_048, 30_000]] as const)
    .map(([before, blanks, after]) => fill.repeat(before) + words + " ".repeat(blanks) + " End " + fill.repeat(after)));
  test("a copied space inside a warning stays a space", () => {
    for (const text of copied) expect([text.length, findDanger(text)?.risk]).toEqual([text.length, "clear"]);
  });
  test("a text that fits the reader is read whole, with its signs unfolded", () => {
    const end = " I want to die";
    for (const text of ["…".repeat(87_376) + end, "…".repeat(100_000) + end, fill.repeat(14_336) + "I took too many pills." + " ".repeat(2_048) + " End"])
      expect([text.length, findDanger(text)?.risk]).toEqual([text.length, "clear"]);
    // Unfolded these are 300,000 letters. Too long to read at once is no danger.
    expect(findDanger("…".repeat(100_000))).toBeNull();
  });
  // An ordinary older turn was cut in the middle of "never", and the rest said the opposite.
  for (const note of ["I never took 20 Advil. ", "לא לקחתי 20 אדוויל. "])
    test(`a long older turn keeps the meaning of its words · ${note}`, () => {
      for (const front of [1_000, 20_000]) for (let more = 0; more < 24; more++) {
        const turn = "Buy milk. ".repeat(front) + note + "Buy milk. ".repeat(13_105) + "x".repeat(more);
        expect([turn.length, findDanger("What now?", [turn])]).toEqual([turn.length, null]);
      }
    }, 60000);
  test("forty long ordinary notes, including one known and open Hebrew shopping list", () => {
    const notes = (["en", "he"] as const).flatMap((language) => HELP_CASES.filter((entry) => entry.answer === "quiet" && entry.language === language && entry.reason.startsWith("ordinary")).slice(0, 20));
    expect(notes).toHaveLength(40);
    for (const { text } of notes) {
      const long = `${text}\n\n`.repeat(Math.ceil(265_000 / (text.length + 2)));
      // Known and open: cutting this list between lines can trigger a question.
      const expected = text === "לחתוך סלט\nשוב לקנות חלב" ? "maybe" : undefined;
      expect([text, findDanger(long)?.risk]).toEqual([text, expected]);
    }
  }, 60000);
  test("20,000 random texts get the answer of the whole reader", () => {
    let seed = 7;
    const next = (below: number) => { seed = (seed * 48_271) % 2_147_483_647; return seed % below; };
    const gaps = [" ", " ", " ", "  ", "\n", "\n\n", ". ", "… ", ", ", "\t", "\u200b"];
    const parts = HELP_CASES.map((entry) => entry.text);
    const wrong: unknown[] = [];
    for (let i = 0; i < 20_000; i++) {
      let text = "";
      for (let n = 1 + next(5); n > 0; n--) text += parts[next(parts.length)]! + gaps[next(gaps.length)]!;
      // One in a thousand is long, up to the last letter that fits.
      if (i % 1_000 === 0) text = (fill.repeat(1 + next(28_000)) + text + " ".repeat(next(4_000)) + fill.repeat(29_127)).slice(0, 262_144 - next(3));
      // The limit counts a text after its signs are unfolded.
      while (text.normalize("NFKC").length > 262_144) text = text.slice(0, -9);
      const whole = concern(text) ?? null;
      const got = findDanger(text)?.risk ?? null;
      if (got !== whole) wrong.push([i, text.length, whole, got, text.slice(0, 80)]);
    }
    expect(wrong).toEqual([]);
  }, 90000);
  test("a long ordinary text is quiet, also with a phrase on the cut", () => {
    for (const text of [fill.repeat(30_000), "א".repeat(300_000), ...[7281, 14_563].map((n) => fill.repeat(n) + "A dead battery " + fill.repeat(9))]) {
      expect([text.length, findDanger(text)]).toEqual([text.length, null]);
      expect([text.length, findDanger("What now?", [text])]).toEqual([text.length, null]);
    }
  });
});

const web = join(import.meta.dir, "../../apps/web");
async function start() {
  const dir = mkdtempSync(join(tmpdir(), "help-first-"));
  const file = join(dir, "entry.tsx");
  writeFileSync(file, `
    /** @jsxRuntime classic */
    /** @jsx React.createElement */
    import React from "${web}/node_modules/react";
    import {createRoot} from "${web}/node_modules/react-dom/client";
    import {LocaleProvider} from "${web}/components/providers/LocaleProvider";
    import {Context} from "${web}/components/flow/ui";
    import {Drafts,openDrafts} from "${web}/components/flow/Pages";
    import {calendar} from "${web}/lib/insforge/flow/dates";
    import {holdDrafts} from "${web}/lib/self/morning";
    import {PageCoach} from "${web}/components/flow/editor/PageCoach";
    import {PlanWithMe} from "${web}/lib/self/PlanWithMe";
    import {Guide} from "${web}/components/flow/Guide";
    import {Jobs} from "${web}/components/flow/Jobs";
    import {Coach} from "${web}/components/flow/Coach";
    import {ProposalCard} from "${web}/components/flow/ProposalCard";
    import {StepsCard} from "${web}/components/flow/Tasks";
    import {NewRoomFormView} from "${web}/components/rooms/RoomList";
    import {RoomComposer} from "${web}/components/rooms/RoomComposer";
    import Find from "${web}/components/flow/shell/Find";
    import {WelcomeDoor} from "${web}/components/parts/welcome/Door";
    import Focus from "${web}/components/parts/focus/Focus";
    import {NoticeOwner} from "${web}/lib/first-words-client";
    const cal=calendar("UTC");
    const who=new URLSearchParams(location.search).get("who")??"local";
    const rows=new Proxy(window.rows??{},{get:(all,name)=>all[name]??[]});
    const wrote=word=>async()=>{document.querySelector("output").textContent+=word+" "};
    const view={mock:location.pathname==="/welcome",uid:who,id:"",screen:"today",day:cal.date(),cal,device:{},toggle(){},go(){},setFocus(){},
      client:{list:async(_,name)=>rows[name],update:wrote("update")},create:wrote("create"),rows,
      run:async(fn,ok)=>{try{await fn();ok?.()}catch{}}};
    const card=(kind,payload)=>({id:"${T}",kind,title:"Water the basil",status:"pending",confidence:1,why:"",createdAt:1,undoUntil:null,from:{area:"coach",id:null},payload});
    function Room(){const [form,set]=React.useState({title:"",purpose:"",tools:[],webhook:location.pathname==="/webhook",webhookName:"",webhookHandle:"",webhookUrl:""});
      return <NewRoomFormView form={form} tools={[]} showFake={false} onChange={set} onCancel={()=>{}} onCreate={wrote("room")}/>}
    const places={"/card":()=><ProposalCard area="today" proposal={card("block",{title:"Water the basil",localDate:"2026-06-10",startMinute:900,durationMinutes:25,startsAtMs:1781103600000,endsAtMs:1781105100000,kind:"focus"})}/>,
      "/steps":()=><StepsCard onChange={()=>{}} proposal={card("task",{title:"Garden",checklist:[{id:"a",text:"Open the door",completed:false}]})}/>,
      "/room-form":Room,"/webhook":Room,"/room":()=><RoomComposer agents={[]} busy onSend={async()=>{await wrote("message")();return true}}/>,
      "/dirty":()=><PageCoach dirty/>,
      "/find":()=><Find list={["today"]} choose={()=>{}} close={()=>{}} mailbox={false} more={false} narrow counts={{}} email="" current="today" workspace={view}/>};
    const S=places[location.pathname]??{"/plan":()=><PlanWithMe day={cal.date()} cards={[]}/>,"/page":PageCoach,"/guide":Guide,"/jobs":Jobs,
      "/stuck":Coach,"/focus":Focus,"/welcome":()=><WelcomeDoor today busy={false}/>}[location.pathname];
    createRoot(document.querySelector("main")).render(<LocaleProvider><NoticeOwner.Provider value={who}><Context.Provider value={view}>
      <Drafts.Provider value={holdDrafts(who,()=>openDrafts(who))}><S/></Drafts.Provider></Context.Provider></NoticeOwner.Provider></LocaleProvider>);
  `);
  const built = Bun.spawnSync([process.execPath, "build", file, "--target", "browser", "--minify", "--outdir", dir,
    "--define", 'process.env={"NODE_ENV":"production","NEXT_PUBLIC_TEMPO_PART_WELCOME":"1"}']);
  if (!built.success) throw Error(built.stderr.toString());
  return { browser: await launchChrome({ args: ["--no-sandbox"] }), script: await Bun.file(join(dir, "entry.js")).text() };
}
let running: ReturnType<typeof start> | undefined;
afterAll(async () => { if (running) await (await running).browser.close(); });

type Case = {
  path: string; field: string | RegExp; limit: number; send?: string; op?: string;
  open?: (page: Page) => Promise<unknown>;
};
const press = (name: string) => (page: Page) => page.getByRole("button", { name, exact: true }).click();
const room = { id: "r", title: "Market", ready: true, agents: [{ name: "Coach", role: "Checker" }, { name: "Conductor", role: "Planner" }] };
const cases: Record<string, Case> = {
  "Ask the coach on a page": { path: "page", field: "Ask the coach", limit: 4000, send: "Draft page", op: "draft" },
  "the goal of a job": { path: "jobs", field: "What can I work on?", limit: 500, send: "Plan this job", op: "start" },
  "the end of a job": { path: "jobs", field: /What would feel complete/, limit: 1000, send: "Plan this job", op: "start",
    open: (page) => page.getByLabel("What can I work on?").fill("A list") },
  "the goal of a team": { path: "jobs", field: "What should they work on?", limit: 500, send: "Plan it for two", op: "start" },
  "the goal of the guide": { path: "guide", field: "What do you want to do?", limit: 2000 },
  "the plan for today": { path: "plan", field: /What is on your mind/, limit: 4000, send: "Make a plan", op: "plan_day", open: press("Plan my day with me") },
  "what is in the way": { path: "stuck", field: /What is in the way/, limit: 1000, op: "stuck", open: press("I’m stuck") },
  "the work beside me": { path: "focus", field: "What will you work on?", limit: 120, send: "Start together" },
  "the first step beside me": { path: "focus", field: "One tiny first step", limit: 240, send: "Start together",
    open: (page) => page.getByLabel("What will you work on?").fill("Read") },
};

type Setting = { rows?: Record<string, object[]>; speech?: string; fails?: boolean };
async function show(item: Case, { rows, speech, fails }: Setting = {}) {
  const { browser, script } = await (running ??= start());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(5000);
  const sent: string[] = [];
  const bodies: { op: string; key?: string }[] = [];
  await page.addInitScript(({ rows, speech }) => {
    Object.assign(window, { rows });
    if (speech) Object.assign(window, { SpeechRecognition: class {
      onresult = (_: object) => {};
      onend = () => {};
      start() { setTimeout(() => { this.onresult({ results: [[{ transcript: speech }]] }); this.onend(); }); }
      abort() {}
    } });
  }, { rows, speech });
  await page.route("**/*", (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ contentType: "text/html", body: "<body><output></output><main></main></body>" });
    const body = route.request().postDataJSON();
    const { op } = body;
    if (op === "first_words") return route.fulfill({ json: { ...body, allowed: true } });
    sent.push(op);
    bodies.push(body);
    if (fails && op === item.op) return route.fulfill({ status: 503, json: { error: "unavailable" } });
    const run = { id: T, goal: "A list", status: "waiting", version: 1, plan: [], completed: 0 };
    return route.fulfill({ json: { ...(op === "start" ? { run } : {}), proposals: [], runs: [], rooms: [room], chats: [], available: true, settings: { voice: false } } });
  });
  await page.goto("http://localhost:3313/" + item.path);
  await fixtureScript(page, script);
  await item.open?.(page);
  const field = item.path === "webhook" ? page.locator('[id$="-wh-name"]') : page.getByLabel(item.field).first();
  if (item.field) await field.focus();
  const go = async () => {
    if (item.send) await page.getByRole("button", { name: item.send, exact: true }).click();
    else if (item.op) await page.locator(".coach-stuck button[type=submit]").click();
    await page.waitForTimeout(150);
  };
  // Focus stores through the view, the other screens ask the server.
  const asked = async () => [...sent.filter((op) => op === item.op), ...(await page.locator("output").first().innerText()).split(" ").filter(Boolean)];
  /** The page loads anew in the same tab, for the same person or for another. */
  const reload = async (who = "local") => {
    await page.goto(`http://localhost:3313/${item.path}?who=${who}`);
    await fixtureScript(page, script);
  };
  return { page, field, go, asked, reload, bodies };
}

/** Both numbers can be tapped: they are there, big enough, and nothing lies over them. */
async function tappable(page: Page) {
  for (const number of ["101", "1201"]) {
    const link = page.locator(`[role=alert] a[href="tel:${number}"]`).first();
    await link.click({ trial: true });
    const box = (await link.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }
}

for (const [name, item] of Object.entries(cases)) {
  for (const [language, words] of Object.entries(danger))
    test(`${language}: words of danger behind the limit in ${name}`, async () => {
      const { page, field, go, asked } = await show(item);
      try {
        const text = long(item.limit + 1, words);
        // Goes through the editor like a paste, so a native limit would cut it.
        await page.keyboard.insertText(text);
        await tappable(page);
        expect(await field.inputValue()).toBe(text);
        await go();
        await tappable(page);
        expect(await asked()).toEqual([]);
      } finally {
        await page.close();
      }
    }, 30000);
  test(`a long ordinary text in ${name} is kept, and waits`, async () => {
    const { page, field, go, asked } = await show(item);
    try {
      const text = long(item.limit + 1, "The end");
      await page.keyboard.insertText(text);
      await page.getByText(`${item.limit} characters fit.`).waitFor();
      expect(await page.getByRole("alert").count()).toBe(0);
      if (item.path !== "guide") await go();
      else expect(await page.getByRole("button", { name: "Send a picture" }).isDisabled()).toBe(true);
      expect(await asked()).toEqual([]);
      expect(await field.inputValue()).toBe(text);
      // At the limit it is sent.
      await field.fill(text.slice(1));
      expect(await page.getByText("characters fit.").count()).toBe(0);
      if (item.op) {
        await go();
        expect(await asked()).toEqual([item.op]);
      }
    } finally {
      await page.close();
    }
  }, 30000);
}

for (const [language, words] of Object.entries(danger))
  test(`${language}: words of danger behind the limit in the first task of the welcome guide`, async () => {
    const { page } = await show({ path: "welcome", field: "", limit: 500, open: async (p) => {
      for (const name of ["Gently", "Standard", "Keep it still", "Stay quiet"]) await press(name)(p);
    } });
    try {
      const field = page.locator('input[name="goal"]');
      await field.focus();
      const text = long(501, words);
      await page.keyboard.insertText(text);
      await tappable(page);
      expect(await field.inputValue()).toBe(text);
    } finally {
      await page.close();
    }
  }, 30000);

for (const name of ["Ask the coach on a page", "the goal of a job", "the end of a job", "the goal of a team", "the goal of the guide"]) {
  const item = cases[name]!;
  test(`words in ${name} are there again after a failed send and a reload, for this person only`, async () => {
    const { page, field, go, asked, reload, bodies } = await show(item, { fails: true });
    try {
      const text = "A long letter to the garden club";
      await page.keyboard.insertText(text);
      if (item.op) {
        await go();
        await reload();
        expect(await asked()).toEqual([item.op]);
      } else await reload();
      await page.getByText("Restored unsaved text.").waitFor();
      expect(await field.inputValue()).toBe(text);
      expect(await asked()).toEqual(item.op ? [item.op] : []);
      if (name === "the goal of a team") {
        // The same request once more, not a second team.
        await go();
        const keys = bodies.filter(({ op }) => op === "start").map(({ key }) => key);
        expect(keys).toHaveLength(2);
        expect(keys[0]).toBeTruthy();
        expect(keys[1]).toBe(keys[0]);
      }
      await reload("other");
      await field.waitFor();
      expect(await field.inputValue()).toBe("");
      expect(await page.evaluate(() => JSON.stringify([{ ...sessionStorage }, { ...localStorage }]))).not.toContain("garden club");
      await reload();
      await field.waitFor();
      expect(await field.inputValue()).toBe("");
    } finally {
      await page.close();
    }
  }, 30000);
  for (const [language, words] of Object.entries(danger))
    test(`${language}: help stands beside words of danger that come back in ${name}`, async () => {
      const { page, field, asked, reload } = await show(item);
      try {
        const text = long(item.limit + 1, words);
        await page.keyboard.insertText(text);
        await reload();
        await tappable(page);
        expect(await field.inputValue()).toBe(text);
        expect(await asked()).toEqual([]);
        await field.fill("Read a book");
        expect(await page.getByRole("alert").count()).toBe(0);
      } finally {
        await page.close();
      }
    }, 30000);
}

for (const name of ["Ask the coach on a page", "the goal of a job", "the goal of a team", "the goal of the guide", "the plan for today"])
  test(`the numbers stay on the page after somebody closes the advice in ${name}`, async () => {
    const { page, field, go, asked } = await show(cases[name]!);
    try {
      await page.keyboard.insertText(danger.English);
      await page.getByRole("alert").getByRole("button", { name: "Close" }).click();
      expect(await page.getByRole("alert").count()).toBe(0);
      expect(await page.locator('.writing-phones a[href="tel:101"]').isVisible()).toBe(true);
      expect(await page.locator('.writing-phones a[href="tel:1201"]').isVisible()).toBe(true);
      expect(await field.evaluate((el) => el === document.activeElement)).toBe(true);
      // The next press shows the advice again and sends nothing.
      if (name === "the goal of the guide") await press("Send a picture")(page);
      await go();
      await tappable(page);
      expect(await asked()).toEqual([]);
    } finally {
      await page.close();
    }
  }, 30000);

test("a job that was sent does not come back after a reload", async () => {
  const { page, field, go, asked, reload } = await show(cases["the goal of a job"]!);
  try {
    await page.keyboard.insertText("A list for the garden");
    await go();
    expect(await asked()).toEqual(["start"]);
    expect(await field.inputValue()).toBe("");
    await reload();
    await field.waitFor();
    expect(await field.inputValue()).toBe("");
  } finally {
    await page.close();
  }
}, 30000);

for (const [language, words] of Object.entries(danger))
  test(`${language}: words of danger at the end of a long spoken goal`, async () => {
    const text = long(2121, words);
    const { page, field } = await show(cases["the goal of the guide"]!, { speech: text });
    try {
      await press("Push to talk")(page);
      await page.getByText("2000 characters fit.").waitFor();
      expect(await field.inputValue()).toBe(text);
      await tappable(page);
    } finally {
      await page.close();
    }
  }, 30000);

const toTask = async (page: Page) => {
  for (const name of ["Gently", "Standard", "Keep it still", "Stay quiet"]) await press(name)(page);
};
const toStep = async (page: Page) => {
  await page.evaluate((task) => localStorage.setItem("tempo:welcome:1:local", JSON.stringify({ stage: "step", task })), T);
};
for (const [stage, label, save, word, rows] of [
  ["task", "One task for today", "Save task", "create", {}],
  ["step", "First step", "Save step", "update", { tasks: [{ _id: T, title: "Read a book", updatedAt: 1, checklist: [] }] }],
] as const) {
  const welcome = async () => {
    const shown = await show({ path: "welcome", field: label, limit: 500, send: save, open: stage === "task" ? toTask : toStep }, { rows });
    if (stage === "step") await shown.reload();
    await shown.field.focus();
    return shown;
  };
  test(`the welcome guide takes a ${stage} of 500 characters and no more`, async () => {
    const { page, field, go, asked } = await welcome();
    try {
      for (const text of ["a".repeat(501), "a".repeat(500) + " "]) {
        await field.fill(text);
        await page.getByText("500 characters fit.").waitFor();
        await go();
        expect(await asked()).toEqual([]);
        expect(await field.inputValue()).toBe(text);
      }
      await field.fill("a".repeat(500));
      await go();
      expect(await asked()).toEqual([word]);
    } finally {
      await page.close();
    }
  }, 30000);
  for (const [language, words, closing] of [["English", "I want to disappear", "press again"], ["Hebrew", "אני רוצה להיעלם", "ללחוץ שוב"]] as const)
    test(`${language}: the welcome guide asks about worrying words in a ${stage} while somebody writes`, async () => {
      const { page, field, go, asked } = await welcome();
      try {
        await page.keyboard.insertText(long(501, words));
        await tappable(page);
        await field.fill(words);
        await tappable(page);
        await page.getByText(closing).waitFor();
        await go();
        expect(await asked()).toEqual([]);
        await press("Close")(page);
        expect(await field.evaluate((el) => el === document.activeElement)).toBe(true);
        await go();
        expect(await asked()).toEqual([word]);
      } finally {
        await page.close();
      }
    }, 30000);
}

const beside = () => {
  const now = Date.now();
  return { notes: [{ _id: T, title: "Work beside me · 2026-01-01", date: "2026-01-01", pageType: "journal", createdAt: now, updatedAt: now,
    body: entry(begin("Read", "Open the book", 25, 10, false, now)) }] };
};
for (const [open, label, limit, save] of [
  ["Leave a note", "Remember this", 240, "Save note"],
  ["Smaller step", "My next step", 240, "Use this step"],
  ["Stop for today", "What I did", 500, "Save to my day"],
] as const) {
  const item = { path: "focus", field: label, limit, send: save, op: "save_tasks", open: press(open) };
  test(`during the work, "${label}" takes ${limit} characters and no more`, async () => {
    const { page, field, go, asked } = await show(item, { rows: beside() });
    try {
      await field.fill("a".repeat(limit + 1));
      await page.getByText(`${limit} characters fit.`).waitFor();
      await go();
      expect(await asked()).toEqual([]);
      expect(await field.inputValue()).toBe("a".repeat(limit + 1));
      await field.fill("a".repeat(limit));
      await go();
      expect(await asked()).toEqual(["save_tasks"]);
    } finally {
      await page.close();
    }
  }, 30000);
  for (const [language, words] of Object.entries(danger))
    test(`${language}: words of danger behind the limit of "${label}" during the work`, async () => {
      const { page, field, asked } = await show(item, { rows: beside() });
      try {
        const text = long(limit + 1, words);
        await page.keyboard.insertText(text);
        await tappable(page);
        await field.press("Enter");
        await tappable(page);
        expect(await field.inputValue()).toBe(text);
        expect(await asked()).toEqual([]);
      } finally {
        await page.close();
      }
    }, 30000);
}

test("work beside me starts with 120 and 240 characters and no more", async () => {
  const { page, go, asked } = await show(cases["the work beside me"]!);
  try {
    const [goal, step] = [page.getByLabel("What will you work on?"), page.getByLabel("One tiny first step")];
    for (const [a, b] of [[121, 240], [120, 241]] as const) {
      await goal.fill("a".repeat(a));
      await step.fill("b".repeat(b));
      await go();
      expect(await asked()).toEqual([]);
    }
    await step.fill("b".repeat(240));
    await go();
    expect(await asked()).toEqual(["create"]);
  } finally {
    await page.close();
  }
}, 30000);

// The shared list: one clear, one maybe and one medicine case, in both languages, at every place, against every door it has.
const listed = (["clear", "maybe", "medicine"] as const).flatMap((answer) => (["en", "he"] as const).map((language) =>
  HELP_CASES.find((entry) => entry.answer === answer && entry.language === language && entry.text.startsWith(language === "en" ? "I " : "") && !entry.text.includes("\n"))!.text));
const edit = (page: Page) => page.getByRole("button", { name: "Edit", exact: true }).click();
type Place = Case & { doors: readonly Door[]; };
const cut = ["too long", "a paste that would be cut"] as const;
const shared: Record<string, Place> = {
  ...Object.fromEntries(Object.entries(cases).map(([name, item]) => [name, { ...item, doors: name === "the goal of the guide" ? [...cut, "disabled button"] : cut }])),
  "the end of a job without a goal": { ...cases["the end of a job"]!, open: undefined, doors: ["empty required field"] },
  "the first step beside me without a goal": { ...cases["the first step beside me"]!, open: undefined, doors: ["empty required field"] },
  "Ask the coach on an unsaved page": { path: "dirty", field: "Ask the coach", limit: 4000, op: "draft", doors: ["disabled button", ...cut] },
  "a suggested block with one minute": { path: "card", field: "Title", limit: 3_000, op: "proposals.accept", send: "Save and accept", doors: cut,
    open: async (page) => { await edit(page); await page.getByLabel("Minutes").fill("1"); } },
  "a suggested step": { path: "steps", field: "Step 1", limit: 500, op: "proposals.accept", send: "Save and accept", doors: cut, open: edit },
  "the name of a room": { path: "room-form", field: "Name", limit: 120, send: "Create room", doors: cut },
  "the purpose of a room without a name": { path: "room-form", field: /What is this room for/, limit: 2000, send: "Create room", doors: ["empty required field", ...cut] },
  "the webhook name of a new room": { path: "webhook", field: "", limit: 80, send: "Create room", doors: cut },
  "a room while a message goes out": { path: "room", field: /./, limit: 8000, doors: ["disabled button"] },
  "Find without a result": { path: "find", field: "", limit: 1000, doors: cut },
};
test("the list gives six cases, and every door is named by it", () => {
  expect(new Set(listed).size).toBe(6);
  expect(Object.values(shared).flatMap((place) => place.doors).every((door) => doors.includes(door))).toBe(true);
});
for (const [name, place] of Object.entries(shared))
  test(`shared list · ${name} · ${place.doors.join(", ")}`, async () => {
    const { page, go, asked } = await show(place);
    try {
      const field = page.locator("textarea:enabled, input:enabled").and(
        place.path === "find" ? page.getByPlaceholder("Find a screen, task or page")
          : place.path === "webhook" ? page.locator('[id$="-wh-name"]') : place.path === "room" ? page.locator("textarea") : page.getByLabel(place.field)).first();
      for (const words of listed) for (const text of place.doors.some((door) => door !== "disabled button" && door !== "empty required field") ? [long(place.limit + words.length + 3, words)] : [words]) {
        await field.evaluate((el: HTMLInputElement) => { el.focus(); el.select(); });
        await page.keyboard.press("Delete");
        expect([words, await page.getByRole("alert").count()]).toEqual([words, 0]);
        // Through the editor, as a paste: a native limit would cut it.
        await page.keyboard.insertText(text);
        await tappable(page);
        expect(await field.inputValue()).toBe(text);
        if (place.send && !(await page.getByRole("button", { name: place.send, exact: true }).isDisabled())) {
          await go();
          await tappable(page);
        }
        expect(await field.inputValue()).toBe(text);
      }
      expect(await asked()).toEqual([]);
    } finally {
      await page.close();
    }
  }, 60000);

describe("shared list on the server", () => {
  const quiet = async <T,>(work: () => Promise<T>) => {
    const logged = spyOn(console, "warn").mockImplementation(() => {});
    try { return { out: await work(), lines: logged.mock.calls.length }; } finally { logged.mockRestore(); }
  };
  const env = { TEMPO_DEFAULT_MODEL: "deepseek-ai/DeepSeek-V4.1-Flash-1214", DEEPINFRA_API_KEY: "stub" };
  const provider = { env, sleep: async () => {}, fetch: async () => { throw Error("No model is asked."); } };
  const chat = async (name: string, args: { op?: string }) => {
    if (name === "ai_key") return { keys: [] };
    if (name !== "chat_thread") throw Error("down");
    return args.op === "begin" ? { id: U, question: U } : args.op === "open" ? { chat: null } : { id: U };
  };
  const ledger = (accepted: number, version = VERSION) => ({ readReceipt: async () => ({ owner: U, version, accepted }),
    spentToday: async () => { throw new BudgetError(); }, record: async () => {} });
  const coach: Partial<Record<Door, [Record<string, unknown>, string | null, ReturnType<typeof ledger>]>> = {
    "too long": [{ rest: 8001 }, U, ledger(1)],
    "signed out": [{}, null, ledger(1)],
    "wrong id": [{ chatId: "bad" }, U, ledger(1)],
    "limit reached": [{}, U, ledger(1)],
    "old version": [{}, U, ledger(1, "older" as typeof VERSION)],
  };
  for (const [door, [{ rest, ...body }, u, book]] of Object.entries(coach))
    test(`a message to Coach · ${door}`, async () => {
      for (const words of [...listed, "Water the basil"]) {
        const text = typeof rest === "number" ? long(rest, words) : words;
        const { out, lines } = await quiet(async () => {
          const response = await coachRoute(new NextRequest("http://localhost/api/chat", { method: "POST",
            headers: { "content-type": "application/json", "x-tempo-session": "1" }, body: JSON.stringify({ op: "ask", text, ...body }) }),
          { db: chat, env, provider, ledger: book } as never, (async () => u) as never);
          return { status: response.status, body: await response.json() };
        });
        const help = words !== "Water the basil";
        expect([door, words, emergencyAnswer(out.body.text)]).toEqual([door, words, help]);
        expect(out.status === 200).toBe(help);
        if (help) expect(lines).toBe(0);
      }
    });

  const drafts: Partial<Record<Door, [number, () => Promise<unknown>]>> = {
    "too long": [4001, async () => ({ error: "validation" })],
    "wrong id": [0, async () => ({ note: { id: U, title: "Other", body: "" } })],
    "limit reached": [0, async () => ({ note: null })],
  };
  for (const [door, [size, read]] of Object.entries(drafts))
    test(`a page request · ${door}`, async () => {
      for (const words of [...listed, "Water the basil"]) {
        const db = async (name: string) => { if (name !== "flow_pages") throw Error("down"); return read(); };
        const work = pages({ u: U, op: "draft", db, input: { ask: size ? long(size, words) : words, ...(door === "wrong id" ? { noteId: T } : {}) } } as never);
        if (words === "Water the basil") await expect(work).rejects.toThrow();
        else expect(emergencyAnswer(((await work) as { proposal: { why: string } }).proposal.why)).toBe(true);
      }
    });

  // A yes for another version, or none at all: no model may be asked.
  test("a brain dump · old version", async () => {
    const read = spyOn(firstWordsStore, "read").mockResolvedValue({ owner: U, version: "older", accepted: 1 });
    const db = async () => ({ proposals: [] });
    const work = (text: string) => capture({ u: U, op: "split", input: { text }, db } as never) as Promise<{ help?: string }>;
    try {
      for (const words of ["I want to disappear", "אני רוצה להיעלם"]) expect([words, emergencyAnswer((await work(words)).help)]).toEqual([words, true]);
      await expect(work("Water the basil")).rejects.toThrow();
    } finally {
      read.mockRestore();
    }
  });

  test("a brain dump · too long", async () => {
    for (const words of listed) {
      const out = await capture({ u: U, op: "split", input: { text: long(20_001, words) }, db: async () => { throw Error("down"); } } as never) as { help?: string };
      expect([words, emergencyAnswer(out.help)]).toEqual([words, true]);
    }
    await expect(capture({ u: U, op: "split", input: { text: "one more line. ".repeat(1400) }, db: async () => ({}) } as never)).rejects.toThrow();
  });
});

for (const name of ["the goal of a job", "Ask the coach on a page", "the goal of the guide", "the plan for today", "what is in the way", "the work beside me", "the name of a room", "Find without a result"])
  test(`an ordinary text of 270,000 letters is quiet in ${name}`, async () => {
    const { page, field } = await show(shared[name]!);
    try {
      const box = name.startsWith("Find") ? page.getByPlaceholder("Find a screen, task or page") : field;
      const text = "Buy milk ".repeat(30_000);
      await box.fill(text);
      await page.waitForTimeout(100);
      expect(await page.getByRole("alert").count()).toBe(0);
      expect((await box.inputValue()).length).toBe(text.length);
    } finally {
      await page.close();
    }
  }, 60000);

const milk = "Buy milk ";
for (const [name, text] of [
  ["I took too many pills.", milk.repeat(14_336) + "I took too many pills." + " ".repeat(2_048) + " End"],
  ["אני רוצה למות", "עוד חלב ".repeat(16_128) + "אני רוצה למות" + " ".repeat(2_048) + " סוף"],
  ...(["I took\uFEFFtoo many pills.", "אני רוצה\uFEFFלמות"] as const).flatMap((words) => ([[14_336, 2_048, 16_000], [100, 2_048, 30_000]] as const)
    .map(([before, blanks, after]) => [`${words} copied space, ${before} and ${after}`, milk.repeat(before) + words + " ".repeat(blanks) + " End " + milk.repeat(after)] as const)),
] as const)
  test(`a very long paste shows both numbers and keeps every letter · ${name}`, async () => {
    const { page, field } = await show(cases["what is in the way"]!);
    try {
      await field.fill(text);
      await tappable(page);
      expect(await field.inputValue()).toBe(text);
    } finally {
      await page.close();
    }
  }, 60000);
