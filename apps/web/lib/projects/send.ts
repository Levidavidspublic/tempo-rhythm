/** An open Quick add send, kept with the form draft for this account and tab. */

export type OpenSend = {
  id: string;
  title: string;
  doOn: string;
  projectId: string | null;
};

export type SavedRow = {
  id: string;
  title: string;
  doOn: string | null;
  projectId: string | null;
  updatedAt: number;
};

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const KEY = "tempo.projects.send.";

function tabStore(): Store | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}

function slot(uid: string, scope: string) {
  return `${KEY}${uid}.${scope}`;
}

export function readSend(uid: string, scope: string, store: Store | null = tabStore()): OpenSend | null {
  const raw = store?.getItem(slot(uid, scope));
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as OpenSend;
    if (!value?.id || typeof value.title !== "string" || typeof value.doOn !== "string") return null;
    return {
      id: value.id,
      title: value.title,
      doOn: value.doOn,
      projectId: value.projectId ?? null,
    };
  } catch {
    return null;
  }
}

export function writeSend(uid: string, scope: string, send: OpenSend, store: Store | null = tabStore()) {
  store?.setItem(slot(uid, scope), JSON.stringify(send));
}

export function clearSend(uid: string, scope: string, store: Store | null = tabStore()) {
  store?.removeItem(slot(uid, scope));
}

export function readDraftDay(uid: string, scope: string, store: Store | null = tabStore()) {
  return store?.getItem(`${slot(uid, scope)}.day`) ?? null;
}

export function writeDraftDay(uid: string, scope: string, day: string, store: Store | null = tabStore()) {
  store?.setItem(`${slot(uid, scope)}.day`, day);
}

export function clearDraftDay(uid: string, scope: string, store: Store | null = tabStore()) {
  store?.removeItem(`${slot(uid, scope)}.day`);
}

function sameSend(row: SavedRow, send: OpenSend) {
  return row.title === send.title && (row.doOn ?? "") === send.doOn && (row.projectId ?? null) === (send.projectId ?? null);
}

function sameForm(send: OpenSend, title: string, doOn: string, projectId: string | null) {
  return send.title === title && send.doOn === doOn && (send.projectId ?? null) === (projectId ?? null);
}

/** Look up the open send, then save, change, or report a clash. Never two rows for one press. */
export async function settleQuickAdd(opts: {
  send: OpenSend;
  title: string;
  doOn: string;
  projectId?: string | null;
  look: (id: string) => Promise<SavedRow | null>;
  create: (input: { id: string; title: string; doOn: string; projectId?: string | null }) => Promise<unknown>;
  save: (id: string, version: number, patch: { title?: string; doOn?: string | null }) => Promise<unknown>;
}): Promise<{ kind: "saved" | "changed" } | { kind: "conflict"; saved: SavedRow }> {
  const projectId = opts.projectId ?? null;
  const row = await opts.look(opts.send.id);
  if (!row) {
    await opts.create({ id: opts.send.id, title: opts.title, doOn: opts.doOn, projectId });
    return { kind: "saved" };
  }
  if (sameSend(row, opts.send) && sameForm(opts.send, opts.title, opts.doOn, projectId)) return { kind: "saved" };
  if (sameSend(row, opts.send)) {
    await opts.save(row.id, row.updatedAt, { title: opts.title, doOn: opts.doOn });
    return { kind: "changed" };
  }
  return { kind: "conflict", saved: row };
}
