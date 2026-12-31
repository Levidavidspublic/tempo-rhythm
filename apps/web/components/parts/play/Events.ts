import { createElement, useEffect, useState } from "react";
import { useFlow } from "../../flow/ui";
import { bands, rests, workDay } from "@/lib/quiet";
import { calendar } from "@/lib/insforge/flow/dates";
import { useQuiet } from "@/lib/quiet-store";
import type { Book } from "@/lib/parts/play/book";
import { request } from "@/lib/parts/play/client";
import { hidden, hint } from "@/lib/parts/play/device";
import { award, type Life, reconcile, trail } from "@/lib/parts/play/trail";
import TodayLink from "./TodayLink";

// Only confirmed rows can earn a stamp. The saved rows themselves are the
// retry source after a reload. Never persist a second copy of someone's tasks.
export function earned(book: Book, life: Life): Book {
  const { day, date } = life;
  const { away, stop } = trail(book, day);
  if (away || stop) return book;

  const tasks = life.tasks
    .filter(t => date(t.completedAt ?? t.updatedAt) === day)
    .map(t => t.status === "todo" && t.checklist?.some(s => s.completed)
      ? { ...t, status: "in_progress" as const } : t);
  const next = reconcile(book, {
    ...life, tasks,
    checks: life.checks.filter(c => date(c.checkedAt) === day),
    focus: life.focus.filter(f => date(f.startedAtMs) === day),
  });
  // Reconciliation also tracks the current checkmarks for the album. Today
  // only appends new facts, so an undo cannot take a stamp or its words away.
  let result = book;
  for (const stamp of next.stamps.slice(book.stamps.length)) {
    if (stamp.day === day && stamp.kind !== "rest") result = award(result, stamp);
  }
  return result;
}

export async function collect(uid: string, life: Life, ready: () => boolean, send = request) {
  for (let attempt = 0; attempt < 2 && ready(); attempt++) {
    try {
      const { data, version } = await send({ op: "read" }, uid);
      if (!ready()) return;
      const next = earned(data, life);
      if (next === data) return data;
      return (await send({ op: "save", version, data: next }, uid)).data;
    } catch (error) {
      // A competing save or a lost response needs a fresh version and choices.
      if (error instanceof Error && error.message === "access") return;
    }
  }
}

function helping() {
  return !!document.querySelector('a[href="tel:101"], a[href="tel:1201"], dialog[data-start][open], [data-welcome] dialog[open]');
}

export default function Events() {
  const flow = useFlow();
  const { uid, rows, day, mock, failure } = flow;
  const { settings, ready } = useQuiet(flow);
  const [link, show] = useState(false);
  const zone = flow.cal.timeZone;
  useEffect(() => {
    const cal = calendar(zone);
    let live = true;
    let sequence = 0;
    if (mock || failure || !ready || rests(settings, day, cal)) {
      show(false);
      return;
    }
    const life: Life = {
      day, date: ms => workDay(cal, ms, settings.edge),
      tasks: rows.tasks, habits: rows.habits, checks: rows.habit_check_ins, focus: rows.focus_blocks ?? [],
    };
    function paused() {
      const now = Date.now();
      return document.hidden || hidden() || helping() ||
        !!rows.coach_settings?.some(row => (row.panicUntil ?? 0) > now) ||
        bands(settings.rules, now, now + 1, "Suggestions").length > 0;
    }
    let resting = paused();
    function refresh() {
      const current = ++sequence;
      resting = paused();
      show(false);
      if (resting) return;
      const active = () => live && current === sequence && !paused();
      void collect(uid, life, active).then(book => {
        if (!active() || !book) return;
        const { away, stop } = trail(book, day);
        hint(uid, book.settings.on && book.settings.today);
        show(book.settings.today && !away && !stop);
      });
    }
    const observer = new MutationObserver(() => {
      if (paused() !== resting) refresh();
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["open", "href"] });
    const events = ["online", "focus", "storage", "tempo:quiet-page"];
    for (const name of events) window.addEventListener(name, refresh);
    document.addEventListener("visibilitychange", refresh);
    refresh();
    return () => {
      live = false;
      observer.disconnect();
      document.removeEventListener("visibilitychange", refresh);
      for (const name of events) window.removeEventListener(name, refresh);
    };
  }, [uid, day, rows, zone, settings, ready, mock, failure]);
  return link ? createElement(TodayLink) : null;
}
