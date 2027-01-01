import { createHash } from "node:crypto";
import { fail } from "../../../insforge/flow/contract";
import type { RequestCard } from "../../../parts/agent-yes/request";
import { inbox } from "../../../parts/rooms/door";
import { type Book, RoomNotice } from "../../../parts/rooms/policy";
import { session, type Store } from "../../../parts/rooms/session";
import { submit } from "../../../parts/rooms/state";

type Decision = { id: string; stamp: string; yes: boolean; edit?: string };

/** Use the Inbox's own expiry, permissions and revision. Only the entries
 * already on a handoff go in its preview, never the rest of either room. */
export async function handoffs(store: Store, uid: string, book: Book, answer?: Decision): Promise<RequestCard[]> {
  const now = Date.now();
  const { state, revision } = await session(store, uid, book, { op: "read" }, now);
  const items: RequestCard[] = [];
  for (const item of inbox(state)) {
    const card = state.cards.find(c => c.id === item.id);
    if (!card || card.status !== "Waiting for your yes") continue;
    const from = state.rooms.find(r => r.id === card.from);
    const to = state.rooms.find(r => r.id === card.to);
    if (!from || !to || from.sealed || to.sealed || from.archived || to.archived) continue;
    const stamp = createHash("sha256").update(JSON.stringify([uid, revision, card])).digest("hex");
    if (answer) {
      if (answer.id !== card.id || answer.stamp !== stamp) continue;
      const base = { room: card.from, id: card.id };
      try {
        const updated = answer.edit !== undefined
          ? submit(state, { ...base, op: "revise", goal: answer.edit }, book, uid, now)
          : state;
        // A revision can also refresh the attachments or the account. Those
        // changes need another look before anything can go to the other room.
        const revised = updated.cards.find(c => c.id === card.id);
        if (!revised || JSON.stringify({ ...revised, goal: card.goal }) !== JSON.stringify(card)) return fail("stale");
        const next = submit(updated, {
          ...base, op: answer.yes ? "yes" : "no", items: card.items.map(entry => entry.id),
        }, book, uid, now);
        const saved = await store(uid, revision, next);
        if (saved.conflict || saved.revision !== revision + 1) return fail("stale");
        return [];
      } catch (error) {
        if (error instanceof RoomNotice) return fail("stale");
        throw error;
      }
    }
    items.push({
      id: card.id, kind: "handoff", stamp, who: "@" + card.asker + " · " + from.title,
      target: "@" + card.agent + " · " + to.title, what: "Send a task",
      words: card.goal, limit: 240, cents: card.price,
      detail: [card.why, card.back, ...card.items.map(entry => entry.text), card.account, card.model].join("\n"),
      since: new Date(card.at).toISOString(), until: new Date(card.at + 72 * 3600000).toISOString(),
    });
  }
  if (answer) return fail("stale");
  return items;
}
