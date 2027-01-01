import { useCallback, useEffect, useRef, useState } from "react";
import { type Book, denied, outdated, step, tempo } from "../../../lib/parts/offline/queue";
import { current, message, type Vault } from "../../../lib/parts/offline/vault";

export function useBook(vault: Vault, lock: () => void) {
  const [book, show] = useState(vault.book);
  const [notice, say] = useState("");
  const [writing, setWriting] = useState(false);
  const [online, connect] = useState(navigator.onLine);
  const live = useRef(true);
  const busy = useRef(false);
  const latest = useRef(book);
  const persisted = useRef(book);
  const writes = useRef(Promise.resolve(true));
  const persist = useCallback(
    (next: Book) => {
      latest.current = next;
      show(next);
      setWriting(true);
      writes.current = writes.current.then(async () => {
        try {
          const merged = await vault.save(next, persisted.current);
          // Later keystrokes may already be queued against the unmerged view.
          persisted.current = next;
          if (latest.current === next) {
            persisted.current = latest.current = merged;
            show(merged);
            setWriting(false);
            say("");
          }
          return true;
        } catch (e) {
          say(message(e));
          if (latest.current === next) setWriting(false);
          return false;
        }
      });
      return writes.current;
    },
    [vault]
  );

  const sync = useCallback(async () => {
    if (busy.current || !navigator.onLine || !live.current) return;
    busy.current = true;
    try {
      while (live.current && latest.current.conflict === undefined) {
        const first = latest.current;
        if (!(await writes.current) || !live.current) return;
        if (first !== latest.current) continue;
        if (current() !== first.owner) return lock();
        if (!first.queue.length) {
          const snapshot = await tempo.read();
          if (!live.current) return;
          if (snapshot.owner !== first.owner) return lock();
          if (latest.current.queue.length) continue;
          connect(true);
          if (JSON.stringify(snapshot.rows) !== JSON.stringify(first.rows))
            await persist({ ...latest.current, rows: snapshot.rows });
          if (latest.current.queue.length) continue;
          break;
        }
        const next = await step(first, tempo);
        if (!live.current) return;
        connect(true);
        // Typing and new saves may continue during the network round trip.
        const now = latest.current;
        if (now.queue[0]?.token !== first.queue[0]?.token || now.conflict !== undefined) continue;
        if (
          !(await persist({
            ...now,
            rows: next.rows,
            refused:
              next.refused === first.refused
                ? now.refused
                : [...(now.refused ?? []), first.queue[0]!],
            conflict: next.conflict,
            queue: next.queue.length < first.queue.length ? now.queue.slice(1) : now.queue,
          }))
        )
          return;
      }
    } catch (e) {
      connect(false);
      if (e instanceof Error && e.message === denied) lock();
      if (e instanceof Error && e.message === outdated) say(outdated);
    } finally {
      busy.current = false;
    }
  }, [lock, persist]);

  useEffect(() => {
    live.current = true;
    // After an offline navigation some browsers update onLine without
    // delivering the online event. Poll only the flag, never the network.
    let disconnected = !navigator.onLine;
    const watch = setInterval(() => {
      if (disconnected && navigator.onLine) void sync();
      disconnected = !navigator.onLine;
    }, 1500);
    const offline = () => connect(false);
    const interval = setInterval(sync, 30000);
    window.addEventListener("online", sync);
    window.addEventListener("offline", offline);
    void sync();
    return () => {
      live.current = false;
      clearInterval(interval);
      clearInterval(watch);
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", offline);
    };
  }, [sync]);
  useEffect(() => {
    if (writing || notice) {
      const warn = (event: BeforeUnloadEvent) => event.preventDefault();
      window.addEventListener("beforeunload", warn);
      return () => window.removeEventListener("beforeunload", warn);
    }
  }, [writing, notice]);
  return {
    book,
    lockWhenSaved: async () => {
      const pending = writes.current;
      if ((await pending) && pending === writes.current && live.current) lock();
    },
    writing,
    online,
    notice,
    persist,
    sync,
    save: (next: Book) =>
      persist(next).then((ok) => {
        if (ok) void sync();
      }),
  };
}
