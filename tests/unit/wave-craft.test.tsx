import { expect, test } from "bun:test";
import { createElement as h } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { betaScreens, destination, routes, screens } from "../../apps/web/components/flow/routes";
import { places } from "../../apps/web/components/flow/shell/places";

test("More and Find preserve every fixed member destination and the original rail names", () => {
  const keys = places(false, false);
  expect(keys).toEqual(screens.filter(k =>
    betaScreens.has(k) && k !== "onboarding" && !routes[k].path.includes(":")));
  const names = keys.map(k => routes[k].en);
  for (const name of ["Today", "Plan my day", "Tasks", "Coach", "Chat", "Jobs", "Rooms",
    "Who is doing what", "Guide", "Brain dump", "Notes", "Calendar", "Projects", "Habits",
    "Focus & time", "Search", "All destinations", "Settings", "Needs you"]) {
    expect(names).toContain(name);
  }
  expect(places(false, true)).toContain("approvals");
  expect(places(true, false)).toContain("billing");
  expect(destination("/week/2026-W12")).toBe("/week/2026-W12");
  const saved = "/p/00000000-0000-4000-8000-000000000001";
  expect(destination(saved)).toBe(saved);
});
