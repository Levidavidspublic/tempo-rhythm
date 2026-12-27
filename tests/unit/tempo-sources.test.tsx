// Contract P07: uploads. TXT and MD become chunks; images are kept "not read yet"; PDF and Word are
// "not supported yet"; over 10 MB and wrong types are refused with a plain message and nothing stored.
// The fake `source_store` below follows insforge/migrations/20261221040000_tempo-sources.sql;
// the real SQL is proved separately on local PGlite (see docs/status/tempo-prototype-20261221.md).
import { describe, expect, test } from "bun:test";
import type { NextRequest } from "next/server";
import { CoachThread } from "../../apps/web/components/chat/CoachThread";
import { UniversalChatView } from "../../apps/web/components/chat/UniversalChat";
import { LocaleProvider } from "../../apps/web/components/providers/LocaleProvider";
import { CHUNK_MAX_CHARS, chunkText } from "../../apps/web/lib/sources/chunk";
import { cleanName, extractSource, MAX_UPLOAD_BYTES } from "../../apps/web/lib/sources/extract";
import { sourcesUploadRoute, uploadOp } from "../../apps/web/lib/server/ops/sources";
import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";

const A = "00000000-0000-4000-8000-00000000000a";
const CHAT = "00000000-0000-4000-8000-0000000000c1";
const enc = (s: string) => new TextEncoder().encode(s);

const THREE_PARAGRAPHS = [
  "# Morning plan",
  "",
  "Start with a glass of water and one small task. Keep the phone in another room for the first hour.",
  "",
  "After that, check the calendar and pick the three things that matter most today. Write them down.",
  "",
  "In the afternoon, take a ten minute walk before the hardest task. Then work in two short blocks.",
].join("\n");

function fakeDb() {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const db = async (name: string, args: Record<string, unknown>) => {
    calls.push({ name, args });
    if (name !== "source_store") throw new Error(`unexpected ${name}`);
    const a = args.a as { chunks: string[] };
    return { id: "00000000-0000-4000-8000-0000000000f1", chunks: a.chunks.length };
  };
  return { db, calls };
}

function uploadRequest(file: File, headers: Record<string, string> = { "x-tempo-session": "1" }) {
  const form = new FormData();
  form.append("file", file);
  form.append("chatId", CHAT);
  return new Request("http://localhost/api/sources/upload", {
    method: "POST",
    headers,
    body: form,
  }) as unknown as NextRequest;
}

describe("P07 chunking", () => {
  test("a 3-paragraph Markdown file becomes 3 chunks in order", () => {
    const chunks = chunkText(THREE_PARAGRAPHS);
    expect(chunks.length).toBe(3);
    expect(chunks[0]).toStartWith("# Morning plan\nStart with a glass of water");
    expect(chunks[1]).toStartWith("After that, check the calendar");
    expect(chunks[2]).toEndWith("Then work in two short blocks.");
  });

  test("a long paragraph is split under the size limit, nothing lost", () => {
    const sentence = "This is one plain sentence about the plan for today. ";
    const long = sentence.repeat(80).trim();
    const chunks = chunkText(long);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(CHUNK_MAX_CHARS);
    expect(chunks.join(" ").replace(/\s+/g, " ")).toBe(long.replace(/\s+/g, " "));
  });

  test("empty text gives no chunks; Windows line ends work", () => {
    expect(chunkText("  \n\n  ")).toEqual([]);
    expect(chunkText(THREE_PARAGRAPHS.replace(/\n/g, "\r\n")).length).toBe(3);
  });
});

describe("P07 file checks", () => {
  test("Markdown and text are read; images are kept as not read yet", () => {
    const md = extractSource("notes.md", 20, enc("# Hi\n\nSome text here."));
    expect(md).toMatchObject({ ok: true, kind: "markdown", status: "ready" });
    const txt = extractSource("list.TXT", 5, enc("\uFEFFmilk"));
    expect(txt).toMatchObject({ ok: true, kind: "text", text: "milk" });
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    expect(extractSource("photo.png", png.length, png)).toMatchObject({
      ok: true,
      kind: "image",
      status: "not_read",
      text: "",
    });
  });

  test("an 11 MB file is refused with a plain message", () => {
    const out = extractSource("big.md", 11 * 1024 * 1024, enc("x"));
    expect(out).toEqual({ ok: false, code: "too_big", message: "This file is too big. The limit is 10 MB." });
  });

  test("a wrong type is refused: .exe, a renamed file posing as an image, binary text", () => {
    expect(extractSource("setup.exe", 3, enc("MZx"))).toMatchObject({ ok: false, code: "bad_type" });
    expect(extractSource("fake.png", 4, enc("text"))).toMatchObject({ ok: false, code: "bad_type" });
    expect(extractSource("bin.md", 3, new Uint8Array([65, 0, 66]))).toMatchObject({
      ok: false,
      code: "bad_text",
    });
  });

  test("PDF and Word say not supported yet", () => {
    for (const name of ["paper.pdf", "letter.docx"]) {
      const out = extractSource(name, 4, enc("%PDF"));
      expect(out).toMatchObject({ ok: false, code: "not_supported" });
      if (!out.ok) expect(out.message).toContain("not supported yet");
    }
  });

  test("file names lose folders and control characters", () => {
    expect(cleanName("C:\\Users\\me\\notes.md")).toBe("notes.md");
    expect(cleanName("../../etc/a\u0000b.md")).toBe("ab.md");
  });
});

describe("P07 upload op and route", () => {
  test("a Markdown upload stores chunks, not the raw file", async () => {
    const { db, calls } = fakeDb();
    const out = await uploadOp(
      A,
      { name: "plan.md", size: THREE_PARAGRAPHS.length, type: "text/markdown", bytes: enc(THREE_PARAGRAPHS) },
      CHAT,
      db
    );
    expect(out).toEqual({
      source: { id: "00000000-0000-4000-8000-0000000000f1", name: "plan.md", kind: "markdown", status: "ready", chunks: 3 },
    });
    expect(calls.length).toBe(1);
    const a = calls[0].args.a as Record<string, unknown>;
    expect(calls[0].args.u).toBe(A);
    expect(calls[0].args.op).toBe("add");
    expect(Object.keys(a).sort()).toEqual(["chunks", "conversation_id", "kind", "mime", "name", "size", "status"]);
    expect(a.conversation_id).toBe(CHAT);
    expect((a.chunks as string[]).length).toBe(3);
  });

  test("route: an 11 MB file is refused with 413 and a plain message; nothing stored", async () => {
    const { db, calls } = fakeDb();
    const big = new File([new Uint8Array(11 * 1024 * 1024)], "big.md", { type: "text/markdown" });
    const res = await sourcesUploadRoute(uploadRequest(big), db, async () => A);
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: "This file is too big. The limit is 10 MB.", code: "too_big" });
    expect(calls.length).toBe(0);
  });

  test("route: a wrong type is refused with 415; nothing stored", async () => {
    const { db, calls } = fakeDb();
    const exe = new File([enc("MZ")], "setup.exe", { type: "application/octet-stream" });
    const res = await sourcesUploadRoute(uploadRequest(exe), db, async () => A);
    expect(res.status).toBe(415);
    expect(((await res.json()) as { code: string }).code).toBe("bad_type");
    expect(calls.length).toBe(0);
  });

  test("route: a 3-paragraph .md is stored as 3 chunks for the signed-in user", async () => {
    const { db, calls } = fakeDb();
    const md = new File([enc(THREE_PARAGRAPHS)], "plan.md", { type: "text/markdown" });
    const res = await sourcesUploadRoute(uploadRequest(md), db, async () => A);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { source: { chunks: number } }).source.chunks).toBe(3);
    expect(calls[0].args.u).toBe(A);
  });

  test("route: no session header or signed out gives 403 and reads nothing", async () => {
    const { db, calls } = fakeDb();
    const md = new File([enc("hello there")], "a.md");
    expect((await sourcesUploadRoute(uploadRequest(md, {}), db, async () => A)).status).toBe(403);
    expect((await sourcesUploadRoute(uploadRequest(md), db, async () => null)).status).toBe(403);
    expect(calls.length).toBe(0);
    expect(MAX_UPLOAD_BYTES).toBe(10 * 1024 * 1024);
  });
});

describe("P07 upload chip", () => {
  const noop = () => {};
  const render = (props: Record<string, unknown>) =>
    renderToStaticMarkup(
      createElement(
        LocaleProvider,
        null,
        createElement(UniversalChatView, {
          models: [{ id: "tempo-default", label: "", byok: false }],
          model: "tempo-default",
          intensity: "fast",
          turns: [],
          input: "",
          busy: false,
          error: null,
          onModel: noop,
          onIntensity: noop,
          onInput: noop,
          onSend: noop,
          ...props,
        })
      )
    );

  function expectPicker(html: string) {
    const input = html.match(/<input\b[^>]*\btype="file"[^>]*>/g);
    expect(input).toHaveLength(1);
    expect(input?.[0]).toContain("hidden");
    expect(input?.[0]).toContain('accept=".txt,.md,.markdown,.png,.jpg,.jpeg,.gif,.webp"');
    expect(html).toContain("Add a file");
  }

  test("Universal Chat offers only supported file types when uploads are enabled", () => {
    expectPicker(render({ onUpload: noop }));
  });

  test("Coach offers only supported file types outside practice", () => {
    const html = renderToStaticMarkup(
      createElement(
        LocaleProvider,
        null,
        createElement(CoachThread, {
          coach: {
            storageKey: "test",
            mock: false,
            text: "",
            write: noop,
            panel: "add",
            show: noop,
            toggle: noop,
            tools: () => null,
            starters: () => null,
            storageError: false,
          },
          history: null,
          stopForHelp: () => false,
          onNew: noop,
          phase: "",
          announcement: "",
          limited: false,
          failureCode: "",
          stop: noop,
          models: [{ id: "tempo-default", label: "", byok: false }],
          model: "tempo-default",
          intensity: "fast",
          turns: [],
          input: "",
          busy: false,
          error: null,
          onModel: noop,
          onIntensity: noop,
          onInput: noop,
          onSend: noop,
          onUpload: noop,
        })
      )
    );
    expect(html).toContain('aria-label="Choose a file"');
    expectPicker(html);
  });

  test("shows the Add a file button and a chip per file", () => {
    const html = render({
      onUpload: noop,
      uploads: [
        { id: "s1", name: "plan.md", status: "ready", chunks: 3 },
        { id: "s2", name: "photo.png", status: "not_read", chunks: 0 },
      ],
    });
    expect(html).toContain('data-component="AddFile"');
    expect(html).toContain("Add a file");
    expect(html).toContain('aria-label="Files in this chat"');
    expect(html).toContain("plan.md");
    expect(html).toContain("ready");
    expect(html).toContain("photo.png");
    expect(html).toContain("not read yet");
    expect(html).toContain('type="file"');
    expect(html).not.toContain('tabindex="-1"');
  });

  test("no upload handler: no button and no chips (older screens unchanged)", () => {
    const html = render({});
    expect(html).not.toContain('data-component="AddFile"');
    expect(html).not.toContain('data-component="UploadChips"');
  });
});
