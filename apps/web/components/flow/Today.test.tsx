import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { Tables } from "@/lib/insforge/flow/contract";
import { calendar } from "@/lib/insforge/flow/dates";
import { operations } from "@/lib/insforge/flow/operations";
import { practice } from "@/lib/insforge/flow/practice";
import { routes } from "./routes";
import { Today } from "./Today";
import { Context, type View } from "./ui";

function renderDay(titles: string[], focus?: View["focus"]) {
  const { client, account } = practice();
  const uid = account.user.id;
  const day = "2026-12-27";
  const rows = Object.fromEntries(
    [...routes.today.read, "user_preferences"].map((key) => [key, []])
  ) as unknown as Tables;
  rows.tasks = titles.map((title, index) => ({
    _id: String(index),
    title,
    doOn: day,
    status: "todo",
    priority: "medium",
    createdAt: index + 1,
    updatedAt: index + 1,
    checklist: [{ id: String(index), text: "Step " + index, completed: false }],
  }));
  const noop = () => {};
  const view: View = {
    ...operations(client, uid, noop),
    screen: "today", id: "", uid, account, client, rows, mock: true,
    readPlannedTasks: async () => rows.tasks,
    day, cal: calendar("UTC"), prefs: { locale: "en" },
    device: { plainMode: false, reducedMotion: true, largeText: false, readingMode: false },
    answers: {}, memoryReview: [], draft: "", connection: null, queue: [],
    focus, setFocus: noop, setMemoryReview: noop, answer: noop, run: noop, exit: noop,
    toggle: noop, go: noop, setDraft: noop, refreshAccount: async () => {},
    preferences: async () => {},
  };
  return renderToStaticMarkup(<Context.Provider value={view}><Today /></Context.Provider>);
}

test("Today keeps the coach, saved step and Start with the one open task", () => {
  const title = "לבדוק את התכנית ".repeat(15).trim();
  const html = renderDay([title, "Review notes", "Pack supplies", "Make tea"]);
  const first = html.split('data-task="0"')[1].split("</li>")[0];
  expect(first).toContain(`<bdi>${title}</bdi>`);
  expect(first).toContain('class="coach-says"');
  expect(first).toContain("Step 0");
  expect(first).toContain("day-start gap-3 px-4 py-3.5");
  expect(first).toContain("Start</button>");
  expect(html.match(/class="coach-says"/g)).toHaveLength(1);
  expect(html.match(/class="[^"]*\bday-start\b[^"]*"/g)).toHaveLength(1);
  expect(html).not.toContain("Step 1");
  expect(html).toContain("1 more");
  expect(html).toContain('aria-label="Your day"');
});

test("Today without tasks keeps Quick add and the day without a phantom step", () => {
  const html = renderDay([]);
  expect(html).toContain("Quick add");
  expect(html).toContain("Add task");
  expect(html).toContain("No plans yet.");
  expect(html).not.toContain("day-start");
  expect(html).not.toContain("Start</button>");
});

test("a stopped timer has to be settled before starting the suggested step", () => {
  const html = renderDay(["Plan"], {
    startedAt: 1, pausedAt: 2, pausedMs: 0, stopped: true, taskId: null, label: "Earlier",
  });
  expect(html).toContain("Open stopped timer");
  expect(html).not.toContain("Start</button>");
});
