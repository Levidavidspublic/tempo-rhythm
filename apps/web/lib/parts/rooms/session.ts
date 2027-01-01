import { selection, type EarlierPort } from "./earlier";
import type { NeedsYouItem } from "../../rooms/needs-you";
import { expire } from "./door";
import { RoomNotice, type Book, check } from "./policy";
import { type State, type Command, empty, submit, stop } from "./state";

export type Snapshot = { body: State | null; revision: number };
export type View = {
  state: State;
  revision: number;
  book: Book;
  existing: NeedsYouItem[];
  reply?: string;
  unavailable?: boolean;
};
export type Store = (
  person: string,
  revision: number | null,
  body: State | null
) => Promise<Snapshot & { conflict?: boolean }>;
export async function session(
  store: Store,
  person: string,
  confirmed: Book | null,
  cmd: Command,
  now = Date.now(),
  port?: EarlierPort
) {
  const book = confirmed ?? { plan: 0, accounts: [] };
  const stopping = cmd.op === "stopAll" || cmd.op === "stop";
  for (let attempt = 0; attempt < 3; attempt++) {
    const snapshot = await store(person, null, null);
    const before = snapshot.body ?? empty();
    if (cmd.op !== "read" && !stopping)
      check(snapshot.revision === cmd.revision, "This changed. Look again.");
    const state = structuredClone(before);
    expire(state, now);
    if (
      !stopping &&
      confirmed &&
      book.plan !== 50 &&
      state.jobs.some((j) => j.status === "Working")
    )
      stop(state, now);
    const next: State & { reply?: string } =
      cmd.op === "read"
        ? state
        : submit(
            state,
            cmd,
            book,
            person,
            now,
            cmd.op === "import" && port ? await selection(port, cmd) : undefined
          );
    const reply = next.reply;
    delete next.reply;
    let revision = snapshot.revision;
    if (JSON.stringify(next) !== JSON.stringify(before)) {
      const saved = await store(person, revision, next);
      if (saved.conflict) {
        if (stopping) continue;
        throw new RoomNotice(cmd.op === "yes" ? "Already answered" : "This changed. Look again.");
      }
      revision = saved.revision;
    }
    return { state: next, reply, revision, book, owner: person };
  }
  throw new RoomNotice("Check this before you try again.");
}
