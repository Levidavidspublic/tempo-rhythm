// Tests of the today area. Its wave 1 branch adds to this file.
import { expect, test } from "bun:test";
import { todayReplies } from "../../apps/web/lib/ai/fakes/today";
import { today } from "../../apps/web/lib/server/ops/flow/today";

import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { cardDeadline, SmallSteps } from "../../apps/web/components/flow/Plan";
import type { Proposal } from "../../apps/web/lib/insforge/flow/contract";
import { dragMinutes } from "../../apps/web/components/flow/Calendar";

test("today sends its operations to its own SQL function, for the owner it was given", async () => {
  const calls: unknown[] = [];
  await today({
    u: "owner",
    op: "anything",
    input: { id: "1" },
    db: async (name, args) => {
      calls.push([name, args]);
      return {};
    },
  });
  expect(calls).toEqual([["flow_today", { u: "owner", op: "anything", a: { id: "1" } }]]);
  for (const key of Object.keys(todayReplies)) expect(key).toStartWith("tool:today-");
});

test("drag snaps to quarter hours and a tap leaves the time alone", () => {
  expect(dragMinutes(2)).toBe(0);
  expect(dragMinutes(48)).toBe(30);
  expect(dragMinutes(-24)).toBe(-15);
});

test("small mode offers three gentle starts even with an empty list", () => {
  for (const titles of [[], ["First", "Second", "Third", "Fourth"]]) {
    const html = renderToStaticMarkup(createElement(SmallSteps, { titles, doneKeys: [], onStep: () => {} }));
    expect(html.match(/<li>/g)).toHaveLength(3);
    expect(html.match(/type="checkbox"/g)).toHaveLength(3);
    expect(html).not.toMatch(/Fourth|overdue|behind/i);
    if (titles.length) expect(html).toContain("First");
  }
});

test("a stale move keeps its failure code and uses the session owner", async () => {
  await expect(
    today({
      u: "owner",
      op: "move",
      input: { u: "other" },
      db: async (_, args) => {
        expect(args.u).toBe("owner");
        return { error: "stale" };
      },
    }),
  ).rejects.toMatchObject({ code: "stale" });
});

test("a pending card expires at its start while an accepted card keeps its undo window", () => {
  const card: Proposal = {
    id: "idea", kind: "block", title: "Rest", payload: { startsAtMs: 1000 },
    from: { area: "coach", id: "today" }, confidence: 0.75, why: null,
    createdAt: 1, status: "pending", undoUntil: null,
  };
  expect(cardDeadline(card)).toBe(1000);
  expect(cardDeadline({ ...card, status: "accepted", undoUntil: 2000 })).toBe(2000);
  expect(cardDeadline({ ...card, status: "rejected" })).toBe(0);
});

test("general steps show today's saved completion only on the matching line", () => {
  const html = renderToStaticMarkup(createElement(SmallSteps, {
    titles: [], doneKeys: ["Rest your eyes for a moment"], onStep: () => {},
  }));
  const lines = html.split("<li>").slice(1);
  expect(lines[1]).toContain("checked");
  expect(lines[1]).toContain("Done for today");
  expect(lines[0] + lines[2]).not.toMatch(/checked|Done for today/);
});
