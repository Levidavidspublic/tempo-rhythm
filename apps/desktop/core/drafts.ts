import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { atomicWrite } from "./store";

export type Owner = { server: string; user: string };
type Draft = Owner & { text: string; id: string; pending: boolean };
type Codec = { encryptString(text: string): Buffer; decryptString(data: Buffer): string };
export function same(a: Owner, b: Owner) {
  return a.server === b.server && a.user === b.user;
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
  read(owner: Owner) {
    return this.all().find((row) => same(row, owner)) ?? null;
  }
  private put(owner: Owner, next: Draft | null) {
    const rows = this.all().filter((row) => !same(row, owner));
    if (next) rows.push(next);
    atomicWrite(this.path, this.codec.encryptString(JSON.stringify(rows)));
  }
  edit(owner: Owner, text: string) {
    if (this.read(owner)?.pending) throw new Error("Waiting for confirmation");
    this.put(owner, text ? { ...owner, text, id: randomUUID(), pending: false } : null);
  }
  queue(owner: Owner) {
    const row = this.read(owner);
    if (!row?.text.trim()) throw new Error("Empty note");
    if (!row.pending) {
      row.pending = true;
      this.put(owner, row);
    }
    return row;
  }
  confirm(owner: Owner, id: string, result: unknown) {
    const row = this.read(owner);
    if (
      !row?.pending ||
      row.id !== id ||
      !result ||
      typeof result !== "object" ||
      !("saved" in result) ||
      result.saved !== true ||
      !("noteId" in result) ||
      result.noteId !== id
    )
      return false;
    this.put(owner, null);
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
