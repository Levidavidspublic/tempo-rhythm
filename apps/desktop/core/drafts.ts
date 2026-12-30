import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { atomicWrite } from "./store";

export type Owner = { server: string; user: string; box?: string; heldFor?: string };
type Draft = Owner & {
  text: string;
  id: string;
  pending: boolean;
  background?: boolean;
  refused?: boolean;
  declined?: string[];
};
type Codec = { encryptString(text: string): Buffer; decryptString(data: Buffer): string };
export function same(a: Owner, b: Owner) {
  return a.server === b.server && a.user === b.user && a.box === b.box && a.heldFor === b.heldFor;
}

// A queued note is immutable. The same attempt ID can safely be retried after a lost reply.
export class Drafts {
  private path: string;
  constructor(
    dir: string,
    private codec: Codec
  ) {
    this.path = join(dir, "drafts");
  }
  private all(): Draft[] {
    if (!existsSync(this.path)) return [];
    return JSON.parse(this.codec.decryptString(readFileSync(this.path)));
  }
  private write(rows: Draft[]) {
    atomicWrite(this.path, this.codec.encryptString(JSON.stringify(rows)));
  }
  read(owner: Owner) {
    return this.all().find((row) => same(row, owner) && !row.background) ?? null;
  }
  // Bring a refused note back only on an explicit editor transition. Ordinary
  // typing, including clearing a field, must never overwrite a queued sibling.
  private promote(rows: Draft[], owner: Owner) {
    if (rows.some((row) => same(row, owner) && !row.background)) return;
    const next = rows.find((row) => same(row, owner) && !row.pending);
    if (next) next.background = false;
  }
  pending(owner: Owner) {
    return this.all().find((row) => same(row, owner) && row.pending);
  }
  setAside(owner: Owner) {
    const rows = this.all();
    const row = rows.find((item) => same(item, owner) && item.pending && !item.background);
    if (!row) return;
    row.background = true;
    this.promote(rows, owner);
    this.write(rows);
  }
  edit(owner: Owner, text: string) {
    const current = this.read(owner);
    if (current?.pending) throw new Error("Waiting for confirmation");
    const rows = this.all().filter((row) => !same(row, owner) || row.id !== current?.id);
    if (text) rows.push({ ...owner, text, id: randomUUID(), pending: false });
    this.write(rows);
  }
  queue(owner: Owner) {
    const rows = this.all();
    const row = rows.find((item) => same(item, owner) && !item.background);
    if (!row?.text.trim()) throw new Error("Empty note");
    if (!row.pending) {
      row.pending = true;
      this.write(rows);
    }
    return row;
  }
  refuse(owner: Owner, id: string) {
    const rows = this.all();
    const row = rows.find((item) => same(item, owner) && item.pending && item.id === id);
    if (!row) return;
    row.pending = false;
    row.refused = true;
    this.promote(rows, owner);
    this.write(rows);
  }
  // An offer identifies one note, including notes from earlier profile formats.
  offer(owner: Owner) {
    if (!owner.user) return;
    return this.all().find(row => row.server === owner.server && !row.user &&
      (!row.heldFor || row.heldFor === owner.user) && !row.declined?.includes(owner.user))?.id;
  }
  answer(owner: Owner, id: string, accept: boolean) {
    if (!owner.user || !id || this.offer(owner) !== id) return;
    const rows = this.all();
    const row = rows.find(item => item.server === owner.server && !item.user && item.id === id);
    if (!row) return;
    if (!accept) {
      row.declined ??= [];
      row.declined.push(owner.user);
    } else {
      const current = rows.find(item => same(item, owner) && !item.background);
      if (current && !current.pending && !row.pending) {
        current.text += `\n\n${row.text}`;
        rows.splice(rows.indexOf(row), 1);
      } else {
        row.user = owner.user;
        delete row.box;
        delete row.heldFor;
        delete row.declined;
        row.background = !!current;
      }
    }
    this.write(rows);
  }
  confirm(owner: Owner, id: string, result: unknown) {
    if (
      !result ||
      typeof result !== "object" ||
      !("saved" in result) ||
      result.saved !== true ||
      !("noteId" in result) ||
      result.noteId !== id
    )
      return false;
    const rows = this.all();
    const index = rows.findIndex((row) => same(row, owner) && row.pending && row.id === id);
    if (index < 0) return false;
    rows.splice(index, 1);
    this.promote(rows, owner);
    this.write(rows);
    return true;
  }
}

export function pageRequest(row: Draft) {
  return {
    op: "from_template",
    title: "Quick capture",
    body: row.text,
    before: "",
    attemptId: row.id,
    dueAt: Date.now(),
  };
}
