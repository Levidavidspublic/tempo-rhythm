"use client";

import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Briefcase,
  CalendarDays,
  CheckCheck,
  Coffee,
  Flag,
  FolderOpen,
  ListChecks,
  MessageCircle,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { type CardId, catalogue, presets } from "@/lib/dash/catalogue";
import { choose, initial, move, parseLayout, snapshot } from "@/lib/dash/layout";
import { open, todayLists } from "@/lib/today/order";
import { callFlow } from "@/lib/insforge/flow/operations";
import { Button, Select, To, useFlow, type View } from "../flow/ui";

const icons = {
  today: ListChecks,
  time: CalendarDays,
  habits: CheckCheck,
  energy: Coffee,
  study: BookOpen,
  projects: FolderOpen,
  priority: Flag,
  jobs: Briefcase,
  review: MessageCircle,
};
const options = Object.fromEntries(Object.entries(presets).map(([id, p]) => [id, p.label]));
type Job = { goal: string; status: string };

function lines(id: CardId, { rows, day, cal, focus }: View, jobs: Job[], opened: number) {
  const tasks = rows.tasks.filter(open);
  switch (id) {
    case "today": {
      const { three, fresh, rest } = todayLists({
        tasks: rows.tasks,
        day,
        cal,
        opened,
        top: rows.day_plans.find((plan) => plan.localDate === day)?.topTaskIds ?? [],
        focus: focus && !focus.stopped ? focus.taskId : null,
      });
      return [...three, ...fresh, ...rest].filter(open).map((task) => task.title);
    }
    case "priority":
      return tasks.filter((t) => t.priority === "high").map((t) => t.title);
    case "energy":
      return tasks.filter((t) => t.energy === "low").map((t) => t.title);
    case "time":
      return rows.time_blocks
        .filter((b) => b.localDate === day && b.status === "planned")
        .sort((a, b) => a.startMinute - b.startMinute)
        .map((b) => cal.time(b.startsAtMs) + " · " + b.title);
    case "study":
      return rows.flow_items.filter((item) => item.kind === "card").map((item) => item.title);
    case "projects":
      return rows.notes.filter((n) => n.pageType === "project").map((n) => n.title);
    case "habits": {
      const checked = new Set(
        rows.habit_check_ins.filter((c) => c.localDate === day).map((c) => c.habitId)
      );
      return rows.habits.map((h) => h.name + (checked.has(h._id) ? " · Done today" : ""));
    }
    case "review":
      return jobs.filter((j) => j.status === "waiting").map((j) => j.goal);
    case "jobs":
      return jobs
        .filter((j) => j.status !== "waiting" && j.status !== "stopped")
        .map(
          (j) =>
            j.goal +
            " · " +
            (j.status === "done" ? "Draft ready" : j.status === "paused" ? "Paused" : "Working")
        );
  }
}

function useJobs(enabled: boolean) {
  const { client, uid, mock } = useFlow();
  const [jobs, set] = useState<Job[] | "loading" | "error">("loading");
  useEffect(() => {
    if (!enabled || mock) return;
    let active = true;
    set("loading");
    async function read() {
      const { runs } = await callFlow<{ runs: Job[] }>("jobs", "list");
      const account = await client.account();
      if (account.user.id !== uid || account.access?.status !== "approved" || !Array.isArray(runs))
        throw Error();
      if (active) set(runs);
    }
    void read().catch(() => {
      if (active) set("error");
    });
    return () => {
      active = false;
    };
  }, [enabled, client, uid, mock]);
  return mock ? [] : jobs;
}

export function Dashboard() {
  const { account, uid, mock } = useFlow();
  if (!uid || account?.user.id !== uid || account.access?.status !== "approved") {
    return <p>Sign in with an approved account to open your dashboard.</p>;
  }
  return <Board key={mock ? "practice" : uid} />;
}

function Board() {
  const view = useFlow();
  const { mock, uid } = view;
  const [opened] = useState(Date.now);
  const [layout, set] = useState(initial);
  const [phase, change] = useState<"opening" | "ready" | "saving" | "saved" | "error">("opening");
  const [reloadKey, retry] = useState(0);
  const [message, announce] = useState("");
  const focus = useRef<string | null>(null);
  const jobs = useJobs(layout.cards.some((id) => id === "jobs" || id === "review"));
  useEffect(() => {
    if (reloadKey > 0) announce("");
    let active = true;
    async function read() {
      const current = mock
        ? initial
        : parseLayout(await callFlow("dash", "read", { expected: uid }));
      if (!current) throw Error();
      if (active) {
        set(current);
        change("ready");
      }
    }
    void read().catch(() => {
      if (active) change("error");
    });
    return () => {
      active = false;
    };
  }, [mock, uid, reloadKey]);
  useLayoutEffect(() => {
    if (phase === "saved" && focus.current) document.getElementById(focus.current)?.focus();
    if (phase !== "saving") focus.current = null;
  });
  async function save(next: typeof initial, moved = "") {
    if (phase === "saving") return;
    change("saving");
    try {
      const saved = mock
        ? next
        : parseLayout(await callFlow("dash", "save", { expected: uid, ...snapshot(next) }));
      if (!saved) throw Error();
      set(saved);
      announce(moved);
      change("saved");
    } catch {
      change("error");
    }
  }
  function shift(index: number, step: 1 | -1) {
    const id = layout.cards[index];
    const next = index + step;
    focus.current =
      "dash-" +
      id +
      (next === 0 || (step === 1 && next < layout.cards.length - 1) ? "-down" : "-up");
    void save(
      move(layout, index, step),
      catalogue[id].title + " moved to position " + (next + 1) + " of " + layout.cards.length + "."
    );
  }
  if (phase === "error")
    return (
      <div role="alert">
        <p>Check the saved layout before trying again.</p>
        <Button
          onClick={() => {
            change("opening");
            retry((n) => n + 1);
          }}
        >
          Reload layout
        </Button>
      </div>
    );
  if (phase === "opening") return <output>Opening your dashboard…</output>;
  return (
    <fieldset disabled={phase === "saving"} aria-label="Dashboard layout">
      <div className="line">
        <Select
          label="Layout"
          items={options}
          value={layout.preset}
          onChange={(event) => {
            void save(choose(layout, event.target.value));
          }}
        />
        <output className="quiet">
          {mock
            ? "Practice changes last while this page is open."
            : phase === "saving"
              ? "Saving…"
              : phase === "saved"
                ? "Saved to your account."
                : "Choose a layout. Move cards with the arrows."}
        </output>
      </div>
      <output className="sr-only">{message}</output>
      <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))]">
        {layout.cards.map((id, index) => {
          const card = catalogue[id];
          const Icon = icons[id];
          const agent = id === "review" || id === "jobs";
          const items = lines(id, view, Array.isArray(jobs) ? jobs : [], opened);
          const hint =
            agent && view.mock
              ? "Jobs are off in practice."
              : agent && jobs === "loading"
                ? "Checking jobs…"
                : agent && jobs === "error"
                  ? "Open Jobs to try again."
                  : card.empty;
          return (
            <Card key={id} role="group" aria-labelledby={"dash-" + id}>
              <CardHeader>
                <div className="flex items-center gap-3">
                  <Icon aria-hidden="true" />
                  <h2 id={"dash-" + id}>{card.title}</h2>
                </div>
              </CardHeader>
              <CardContent className="flex-auto">
                {items.length ? (
                  <ul className="divide-y divide-border">
                    {items.slice(0, 3).map((text, i) => (
                      <li className="py-2" dir="auto" key={i}>
                        {text}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>{hint}</p>
                )}
                {items.length > 3 && (
                  <p className="quiet">
                    {items.length - 3} more
                    {id === "today" ? (items.length === 4 ? " task" : " tasks") : ""}
                  </p>
                )}
              </CardContent>
              <CardFooter className="flex-wrap gap-1">
                {(!agent || !view.mock) && (
                  <To className="link" screen={card.screen}>
                    {card.action}
                  </To>
                )}
                <div className="flex ms-auto">
                  {index > 0 && (
                    <Button
                      id={"dash-" + id + "-up"}
                      className="quiet-button"
                      aria-label={"Move " + card.title + " up"}
                      title="Move up"
                      onClick={() => shift(index, -1)}
                    >
                      <ArrowUp aria-hidden="true" />
                    </Button>
                  )}
                  {index < layout.cards.length - 1 && (
                    <Button
                      id={"dash-" + id + "-down"}
                      className="quiet-button"
                      aria-label={"Move " + card.title + " down"}
                      title="Move down"
                      onClick={() => shift(index, 1)}
                    >
                      <ArrowDown aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </CardFooter>
            </Card>
          );
        })}
      </div>
    </fieldset>
  );
}
