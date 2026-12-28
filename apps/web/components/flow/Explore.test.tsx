import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { calendar } from "@/lib/insforge/flow/dates";
import { Explore } from "./Explore";
import { entries, label, rank } from "./shell/Directory";
import { searchItems } from "./shell/search";
import { Context, type View } from "./ui";

test("two letters find every permitted place, including the old menu names", () => {
  const member = entries(false, false);
  for (const key of member) expect(rank(key, label(key).slice(0, 2))).toBeGreaterThan(0);
  expect(rank("notes", " NO ")).toBeGreaterThan(0);
  expect(rank("notifications", "in")).toBeGreaterThan(0);
  expect(rank("tasks", "ta")).toBeGreaterThan(rank("marketplace", "ta"));
  expect(member).not.toContain("approvals");
  expect(entries(false, true)).toContain("approvals");
});

test("recent tasks and pages share one list, with description and page text matches", () => {
  const rows = {
    tasks: [{ _id: "a", title: "Take a walk", description: "Seaside", updatedAt: 1 }],
    notes: [{ _id: "b", title: "Packing", body: "Rain coat", updatedAt: 2 }],
    flow_items: [{ title: "Private card" }],
  } as unknown as View["rows"];
  const items = searchItems(rows);
  expect(items.map((r) => r.title)).toEqual(["Packing", "Take a walk"]);
  expect(items[0].matches(" RA ")).toBe(true);
  expect(items[1].matches("sea")).toBe(true);
  expect(items[1].matches("coat")).toBe(false);
});

test("empty lists explain the first step and modules use the shared checkbox", () => {
  const render = (screen: View["screen"]) => {
    const view = {
      screen, mock: true, id: "", device: {}, prefs: {}, day: "2026-12-27", cal: calendar("UTC"),
      rows: { tasks: [], notes: [], flow_items: [], habits: [], habit_check_ins: [], goals: [], focus_blocks: [] },
    } as unknown as View;
    return renderToStaticMarkup(<Context.Provider value={view}><Explore /></Context.Provider>);
  };
  expect(render("search")).toContain("New page");
  expect(render("study")).toContain("first card");
  expect(render("modules")).toContain('data-slot="checkbox"');
  expect(render("insights")).toContain("Open tasks");
});
