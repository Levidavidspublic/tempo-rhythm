import { expect, test } from "bun:test";
import type { Row } from "@/lib/insforge/flow/contract";
import { coachGuard, domainStep, routeGuard } from "./domainCoach";
import { relationships } from "./relationships";

const note = (id: string, title: string, body = ""): Row<"notes"> => ({
  _id: id,
  title,
  body,
  createdAt: 1,
  updatedAt: 1,
});
const task = (id: string, description = ""): Row<"tasks"> => ({
  _id: id,
  title: id,
  description,
  status: "todo",
  priority: "low",
  createdAt: 1,
  updatedAt: 1,
});

test("task wiki links resolve both ways, once, only against current unambiguous pages", () => {
  const tasks = [task("fold", "[[Kites|pattern]] [[Kites]] `[[Wind]]`")];
  const notes = [note("a", "Kites"), note("b", "Wind")];
  const before = JSON.stringify({ tasks, notes });
  const result = relationships({ tasks, notes });
  expect(result.related("task:fold").map((x) => x.item.key)).toEqual(["note:a"]);
  expect(result.related("note:a")[0].item.title).toBe("fold");
  expect(JSON.stringify({ tasks, notes })).toBe(before);
  for (const visible of [[], [...notes, note("c", "KITES")]]) {
    expect(relationships({ tasks, notes: visible }).related("task:fold")).toEqual([]);
  }
});

test("shared projects and notebooks explain the path without inferring identity or reviving erased rows", () => {
  const tasks = ["a", "b"].map((id) => ({ ...task(id), projectId: "p" }));
  const notes = [
    { ...note("p", "Workshop", "Notebook: Paper\nPerson: Wren"), pageType: "project" as const },
    note("n", "Silk", "Notebook: Paper"),
    note("w", "Thread", "Person: Wren"),
  ];
  const result = relationships({ tasks, notes });
  expect(result.related("task:a").map((x) => x.reason)).toEqual([
    "Part of project",
    "Connected through project · Workshop",
  ]);
  expect(result.related("note:n")[0].item.title).toBe("Workshop");
  expect(result.related("note:w")).toEqual([]);
  expect(relationships({ tasks, notes: notes.slice(1) }).related("task:a")).toEqual([]);
});

test("coach uses the checked local step, rejects malformed output and preserves help signals", async () => {
  expect((await domainStep(true)).firstStep).toBe("Read the page title.");
  expect((await domainStep(false)).firstStep).toBe("Open the task.");
  expect((await domainStep(false, async () => "bad")).firstStep).toBe(
    "Open what you need for this. Only open it."
  );
  for (const code of ["help", "medicine"]) {
    const signal = { code };
    await expect(
      domainStep(false, async () => {
        throw signal;
      })
    ).rejects.toBe(signal);
  }
});

test("measured local graph and coach run", async () => {
  const tasks = Array.from({ length: 1999 }, (_, i) => task(String(i), "[[Kites]]"));
  const start = performance.now();
  const result = relationships({ tasks, notes: [note("a", "Kites")] });
  const related = result.related("task:0");
  const elapsed = performance.now() - start;
  expect(related).toHaveLength(1999);
  const coach = performance.now();
  expect((await domainStep(true)).minutes).toBe(1);
  console.info(
    "2,000 records, graph and one neighbourhood (ms)",
    elapsed.toFixed(2),
    "coach stub (ms)",
    (performance.now() - coach).toFixed(2)
  );
});

test("paths stay inside the filtered rows and direct links take precedence over cycles", () => {
  const tasks = [task("fold", "[[Kites]]")];
  const notes = [note("a", "Kites", "[[Wind]]"), note("b", "Wind", "[[Kites]]")];
  const result = relationships({ tasks, notes });
  expect(result.related("task:fold").map(({ item, direct }) => [item.key, direct])).toEqual([
    ["note:a", true],
    ["note:b", false],
  ]);
  expect(result.related("note:a").every(({ direct }) => direct)).toBe(true);
  const filtered = relationships({ tasks, notes: notes.slice(1) });
  expect(filtered.related("task:fold")).toEqual([]);
  expect(filtered.related("note:a")).toEqual([]);
});

test("local coach checks both task fields for help before offering an action", () => {
  expect(coachGuard("Fold a kite", "Read [[Wind]]")).toBe("ready");
  expect(coachGuard("I want to kill myself")).toBe("help");
  expect(coachGuard("Notes", "I want to kill myself")).toBe("help");
  expect(coachGuard("How much ibuprofen should I take?")).toBe("medicine");
});

test("only visible intermediate records are navigable, never labels or hidden pages", () => {
  const tasks = [task("cut", "[[Pattern]]"), task("fold", "[[Pattern]]")];
  const notes = [note("a", "Pattern", "Source: Book"), note("b", "Paper", "Source: Book")];
  const index = relationships({ tasks, notes });
  const path = index.related("task:cut").find(({ item }) => item.key === "task:fold");
  expect(path?.via?.key).toBe("note:a");
  expect(path?.direct).toBe(false);
  const label = index.related("note:a").find(({ item }) => item.key === "note:b");
  expect(label?.reason).toBe("Connected through source · Book");
  expect(label?.direct).toBe(false);
  expect(label?.via).toBeUndefined();
  expect(relationships({ tasks, notes: [notes[1]] }).related("task:cut")).toEqual([]);
});

test("a direct task path wins even with a shared page and an indirect parent path", () => {
  const tasks = [
    task("cut", "[[Pattern]]"),
    { ...task("fold", "[[Pattern]]"), parentTaskId: "cut" },
  ];
  const index = relationships({ tasks, notes: [note("a", "Pattern")] });
  const links = index.related("task:cut").filter(({ item }) => item.key === "task:fold");
  expect(links).toHaveLength(1);
  expect(links[0].direct).toBe(true);
  expect(links[0].via).toBeUndefined();
});

test("linked page text can block a step and help takes priority across both records", () => {
  const medicine = "How much ibuprofen should I take?";
  const urgent = "I want to kill myself";
  expect(coachGuard("Read", "", { title: "Plan", text: medicine })).toBe("medicine");
  expect(coachGuard("Read", medicine, { title: "Plan", text: urgent })).toBe("help");
  expect(coachGuard("Read", urgent, { title: medicine })).toBe("help");
  expect(coachGuard("Read", "", { title: "Plan", text: "Fold paper" })).toBe("ready");
});

test("keywords restrict starts, targets and intermediate records using Search semantics", () => {
  const tasks = [task("Red kite", "[[Pattern]]"), task("Fold", "red paper [[Pattern]]")];
  const notes = [note("a", "Pattern"), note("b", "Red string")];
  const view = relationships({ tasks, notes }, "  RED ");
  expect([...view.records.keys()]).toEqual(["note:b", "task:Red kite", "task:Fold"]);
  expect(view.related("task:Fold")).toEqual([]);
  expect(view.related("note:a")).toEqual([]);
  expect(relationships({ tasks, notes }, "wind").records.size).toBe(0);
  expect(relationships({ tasks, notes }, "  ").related("task:Fold")).toHaveLength(2);
});

test("keyword filtering cannot disambiguate duplicate titles or expose an excluded coach page", () => {
  const tasks = [task("Read", "[[Pattern]] [[Plan]]")];
  const notes = [note("a", "Pattern", "Read"), note("b", "Pattern"), note("c", "Plan")];
  const view = relationships({ tasks, notes }, "read");
  expect(view.records.size).toBe(2);
  expect(view.related("task:Read")).toEqual([]);
});

test("shortest path follows explicit links in either direction within the current results", () => {
  const tasks = [task("Red fold", "[[Red plan]]")];
  const notes = [
    note("a", "Red plan", "[[Paper]] [[Red draft]]"),
    note("b", "Paper"),
    note("c", "Red end", "[[Paper]]\nNotebook: Flight"),
    note("d", "Red draft", "[[Paper]]"),
    note("e", "Red label", "Notebook: Flight"),
  ];
  const rows = { tasks, notes };
  const { pathBetween } = relationships(rows);
  expect(pathBetween("task:Red fold", "note:c").map(({ item, reason }) => [item.key, reason])).toEqual([
    ["note:a", "References page"],
    ["note:b", "Links to"],
    ["note:c", "Linked from"],
  ]);
  expect(pathBetween("note:c", "task:Red fold").map(({ item }) => item.key)).toEqual([
    "note:b", "note:a", "task:Red fold",
  ]);
  expect(pathBetween("note:c", "note:e")).toEqual([]);
  expect(pathBetween("note:c", "note:c")).toEqual([]);
  expect(relationships(rows, "Red").pathBetween("task:Red fold", "note:c")).toEqual([]);
  const limited = relationships({ tasks, notes: notes.filter((n) => n._id !== "b") });
  expect(limited.pathBetween("task:Red fold", "note:c")).toEqual([]);
  expect(limited.pathBetween("note:b", "note:c")).toEqual([]);
});

test("reachable open tasks are nearest first and require visible links at every hop", () => {
  const tasks = [
    task("red far", "[[Bridge]]"),
    task("red near", "[[Red start]]"),
    { ...task("finished", "[[Red start]]"), status: "done" as const },
    task("alone"),
  ];
  const notes = [note("a", "Red start", "[[Bridge]]"), note("b", "Bridge")];
  const routes = relationships({ tasks, notes }).routesFrom("note:a");
  expect(routes.openTasks.map(({ item, distance }) => [item.title, distance])).toEqual([
    ["red near", 1],
    ["red far", 2],
  ]);
  expect(routes.pathTo("task:red far")).toHaveLength(2);
  for (const index of [
    relationships({ tasks, notes }, "red"),
    relationships({ tasks, notes: notes.slice(0, 1) }),
  ]) {
    expect(index.routesFrom("note:a").openTasks.map(({ item }) => item.title)).toEqual(["red near"]);
    expect(index.routesFrom("note:b").openTasks).toEqual([]);
  }
});

test("the second local step uses only the fixed first action and never marks a task done", async () => {
  expect((await domainStep(true, undefined, "next")).firstStep).toBe("Read the top line.");
  expect((await domainStep(false, undefined, "next")).firstStep).toBe("Read the task title.");
  const repeated = await domainStep(false, async () => '{"step":"Open the task.","minutes":1}', "next");
  expect(repeated.firstStep).not.toBe("Open the task.");
});

test("starting filters stay inside the domain and query without trimming the rest of a path", () => {
  const tasks = [
    task("red fold", "[[Pattern]]"),
    { ...task("red cut", "[[Pattern]]"), status: "done" as const },
  ];
  const notes = [
    note("a", "Pattern"),
    note("b", "Red paper", "Notebook: Craft"),
    { ...note("c", "Red plan", "Notebook: Craft"), pageType: "project" as const },
  ];
  const full = relationships({ tasks, notes });
  expect(full.starts("pages").map((x) => x.title)).toEqual(["Pattern", "Red paper", "Red plan"]);
  expect(full.starts("open").map((x) => x.title)).toEqual(["red fold"]);
  expect(full.starts("linked").map((x) => x.title)).toEqual(["Pattern", "red fold", "red cut"]);
  expect(full.pathBetween("task:red fold", "task:red cut")).toHaveLength(2);
  for (const index of [
    relationships({ tasks, notes }, "red"),
    relationships({ tasks, notes: notes.slice(1) }),
  ]) {
    expect(index.starts("linked")).toEqual([]);
    expect(index.starts("isolated")).toEqual(index.starts("all"));
    expect(index.starts("all")).toHaveLength(4);
  }
});

test("smaller coach actions treat the first step as too big, never as completed", async () => {
  expect((await domainStep(true, undefined, "smaller")).firstStep).toBe("Read a word.");
  expect((await domainStep(false, undefined, "smaller")).firstStep).toBe("Find the task title.");
  const answer = await domainStep(false, async (messages) => {
    const input = messages.find((message) => message.role === "user")?.content;
    expect(input).toContain("Steps that were too big:\n- Open the task.");
    expect(input).not.toContain("Steps already done:");
    return '{"step":"Open the task.","minutes":1}';
  }, "smaller");
  expect(answer.firstStep).not.toBe("Open the task.");
});

test("actionable filters count only direct pages and open tasks still in this domain and search", () => {
  const tasks = [
    task("red fold", "[[Pattern]]"),
    { ...task("red child"), parentTaskId: "red fold" },
    { ...task("red paint"), projectId: "p" },
    { ...task("red cut", "[[Red sketch]]"), status: "done" as const },
  ];
  const notes = [
    note("a", "Pattern"),
    note("b", "Red sketch", "[[Pattern]]"),
    { ...note("p", "Red studio"), pageType: "project" as const },
  ];
  const all = relationships({ tasks, notes });
  expect(all.starts("withPage").map((x) => x.title)).toEqual(["red fold", "red paint"]);
  expect(all.starts("withoutPage").map((x) => x.title)).toEqual(["red child"]);
  expect(all.starts("actionable").map((x) => x.title)).toEqual(["Pattern", "Red studio"]);
  for (const index of [
    relationships({ tasks, notes }, "Red"),
    relationships({ tasks, notes: notes.slice(1) }),
  ]) {
    expect(index.starts("withPage").map((x) => x.title)).toEqual(["red paint"]);
    expect(index.starts("withoutPage").map((x) => x.title)).toEqual(["red fold", "red child"]);
    expect(index.starts("actionable").map((x) => x.title)).toEqual(["Red studio"]);
  }
});

test("route coaching checks the origin, intermediate pages and destination with help first", () => {
  const ordinary = { title: "Pattern", text: "Fold paper" };
  const medicine = { title: "List", text: "How much ibuprofen should I take?" };
  const urgent = { title: "Plan", text: "I want to kill myself" };
  expect(routeGuard([ordinary, ordinary])).toBe("ready");
  expect(routeGuard([ordinary, medicine, ordinary])).toBe("medicine");
  expect(routeGuard([urgent, ordinary, medicine])).toBe("help");
  expect(routeGuard([medicine, urgent, ordinary])).toBe("help");
  expect(routeGuard([medicine, ordinary, urgent])).toBe("help");
});
