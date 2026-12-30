export type Kind = "task" | "journal" | "brain-dump" | "focus";
export type Version = { words: string; status: "todo" | "in_progress" | "done" };
export type Row = {
  id: string;
  kind: Kind;
  words: string;
  status?: Version["status"] | null;
  day?: string | null;
  changed: number;
};
export type Change = Row & { token: string; before?: Version; undoOf?: string; copyFrom?: string };
export type Snapshot = { owner: string; rows: Row[] };
export type Book = Snapshot & {
  queue: Change[];
  refused?: Change[];
  conflict?: Version | null;
  drafts: Record<string, string>;
  otherDrafts?: string[];
  started?: number;
};

// Apply just this tab's edits to the copy read under the device lock. In
// particular, a stale tab must never put an acknowledged token back in line.
export function mergeBooks(base: Book, local: Book, disk: Book): Book {
  if (base.owner !== disk.owner || local.owner !== disk.owner) throw Error(denied);
  const drafts = { ...disk.drafts };
  const otherDrafts = new Set(disk.otherDrafts);
  for (const key of new Set([...Object.keys(base.drafts), ...Object.keys(local.drafts)])) {
    const value = local.drafts[key];
    if (value === base.drafts[key]) continue;
    const other = disk.drafts[key];
    if (other && other !== base.drafts[key] && other !== value) {
      if (value === undefined) continue;
      otherDrafts.add(other);
    }
    if (value === undefined) delete drafts[key];
    else drafts[key] = value;
  }

  const known = new Set(base.queue.map((item) => item.token));
  const pending = new Set(disk.queue.map((item) => item.token));
  const added = local.queue.filter((item) => !known.has(item.token) && !pending.has(item.token));
  const sameHead = base.queue[0]?.token === disk.queue[0]?.token;
  const resolving = base.conflict !== undefined && local.conflict === undefined;
  const advancing = base.queue.length && base.queue[0]?.token !== local.queue[0]?.token;
  let queue = disk.queue;
  if (sameHead && resolving) {
    // Preserve the order of the split/copy and any later saves from other tabs.
    const extra = disk.queue.filter((item) => !known.has(item.token));
    queue = [...local.queue, ...extra];
  } else {
    if (sameHead && advancing) queue = queue.slice(1);
    queue = [...queue, ...added];
  }
  const refused = new Map(disk.refused?.map((item) => [item.token, item]));
  for (const item of local.refused ?? []) refused.set(item.token, item);
  return {
    ...disk,
    drafts,
    otherDrafts: [...otherDrafts],
    started: local.started === base.started ? disk.started : local.started,
    rows: local.rows !== base.rows && sameHead ? local.rows : disk.rows,
    conflict: sameHead && local.conflict !== base.conflict ? local.conflict : disk.conflict,
    refused: [...refused.values()],
    queue,
  };
}

export type Result = { refused: true } | { saved: true } | { conflict: Version | null };
export interface Store {
  read(): Promise<Snapshot>;
  send(owner: string, change: Change): Promise<Result>;
}
export function localRows(book: Book) {
  const rows = new Map(book.rows.map((row) => [row.id, row]));
  for (const change of book.queue) rows.set(change.id, change);
  return [...rows.values()].sort((a, b) => b.changed - a.changed);
}

export function version(row: Row): Version {
  return { words: row.words, status: row.status ?? "todo" };
}

// Freeze only the head. No subsequent change may pass a disputed or unacknowledged one.
export async function step(book: Book, store: Store): Promise<Book> {
  const first = book.queue[0];
  if (!first || book.conflict !== undefined) return book;
  const reply = await store.send(book.owner, first);
  if ("refused" in reply && reply.refused === true) {
    // Restore the choice instead of advancing to an unprotected overwrite.
    // Older encrypted queues have only the adjacent before image.
    const next = book.queue[1];
    if (
      first.copyFrom ||
      (first.kind === "task" && !first.before && next?.kind === "task" &&
        next.id !== first.id && next.before?.words === first.words &&
        next.before.status === first.status)
    ) {
      // The copy may have been refused because its source changed again.
      // Keep the pair pending until we can confirm this owner's current task.
      const snapshot = await store.read();
      if (snapshot.owner !== book.owner) throw Error(denied);
      const source = first.copyFrom ?? next!.id;
      const task = snapshot.rows.find((row) => row.kind === "task" && row.id === source);
      return { ...book, conflict: task ? version(task) : null, queue: book.queue.slice(1) };
    }
    return { ...book, refused: [...(book.refused ?? []), first], queue: book.queue.slice(1) };
  }
  if ("conflict" in reply) return { ...book, conflict: reply.conflict };
  if (!("saved" in reply) || reply.saved !== true) throw Error("unconfirmed");
  return {
    ...book,
    rows: [first, ...book.rows.filter((row) => row.id !== first.id)],
    queue: book.queue.slice(1),
  };
}

// A separate task preserves the other device's original, even after remote deletion.
// Retarget later local edits in place so their order and receipts stay stable.
export function separate(book: Book): Book {
  const first = book.queue[0];
  if (!first || book.conflict === undefined) return book;
  const id = crypto.randomUUID();
  const remote = book.conflict;
  const rows = book.rows.filter((row) => row.id !== first.id);
  if (remote) rows.push({ ...first, ...remote });
  return {
    ...book,
    rows,
    conflict: undefined,
    queue: book.queue.map((item, index) =>
      item.id === first.id ? { ...item, id, before: index ? item.before : undefined } : item
    ),
  };
}

// Let this edit keep the original ID. Save the displaced title first, even
// without the two-edits migration. An intervening change is checked again.
export function keepLocal(book: Book): Book {
  const first = book.queue[0];
  const remote = book.conflict;
  if (!remote || !first) return book;
  return {
    ...book,
    conflict: undefined,
    queue: [
      {
        ...first,
        ...remote,
        before: undefined,
        copyFrom: first.id,
        undoOf: undefined,
        id: crypto.randomUUID(),
        token: crypto.randomUUID(),
      },
      { ...first, before: remote },
      ...book.queue.slice(1),
    ],
  };
}

export const denied = "Sign in to Tempo again to open your saved words.";
export const outdated = "This copy of Tempo is old. Open Tempo online to update it.";
function call(input: { op: "save"; owner: string } & Change): Promise<Result>;
function call(input: { op: "read" }): Promise<Snapshot>;
async function call(input: { op: "save" | "read"; owner?: string }) {
  const response = await fetch("/offline/worker", {
    method: "POST",
    mode: "same-origin",
    redirect: "error",
    cache: "no-store",
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify({ ...input, version: 1 }),
    signal: AbortSignal.timeout(12000),
  });
  if ([401, 403].includes(response.status)) {
    localStorage.removeItem("tempo:offline:active");
    throw Error(denied);
  }
  if (input.op === "save" && [400, 409, 413, 422].includes(response.status))
    return { refused: true };
  if ([400, 404, 409].includes(response.status)) throw Error(outdated);
  if (!response.ok) throw Error("unavailable");
  return response.json();
}
export const tempo: Store = {
  read: () => call({ op: "read" }),
  send: (owner, change) => call({ ...change, owner, op: "save" }),
};
