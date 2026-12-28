// Tests of the today area. Its wave 1 branch adds to this file.
import { expect, test } from "bun:test";
import { todayReplies } from "../../apps/web/lib/ai/fakes/today";
import { today } from "../../apps/web/lib/server/ops/flow/today";

import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { cardDeadline, SmallSteps, suggestionState } from "../../apps/web/components/flow/Plan";
import type { Proposal } from "../../apps/web/lib/insforge/flow/contract";
import { dragMinutes } from "../../apps/web/components/flow/Calendar";

import { calendar, shift } from "../../apps/web/lib/insforge/flow/dates";
import { suggestionClock } from "../../scripts/walk/today";

test("walk suggestions fit both clocks at every half hour and before 21, 22 and 23 UTC", () => {
  const samples = Array.from({ length: 48 }, (_, i) => i * 30);
  for (const hour of [21, 22, 23])
    for (let i = 10; i > 0; i--) samples.push(hour * 60 - i);
  for (const minute of [...samples, 1439]) {
    const now = Date.UTC(2026, 11, 24, 0, minute, 59, 999);
    const { plan, preference, date, start, edit, twelveHourKeys } = suggestionClock(now);
    const cal = calendar(plan);
    const person = calendar(preference);
    const proposed = cal.at(date, start);
    const edited = cal.at(date, edit);
    expect(proposed).toBeGreaterThan(now + 2 * 3600000);
    expect(edited - proposed).toBe(15 * 60000);
    expect(person.at(date, start) - proposed).toBe(3600000);
    for (const zone of [cal, person]) {
      for (const at of [now, now + 41 * 60000, proposed, edited, edited + 20 * 60000])
        expect(zone.date(at)).toBe(date);
    }
    const tomorrow = shift(date, 1);
    expect(cal.date(cal.at(tomorrow, start) + 15 * 60000)).toBe(tomorrow);
    const hour = Number(twelveHourKeys.slice(0, 2)) % 12 + (twelveHourKeys.endsWith("p") ? 12 : 0);
    expect(String(hour).padStart(2, "0") + ":" + twelveHourKeys.slice(2, 4)).toBe(edit);
  }
});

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
    expect(html.match(/<li[ >]/g)).toHaveLength(3);
    expect(html.match(/role="checkbox"/g)).toHaveLength(3);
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
  const drafts = new Set([card.id]);
  expect(cardDeadline(card, drafts)).toBe(Infinity);
  expect(cardDeadline({ ...card, id: "other" }, drafts)).toBe(1000);
  expect(cardDeadline({ ...card, status: "accepted", undoUntil: 2000 }, drafts)).toBe(2000);
  expect(cardDeadline({ ...card, status: "accepted", undoUntil: 2000 })).toBe(2000);
  expect(cardDeadline({ ...card, status: "rejected" })).toBe(0);
});

test("general steps show today's saved completion only on the matching line", () => {
  const html = renderToStaticMarkup(createElement(SmallSteps, {
    titles: [], doneKeys: ["Rest your eyes for a moment"], onStep: () => {},
  }));
  const lines = html.split(/<li[ >]/).slice(1);
  expect(lines[1]).toContain('aria-checked="true"');
  expect(lines[1]).toContain("Done for today");
  expect(lines[0] + lines[2]).not.toMatch(/aria-checked="true"|Done for today/);
});

test("stuck asks once for this task and keeps only one timed action", async () => {
  const { askForStep } = await import("../../apps/web/components/flow/Today");
  let calls = 0;
  const step = await askForStep("task", Object.assign(async (url: RequestInfo | URL, init?: RequestInit) => {
    calls++;
    expect(url).toBe("/api/flow/coach");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ op: "stuck", taskId: "task" });
    return Response.json({ firstStep: "Open the drawer.", minutes: 1, askNext: "What next?" });
  }, { preconnect: fetch.preconnect }));
  expect(calls).toBe(1);
  expect(step).toEqual({ firstStep: "Open the drawer.", minutes: 1 });
});

test("small days keep the original words and prefer a saved action", () => {
  const html = renderToStaticMarkup(createElement(SmallSteps, {
    titles: ["need masking tape", "Paint"], firstSteps: [null, "Open the tin."],
    doneKeys: [], onStep: () => {},
  }));
  expect(html).toContain("need masking tape</bdi>: two minutes to start");
  expect(html).toContain("Paint</bdi>: Open the tin.");
  expect(html).not.toContain("Spend two minutes on");
});

test("dates use local day boundaries and the browser clock convention", async () => {
  const { words } = await import("../../apps/web/lib/time/words");
  const now = Date.parse("2026-12-22T23:15Z");
  const zone = "Europe/Paris";
  const uk = words(zone, now, "en-GB");
  expect(uk.when(Date.parse("2026-12-23T10:55Z"))).toBe("today 11:55");
  expect(uk.when(Date.parse("2026-12-24T08:00Z"))).toBe("tomorrow 9:00");
  expect(uk.due(Date.parse("2026-12-24T23:00Z"))).toBe("by Friday");
  expect(uk.due(Date.parse("2026-12-25T10:00Z"))).toBe("by Friday 11:00");
  expect(words(zone, now, "en-US").time(Date.parse("2026-12-23T16:05Z"))).toBe("5:05 PM");
});

test("the proposal and its editor derive every wall field from both instants", async () => {
  const { localBlock } = await import("../../apps/web/components/flow/Plan");
  const startsAtMs = Date.parse("2026-12-23T23:15Z");
  const actual = { startsAtMs, endsAtMs: startsAtMs + 900000 };
  expect(localBlock({ ...actual, localDate: "2026-12-23", startMinute: 1395, durationMinutes: 45 },
    "Europe/Paris")).toEqual({ ...actual, localDate: "2026-12-24", startMinute: 15, durationMinutes: 15 });
});

test("coach choices must cover distinct available tasks with lengths and one short reason", async () => {
  const { choices } = await import("../../apps/web/lib/server/ops/flow/today");
  const picks = ["c", "a", "b"].map((id, i) => ({ id, minutes: 10 + i, why: "It fits before lunch." }));
  const read = (items: unknown[]) => choices(JSON.stringify({ items }), ["a", "b", "c", "d"]);
  expect(read(picks)).toEqual(picks);
  for (const change of [{ id: "a" }, { id: "other" }, { minutes: -1 }, { why: "a\nb" }])
    expect(read([{ ...picks[0], ...change }, ...picks.slice(1)])).toEqual([]);
  expect(choices("invalid", ["a"])).toEqual([]);
});

test("fake suggestions ignore client-supplied choices and zones", async () => {
  await today({ u: "owner", op: "suggest_day", input: { date: "2026-12-24", picks: [1], browserZone: "UTC" },
    db: async (name, args) => {
      expect(name).toBe("flow_today");
      expect(args.a).toEqual({ date: "2026-12-24" });
      return { proposals: [] };
    },
  });
});

test("changing preferences leaves the saved plan's proposal valid in either direction", async () => {
  const { dayPreview } = await import("../../apps/web/components/flow/Plan");
  const startsAtMs = Date.parse("2026-12-24T11:15Z");
  for (const [plan, preference, minute, shown] of [
    ["UTC", "Etc/GMT-1", 675, "12:15"],
    ["Etc/GMT-1", "UTC", 735, "11:15"],
  ] as const) {
    const payload = { startsAtMs, endsAtMs: startsAtMs + 900000,
      localDate: "2026-12-24", startMinute: minute, durationMinutes: 15 };
    const preview = dayPreview(payload, plan, preference);
    expect(preview.repair).toBe(false);
    expect(preview.when).toContain(shown);
    expect(payload.startMinute).toBe(minute);
    const inconsistent = { ...payload, startMinute: minute - 60 };
    const repaired = dayPreview(inconsistent, plan, preference);
    expect(repaired.repair).toBe(true);
    expect(repaired.editorPayload).toEqual(payload);
    expect(inconsistent.startMinute).toBe(minute - 60);
  }
});

for (const [plan, preference, minute] of [
  ["Europe/Paris", "Europe/London", 735],
  ["Europe/London", "Europe/Paris", 675],
  ["UTC", "Etc/GMT-1", 675],
  ["Etc/GMT-1", "UTC", 735],
] as const) {
  for (const edit of ["title", "minutes", "time"]) {
    test(`${plan} plan, ${preference} preference, edit only ${edit}`, async () => {
      const { dayProposal } = await import("../../apps/web/components/flow/Plan");
      const { editFields, editedPayload } = await import("../../apps/web/components/flow/ProposalCard");
      const { words } = await import("../../apps/web/lib/time/words");
      const startsAtMs = Date.parse("2026-12-24T11:15Z");
      const payload = { title: "Read", startsAtMs, endsAtMs: startsAtMs + 900000,
        localDate: "2026-12-24", startMinute: minute, durationMinutes: 15 };
      const card: Proposal = {
        id: "idea", kind: "block", title: payload.title, payload,
        from: { area: "coach", id: "today" }, confidence: 0.75, why: null,
        createdAt: 1, status: "pending", undoUntil: null,
      };
      for (const screen of ["today", "plan"] as const) {
        const { proposal, cal } = dayProposal(card, plan, preference, screen);
        expect(proposal.payload).toBe(payload);
        const zone = screen === "plan" ? plan : preference;
        expect(proposal.why).toContain(words(zone).range(startsAtMs, payload.endsAtMs)
          + (screen === "plan" ? ` (${plan})` : ""));
        const fields = Object.fromEntries(editFields(proposal, cal).map(f => [f.name, f.value]));
        fields[edit] = edit === "title" ? "Draw" : edit === "minutes" ? "20" : minute === 735 ? "12:25" : "11:25";
        const start = startsAtMs + (edit === "time" ? 600000 : 0);
        const duration = edit === "minutes" ? 20 : 15;
        expect(editedPayload(proposal, fields, cal)).toEqual({
          ...payload, title: edit === "title" ? "Draw" : "Read", durationMinutes: duration,
          startMinute: minute + (edit === "time" ? 10 : 0), startsAtMs: start, endsAtMs: start + duration * 60000,
        });
      }
    });
  }
}

for (const screen of ["plan", "today"]) {
  test(`${screen} keeps the plan day across zones and allows tomorrow in the same zone`, async () => {
    const { dayProposal } = await import("../../apps/web/components/flow/Plan");
    const { editedPayload } = await import("../../apps/web/components/flow/ProposalCard");
    const startsAtMs = Date.parse("2026-12-24T11:15Z");
    const card: Proposal = {
      id: "idea", kind: "block", title: "Read", from: { area: "coach", id: "today" },
      confidence: 0.75, why: null, createdAt: 1, status: "pending", undoUntil: null,
      payload: { title: "Read", localDate: "2026-12-24", startMinute: 735,
        durationMinutes: 15, startsAtMs, endsAtMs: startsAtMs + 900000 },
    };
    const plan = "Europe/Paris";
    const away = dayProposal(card, plan, "Europe/London", screen);
    expect(away.dayNote).toContain("Europe/Paris");
    expect(away.dayNote).toContain("Europe/London");
    expect(away.dayNote).toContain("another day");
    const values = { title: "Draw", day: "2026-12-24", time: "12:25", minutes: "20" };
    expect(editedPayload(away.proposal, values, away.cal)).toEqual({
      title: "Draw", localDate: values.day, startMinute: 745, durationMinutes: 20,
      startsAtMs: startsAtMs + 600000, endsAtMs: startsAtMs + 1800000,
    });
    const home = dayProposal(card, plan, plan, screen);
    expect(home.dayNote).toBeUndefined();
    const tomorrow = editedPayload(home.proposal, { ...values, day: "2026-12-25" }, home.cal);
    expect(tomorrow.localDate).toBe("2026-12-25");
    expect(tomorrow.startsAtMs).toBe(Date.parse("2026-12-25T11:25Z"));
  });
}

test("an expired suggestion cannot replace any open draft, even on another card", () => {
  const idea: Proposal = {
    id: "first", kind: "block", title: "Rest", payload: { startsAtMs: 1000 },
    from: { area: "coach", id: "today" }, confidence: 0.75, why: null,
    createdAt: 1, status: "pending", undoUntil: null,
  };
  const later = { ...idea, id: "second", payload: { startsAtMs: 2000 } };
  const list = [idea, later];
  const drafts = new Set([idea.id, later.id]);
  expect(suggestionState(list, drafts, 1000).cards).toEqual(list);
  expect(suggestionState(list, drafts, 1000).canSuggest).toBe(false);
  drafts.delete(idea.id);
  expect(suggestionState(list, drafts, 1000).cards).toEqual([later]);
  expect(suggestionState(list, drafts, 1000).canSuggest).toBe(false);
  drafts.clear();
  expect(suggestionState(list, drafts, 999).canSuggest).toBe(false);
  expect(suggestionState(list, drafts, 1000).canSuggest).toBe(true);
  expect(suggestionState([idea], drafts, 1000).cards).toEqual([]);
  expect(suggestionState([{ ...idea, status: "accepted" }], drafts, 1000).canSuggest).toBe(true);
});
