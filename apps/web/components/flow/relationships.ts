import { findWikiLinks, titleKey } from "@tempo/utils/src/wiki-links";
import type { Tables } from "@/lib/insforge/flow/contract";
import { searchItems } from "./shell/search";
import { graph } from "./Knowledge";

export const startingFilters = {
  all: "All tasks and pages",
  open: "Open tasks",
  pages: "Pages and projects",
  withPage: "Open tasks with a page",
  withoutPage: "Open tasks without a page",
  actionable: "Pages with open tasks",
  linked: "With saved links",
  isolated: "Without saved links",
};
export type StartingFilter = keyof typeof startingFilters;

// The caller supplies only the rows visible in Search, after domain filtering.
// Nothing derived from a title, label or description goes into saved choices.
export function relationships({ tasks, notes }: Pick<Tables, "tasks" | "notes">, query = "") {
  // Resolve names before narrowing by keyword. A query must never turn an
  // ambiguous wiki link into a link to the wrong page.
  const matches = query.trim()
    ? new Set(
        searchItems({ tasks, notes })
          .filter((item) => item.matches(query))
          .map((item) => (item.screen === "tasks" ? "task:" : "note:") + item.id)
      )
    : undefined;
  const { things, links } = graph({ tasks, notes });
  const targets = new Map<string, string | null>();
  for (const note of notes) {
    const name = titleKey(note.title);
    targets.set(name, targets.has(name) ? null : "note:" + note._id);
  }
  for (const task of tasks) {
    const from = "task:" + task._id;
    const seen = new Set(links.get(from)?.map((edge) => edge.key));
    for (const ref of findWikiLinks(task.description ?? "")) {
      const key = targets.get(titleKey(ref.title));
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const forward = links.get(from) ?? [];
      forward.push({ key, why: "References page" });
      links.set(from, forward);
      const reverse = links.get(key) ?? [];
      reverse.push({ key: from, why: "Referenced by task" });
      links.set(key, reverse);
    }
  }

  // Expand one neighbourhood on demand. A popular page never creates a
  // quadratic table of record pairs. Direct links take precedence.
  function related(key: string) {
    const result = new Map<string, { reason: string; via?: string }>();
    const direct = records.has(key) ? links.get(key) ?? [] : [];
    for (const edge of direct) {
      if (records.has(edge.key)) result.set(edge.key, { reason: edge.why });
    }
    for (const edge of direct) {
      const via = things.get(edge.key);
      if (!via || !["note", "project", "notebook", "source", "task"].includes(via.kind)) continue;
      if (via.kind !== "source" && via.kind !== "notebook" && !records.has(edge.key)) continue;
      for (const other of links.get(edge.key) ?? []) {
        if (other.key === key || result.has(other.key) || !records.has(other.key)) continue;
        result.set(other.key, {
          reason: "Connected through " + via.kind + " · " + via.title,
          via: edge.key,
        });
      }
    }
    return Array.from(result, ([id, { reason, via }]) => ({
      item: records.get(id)!,
      reason,
      direct: via === undefined,
      // Source and notebook labels explain a path but are not openable records.
      via: via ? records.get(via) : undefined,
    }));
  }
  const records = new Map(
    Array.from(things).filter(
      ([key, item]) =>
        ["task", "note", "project"].includes(item.kind) && (!matches || matches.has(key))
    )
  );
  // Check adjacency directly. Expanding every neighbourhood would turn a
  // single popular project into a quadratic scan. Labels are not saved links.
  function starts(filter: StartingFilter) {
    return Array.from(records.values()).filter((item) => {
      if (filter === "all") return true;
      if (filter === "open") return item.open;
      if (filter === "pages") return item.kind !== "task";
      const edges = links.get(item.key) ?? [];
      if (filter === "actionable")
        return item.kind !== "task" && edges.some(({ key }) => records.get(key)?.open);
      if (filter === "withPage" || filter === "withoutPage") {
        if (!item.open) return false;
        const hasPage = edges.some(({ key }) => {
          const target = records.get(key);
          return target && target.kind !== "task";
        });
        return hasPage === (filter === "withPage");
      }
      const linked = edges.some((edge) => records.has(edge.key));
      return filter === "linked" ? linked : !linked;
    });
  }

  // Breadth-first traversal over explicit links only. Shared labels can
  // explain suggestions, but cannot stand in for a saved task or page.
  function routesFrom(start: string) {
    const queue = records.has(start) ? [start] : [];
    const parents = new Map<string, { key: string; reason: string; distance: number }>();
    for (const key of queue) {
      const distance = (parents.get(key)?.distance ?? 0) + 1;
      for (const edge of links.get(key) ?? []) {
        if (edge.key === start || parents.has(edge.key) || !records.has(edge.key)) continue;
        parents.set(edge.key, { key, reason: edge.why, distance });
        queue.push(edge.key);
      }
    }
    function pathTo(end: string) {
      if (!parents.has(end)) return [];
      const steps = [];
      for (let cursor = end; cursor !== start; ) {
        const parent = parents.get(cursor)!;
        steps.push({ item: records.get(cursor)!, reason: parent.reason });
        cursor = parent.key;
      }
      return steps.reverse();
    }
    // BFS insertion order puts nearby tasks first, without building every path.
    const openTasks = Array.from(parents, ([key, { distance }]) => ({
      item: records.get(key)!,
      distance,
    })).filter(({ item }) => item.open);
    return { openTasks, pathTo };
  }
  function pathBetween(start: string, end: string) {
    return routesFrom(start).pathTo(end);
  }
  return { records, starts, related, pathBetween, routesFrom };
}
