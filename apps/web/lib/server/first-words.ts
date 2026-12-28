import { VERSION } from "../first-words";
import type { Input } from "./ops/connect";

async function receipt(u: string, op: "read" | "accept") {
  const { rpc } = await import("./ops/connect");
  return rpc("first_words", { u, op, v: VERSION });
}

export class NoticeRequired extends Error {
  constructor() {
    super("Review how AI works before you send this message.");
  }
}

export const firstWordsStore = {
  read: (u: string) => receipt(u, "read"),
  write: (u: string) => receipt(u, "accept"),
};

// A fresh database read per model request, including workers with no browser session.
export async function allowed(u: string, read = firstWordsStore.read) {
  if (!u) return false;
  const row = await read(u);
  return row.owner === u && row.version === VERSION && Number.isSafeInteger(row.accepted) && Number(row.accepted) > 0;
}

export async function firstWords(u: string, input: Input, accept: boolean) {
  // The client values only detect stale tabs. Never use them to choose the account or version.
  if (input.owner !== u || input.version !== VERSION) return { allowed: false, stale: true };
  return { allowed: await allowed(u, accept ? firstWordsStore.write : firstWordsStore.read), owner: u, version: VERSION };
}
