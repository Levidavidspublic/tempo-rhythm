import { expect, test } from "bun:test";
import {
  type Book,
  type Store,
  tempo,
  keepLocal,
  localRows,
  mergeBooks,
  separate,
  step,
  version,
} from "../../apps/web/lib/parts/offline/queue";
import { full, message, unavailable } from "../../apps/web/lib/parts/offline/vault";

import { offline } from "../../apps/web/lib/server/ops/parts/offline";
import { observeIdentity } from "../../apps/web/lib/parts/offline/shell";

function example(): Book {
  const row = { id: "one", kind: "task", words: "Tea", status: "todo", changed: 0 } as const;
  const next = { ...row, words: "Cup", before: version(row), token: "a" };
  return {
    owner: "a",
    drafts: {},
    rows: [row],
    queue: [next, { ...next, words: "Bowl", before: version(next), token: "b" }],
  };
}
function store(send: Store["send"]): Store {
  return { send, read: async () => example() };
}
test("a lost response retries the same token before sending the next", async () => {
  const book = example();
  const sent: string[] = [];
  const remote = store(async (owner, item) => {
    expect(owner).toBe(book.owner);
    sent.push(item.token);
    if (sent.length === 1) throw Error("offline");
    return { saved: true };
  });
  await expect(step(book, remote)).rejects.toThrow("offline");
  expect(localRows(book)[0]?.words).toBe("Bowl");
  const done = await step(await step(book, remote), remote);
  expect(done.queue).toHaveLength(0);
  expect(sent).toEqual(["a", "a", "b"]);
});
test("a dispute stops replay and keeps both titles and dependent edits", async () => {
  const book = example();
  const conflict = await step(
    book,
    store(async () => ({ conflict: { words: "Plate", status: "done" } }))
  );
  expect(
    await step(
      conflict,
      store(async () => {
        throw Error();
      })
    )
  ).toBe(conflict);
  const split = separate(conflict);
  expect(
    localRows(split)
      .map((row) => row.words)
      .sort()
  ).toEqual(["Bowl", "Plate"]);
  expect(split.queue[0]?.before).toBeUndefined();
  expect(split.queue[1]?.id).toBe(split.queue[0]?.id);
});
test("a deleted task stays deleted when saving a copy", () => {
  const copy = separate({ ...example(), conflict: null });
  expect(localRows(copy).some((row) => row.id === "one")).toBe(false);
});
test("storage errors give a recovery step", () => {
  expect(message(new DOMException("", "QuotaExceededError"))).toBe(full);
  expect(message(new DOMException("", "SecurityError"))).toBe(unavailable);
});
test("choosing this edit saves the other title before replacing it", () => {
  const book = keepLocal({ ...example(), conflict: { words: "Plate", status: "done" } });
  expect(book.queue.map((row) => row.words)).toEqual(["Plate", "Cup", "Bowl"]);
  expect(book.queue[0]?.before).toBeUndefined();
  expect(book.queue[1]?.before?.words).toEqual("Plate");
  expect(book.queue[1]?.id).toBe("one");
});

test("tick and undo existing titles, but never accept new crisis words", async () => {
  const words = "Write essay on suicide prevention";
  const send = async (input: object) =>
    offline({
      op: "save",
      u: "a",
      input: { version: 1, owner: "a", kind: "task", words, ...input },
      db: async () => ({ saved: true }),
    });
  await expect(send({})).rejects.toMatchObject({ code: "validation" });
  await expect(send({ before: { words: "Tea" } })).rejects.toMatchObject({ code: "validation" });
  await expect(send({ kind: "journal", before: { words } })).rejects.toMatchObject({
    code: "validation",
  });
  for (const status of ["todo", "done"])
    expect(
      await send({ status, before: { words, status: status === "todo" ? "done" : "todo" } })
    ).toEqual({ saved: true });
});

test("permanent refusals stay visible across refresh and allow the next save", async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = Object.assign(
      async () => Response.json({ error: "validation" }, { status: 400 }),
      original
    );
    const book = await step(example(), tempo);
    expect(book.queue.map((item) => item.token)).toEqual(["b"]);
    const done = await step(
      book,
      store(async () => ({ saved: true }))
    );
    expect(done.queue).toHaveLength(0);
    expect(done).toMatchObject({ refused: [example().queue[0]] });
  } finally {
    globalThis.fetch = original;
  }
});

test("merge concurrent drafts and queued saves without resurrecting sent tokens", () => {
  const base = example();
  const remote = {
    ...base,
    drafts: { Today: "Tea", Journal: "First" },
    queue: base.queue.slice(1),
  };
  const local = {
    ...base,
    drafts: { Journal: "Second" },
    queue: [...base.queue, { ...base.queue[0]!, token: "c" }],
  };
  const saved = mergeBooks(base, local, remote);
  expect(saved.drafts).toEqual({ Today: "Tea", Journal: "Second" });
  expect(saved.otherDrafts).toContain("First");
  expect(saved.queue.map((item) => item.token)).toEqual(["b", "c"]);
  const sent = { ...base, queue: base.queue.slice(1) };
  expect(mergeBooks(base, sent, saved).queue).toEqual(saved.queue);
});

test("identity outages are distinct from an access denial and still fail closed", async () => {
  for (const status of [200, 401, 403, 429, 500, 502, 503]) {
    const response = new Response(null, { status });
    const check = observeIdentity(Object.assign(async () => response, fetch));
    expect(await check.observe("https://example.invalid")).toBe(response);
    expect(check.failed()).toBe(status === 429 || status >= 500);
  }
  const offline = observeIdentity(Object.assign(async () => Promise.reject(Error("down")), fetch));
  await expect(offline.observe("https://example.invalid")).rejects.toThrow("down");
  expect(offline.failed()).toBe(true);
});

test("undoing a rename asks SQL to verify the original edit receipt", async () => {
  const request = {
    version: 1, owner: "a", kind: "task", words: "Read about suicide prevention",
    before: { words: "Read the chapter", status: "todo" }, undoOf: "edit",
  };
  const ops: unknown[] = [];
  await offline({
    op: "save", u: "a", input: request,
    db: async (_, args) => {
      ops.push(args.op);
      return { saved: true };
    },
  });
  expect(ops).toEqual(["restore"]);
});

test("a refused displaced copy never authorizes the overwrite", async () => {
  const conflict = { words: "Write essay on suicide prevention there", status: "todo" } as const;
  const book = keepLocal({ ...example(), conflict });
  const sent: string[] = [];
  const remote = store(async (_, item) => {
    sent.push(item.words);
    return { refused: true };
  });
  remote.read = async () => ({ owner: book.owner, rows: [{ ...book.rows[0]!, ...conflict }] });
  const stopped = await step(book, remote);
  await step(stopped, remote);
  expect(sent).toEqual([conflict.words]);
  expect(stopped.conflict).toEqual(conflict);
  expect(stopped.queue.map((item) => item.words)).toEqual(["Cup", "Bowl"]);
});

test("copying existing words requires SQL verification and a confirmed save", async () => {
  const conflict = { words: "Write essay on suicide prevention there", status: "done" } as const;
  const book = keepLocal({ ...example(), conflict });
  const calls: unknown[] = [];
  const remote = store(async (owner, item) => {
    await offline({
      op: "save",
      u: owner,
      input: { ...item, version: 1, owner },
      db: async (_, args) => {
        calls.push(args.op);
        return { saved: true };
      },
    });
    return { saved: true };
  });
  expect(book.queue[0]?.copyFrom).toBe("one");
  const saved = await step(await step(book, remote), remote);
  expect(calls).toEqual(["copy", "save"]);
  expect(saved.rows.map((row) => row.words)).toEqual(["Cup", conflict.words]);
});

test("a refused copy in a pre-upgrade queue reopens the dispute across tabs", async () => {
  const conflict = { words: "Other", status: "todo" } as const;
  const book = keepLocal({ ...example(), conflict });
  delete book.queue[0]!.copyFrom;
  const remote = store(async () => ({ refused: true }));
  remote.read = async () => ({ owner: book.owner, rows: [{ ...book.rows[0]!, ...conflict }] });
  const stopped = await step(book, remote);
  const disk = mergeBooks(book, stopped, book);
  expect(disk.conflict).toEqual(conflict);
  expect(disk.queue[0]?.words).toBe("Cup");
  expect(keepLocal(disk).queue[0]?.copyFrom).toBe("one");
});

for (const current of [
  { words: "Saucer", status: "todo" },
  { words: "Plate", status: "done" },
  null,
] as const) {
  test(`refused copy refreshes ${current?.words ?? "removal"} ${current?.status ?? ""} before replay`, async () => {
    const book = keepLocal({ ...example(), conflict: { words: "Plate", status: "todo" } });
    book.queue.push({ kind: "journal", id: "two", token: "c", words: "Reflection", changed: 1 });
    const sent: string[] = [];
    const remote: Store = {
      read: async () => ({
        owner: book.owner,
        rows: current ? [{ ...book.rows[0]!, ...current }] : [],
      }),
      send: async (_, item) => {
        sent.push(item.words);
        return sent.length === 1 ? { refused: true } : { saved: true };
      },
    };
    const stopped = mergeBooks(book, await step(book, remote), book);
    expect(stopped.conflict).toEqual(current);
    expect(await step(stopped, remote)).toBe(stopped);
    expect(sent).toEqual(["Plate"]);
    let pending = current ? keepLocal(stopped) : separate(stopped);
    if (current) expect(pending.queue[1]?.before).toEqual(current);
    else expect(pending.queue[0]?.id).not.toBe("one");
    while (pending.queue.length) pending = await step(pending, remote);
    expect(sent).toEqual(["Plate", ...(current ? [current.words] : []), "Cup", "Bowl", "Reflection"]);
  });
}

test("a failed refresh or switched owner cannot release a pending overwrite", async () => {
  const book = keepLocal({ ...example(), conflict: { words: "Plate", status: "todo" } });
  const remote = store(async () => ({ refused: true }));
  remote.read = async () => { throw Error("offline"); };
  await expect(step(book, remote)).rejects.toThrow("offline");
  remote.read = async () => ({ owner: "b", rows: [] });
  await expect(step(book, remote)).rejects.toThrow("Sign in");
  expect(book.queue[0]?.copyFrom).toBe("one");
});
