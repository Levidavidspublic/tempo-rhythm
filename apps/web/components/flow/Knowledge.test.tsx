import { expect, test } from "bun:test";
import type { Row } from "@/lib/insforge/flow/contract";
import { domainDraftDefaults, graph, suggestion } from "./Knowledge";

function note(id: string, title: string, body = ""): Row<"notes"> {
  return { _id: id, title, body, createdAt: 1, updatedAt: 1 };
}

test("links are explained in both directions and unresolved references stay absent", () => {
  const result = graph({
    notes: [
      note("a", "Kites", "[[Wind]] [[Gone]]\nDecision: Use silk\nPerson: Wren\nNotebook: Workshop"),
      note("b", "Wind"),
    ],
  });
  expect(result.links.get("note:a")).toHaveLength(4);
  expect(result.links.get("note:b")).toEqual([{ key: "note:a", why: "Linked from" }]);
  expect(result.things.get("label:decision:note:a:use silk")?.title).toBe("Use silk");
  expect(result.things.has("label:person:wren")).toBe(true);
  expect(result.things.has("label:notebook:workshop")).toBe(true);
  expect(
    graph({ notes: [note("a", "One", "[[Wind]]"), note("b", "Wind"), note("c", "Wind")] }).links
      .size
  ).toBe(0);
});

test("new domain defaults match the schedule stored with existing drafts", () => {
  expect(JSON.stringify(domainDraftDefaults)).toBe('{"name":"","editing":"","color":"Indigo"}');
});

test("suggestions leave prior assignments and paused domains alone", () => {
  const item = { key: "note:a", title: "Studio: Kites", kind: "note" };
  const domain = { id: "x", name: "Studio", color: "Ink" as const, paused: false };
  const choices = { domains: [domain], assigned: {} };
  expect(suggestion(item, choices)).toEqual(domain);
  expect(choices.assigned).toEqual({});
  expect(suggestion(item, { ...choices, assigned: { "note:a": "other" } })).toBeUndefined();
  domain.paused = true;
  expect(suggestion(item, choices)).toBeUndefined();
});

test("2,000 records keep a single neighbourhood addressable", () => {
  const notes = Array.from({ length: 2000 }, (_, i) =>
    note(String(i), "Sheet " + i, i ? "[[Sheet 0]]" : "")
  );
  const start = performance.now();
  const result = graph({ notes });
  console.info("2,000 records, graph construction in ms", Math.round(performance.now() - start));
  expect(result.things.size).toBe(2000);
  expect(result.links.get("note:0")).toHaveLength(1999);
  expect(result.links.get("note:1999")).toHaveLength(1);
});

test("only current references make edges, including project tasks, room agents and exact source names", () => {
  const domain = { id: "d", name: "Studio", color: "Ink" as const, paused: false };
  const result = graph(
    {
      tasks: [
        {
          _id: "t",
          title: "Cut paper",
          projectId: "p",
          priority: "low",
          status: "todo",
          updatedAt: 1,
          createdAt: 1,
        },
      ],
      notes: [{ ...note("p", "Workshop", "Source: Paper sizes"), pageType: "project" }],
    },
    [
      { kind: "room", id: "r", title: "Planning" },
      { kind: "agent", id: "a", title: "Reader", parent: "r" },
      { kind: "source", id: "s", title: "Paper sizes" },
    ],
    { domains: [domain], assigned: { "task:t": "d", "task:gone": "d" } }
  );
  expect(result.links.get("domain:d")).toEqual([{ key: "task:t", why: "Contains" }]);
  expect(result.links.get("room:r")).toEqual([{ key: "agent:a", why: "Room agent" }]);
  expect(result.links.get("note:p")).toEqual([
    { key: "task:t", why: "Project task" },
    { key: "source:s", why: "Names source" },
  ]);
  expect(result.things.get("task:t")?.open).toBe(true);
});
