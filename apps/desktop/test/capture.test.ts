import { spawnSync } from "node:child_process";
import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Drafts } from "../core/drafts";
import { expectOnlyThisPersonCanRead } from "./private-file";

function notesDir() {
  if (process.platform === "win32") return mkdtempSync(join(tmpdir(), "tempo-notes-"));
  mkdirSync(join(import.meta.dir, "../.local-tests"), { recursive: true });
  return mkdtempSync(join(import.meta.dir, "../.local-tests/notes-"));
}

const server = "http://127.0.0.1:3171";
const codec = {
  encryptString: (s: string) => Buffer.from(s),
  decryptString: (b: Buffer) => b.toString(),
};
test("offline words survive restart, retries and only matching confirmation releases them", () => {
  const dir = notesDir();
  const restart = () => new Drafts(dir, codec);
  const a = { server, user: "one" };
  const words = "First line\nSecond line";
  // Run the writer in a separate process. Only the profile survives its exit.
  const writer = spawnSync(
    process.execPath,
    [
      "-e",
      `
    import { Drafts } from "./core/drafts";
    const store = new Drafts(process.argv[1], {
      encryptString: s => Buffer.from(s), decryptString: b => b.toString()
    });
    const owner = {server:"http://127.0.0.1:3171",user:"one"};
    store.edit(owner, "First line\\nSecond line");
    store.queue(owner);
  `,
      dir,
    ],
    { cwd: join(import.meta.dir, ".."), env: {} }
  );
  expect(writer.status).toBe(0);
  expect(restart().read(a)?.pending).toBe(true);
  const pending = restart().queue(a);
  expect(restart().read(a)).toEqual({ ...pending, text: words, pending: true });
  expect(restart().read({ ...a, user: "two" })).toBeNull();
  expect(restart().read({ ...a, server: "http://localhost:3171" })).toBeNull();
  expect(restart().confirm(a, pending.id, { saved: true, noteId: "other" })).toBe(false);
  expect(restart().queue(a).id).toBe(pending.id);
  expect(restart().confirm(a, pending.id, { saved: true, noteId: pending.id })).toBe(true);
  expect(restart().read(a)).toBeNull();
  expectOnlyThisPersonCanRead(join(dir, "drafts"));
});

test("a background refusal cannot replace or be overwritten by a newer edit", () => {
  const root = join(import.meta.dir, "../.local-tests");
  mkdirSync(root, { recursive: true });
  const drafts = new Drafts(mkdtempSync(join(root, "refusal-")), codec);
  const owner = { server, user: "one" };
  drafts.edit(owner, "first");
  const first = drafts.queue(owner);
  drafts.setAside(owner);
  drafts.edit(owner, "second");
  drafts.refuse(owner, first.id);
  expect(drafts.read(owner)?.text).toBe("second");
  drafts.edit(owner, "");
  drafts.edit(owner, "third");
  const third = drafts.queue(owner);
  drafts.confirm(owner, third.id, { saved: true, noteId: third.id });
  expect(drafts.read(owner)).toMatchObject({ text: "first", pending: false, refused: true });
});

test("each held box has one editor and one eligible account across restarts", () => {
  const dir = notesDir();
  const first = new Drafts(dir, codec);
  const a = {server, user: "a"};
  const b = {server, user: "b"};
  const boxA = {server, user: "", box: "1", heldFor: a.user};
  const boxB = {server, user: "", box: "2", heldFor: b.user};
  first.edit(boxA, "unfinished");
  expect(first.read(boxB)).toBeNull();
  first.edit(boxB, "ready");
  const note = first.queue(boxB);
  const reopened = new Drafts(dir, codec);
  expect(reopened.read(boxA)?.text).toBe("unfinished");
  expect(reopened.read({server, user: ""})).toBeNull();
  expect(reopened.pending(a)).toBeUndefined();
  expect(reopened.pending(b)).toBeUndefined();
  reopened.answer(a, note.id, true);
  expect(reopened.pending(a)).toBeUndefined();
  expect(reopened.offer(b)).toBe(note.id);
  reopened.answer(b, note.id, true);
  expect(reopened.pending(b)).toMatchObject({id: note.id, text: "ready"});
  expect(reopened.confirm(a, note.id, {saved:true, noteId:note.id})).toBe(false);
  expect(reopened.pending(b)?.text).toBe("ready");
  expect(reopened.read(boxA)?.text).toBe("unfinished");
});
