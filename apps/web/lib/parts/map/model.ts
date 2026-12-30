import { fail, uuid } from "../../insforge/flow/contract";
import { validDay } from "../../insforge/flow/dates";

export const kinds = ["task", "event", "worry", "idea", "note"] as const;
export type Kind = (typeof kinds)[number];
export const colours = ["Indigo", "Moss", "Clay", "Plum"] as const;
export type Link = { kind: "task" | "page" | "goal" | "event"; id: string; day?: string };
export type Bubble = {
  id: string;
  text: string;
  parent: string;
  colour: (typeof colours)[number];
  x: number;
  y: number;
  folded: boolean;
  link?: Link;
};
export type Card = {
  id: string;
  text: string;
  kind: Kind;
  state: "waiting" | "later" | "kept" | "away";
  bubble?: string;
};
export type Board = { nodes: Bubble[]; cards: Card[] };
export type Saved = Board & { version: number; originals: string[]; undo: boolean };
export type Action =
  | { op: "sort"; text: string }
  | { op: "add"; text: string; parent: string }
  | { op: "edit"; id: string; text: string; parent: string; colour: Bubble["colour"] }
  | { op: "move"; id: string; x: number; y: number }
  | { op: "fold" | "remove"; id: string }
  | { op: "link"; id: string; kind: "task" | "goal" | "page" }
  | {
      op: "decide";
      id: string;
      state: Card["state"];
      text: string;
      kind: Kind;
      parent: string;
      day?: string;
    };

export interface Planner {
  classify(words: string): Kind;
  suggest(topic: string): string[];
}
// Deterministic example. No provider, network or implied permission to create anything.
export const example: Planner = {
  classify(words) {
    if (/worr|afraid|anxious|דואג|חושש/i.test(words)) return "worry";
    if (/idea|what if|maybe|רעיון|אולי/i.test(words)) return "idea";
    if (/meeting|appointment|\d+:\d\d|פגישה|תור ל/i.test(words)) return "event";
    if (
      /^(buy|call|send|make|plan|book|finish|pay|email|read|pick|write|need to|לקנות|להתקשר|לכתוב)\b/i.test(
        words,
      ) ||
      /^(לקנות|להתקשר|לכתוב)/.test(words)
    )
      return "task";
    return "note";
  },
  suggest(topic) {
    if (/[א-ת]/.test(topic)) return ["צעד ראשון", "מי יכול לעזור", "מה צריך"];
    return /trip|travel|holiday/i.test(topic)
      ? ["Getting there", "Places to stay", "What to pack"]
      : ["First step", "People who can help", "What I need"];
  },
};

export function beneath(nodes: Bubble[], id: string, parent: string) {
  while (parent) {
    if (parent === id) return true;
    parent = nodes.find((n) => n.id === parent)?.parent ?? "";
  }
  return false;
}
export function tree(
  nodes: Bubble[],
  all = false,
  parent = "",
  depth = 0,
): { node: Bubble; depth: number }[] {
  return nodes
    .filter((n) => n.parent === parent)
    .flatMap((node) => [
      { node, depth },
      ...(all || !node.folded ? tree(nodes, all, node.id, depth + 1) : []),
    ]);
}
export function outline(nodes: Bubble[]) {
  return tree(nodes, true)
    .map(
      ({ node: n, depth }) =>
        "  ".repeat(depth) +
        "- " +
        n.text +
        " (" +
        n.colour +
        ")" +
        (n.link ? " · " + n.link.kind + " " + n.link.id : ""),
    )
    .join("\n");
}
function check(ok: unknown): asserts ok {
  if (!ok) fail("validation");
}
function words(text: string, max = 500) {
  check(typeof text === "string" && text.trim() && text.length <= max && !text.includes("\0"));
  return text;
}
export function change(board: Board, a: Action, planner = example) {
  const { nodes, cards } = structuredClone({ nodes: board.nodes, cards: board.cards });
  let create: (Link & { title: string }) | undefined;
  function parentOf(id: string) {
    const p = nodes.find((n) => n.id === id);
    check(id === "" || p);
    for (let ancestor = p; ancestor; ancestor = nodes.find((n) => n.id === ancestor?.parent))
      ancestor.folded = false;
    return p;
  }
  function add(text: string, parent: string) {
    const p = parentOf(parent);
    const x = p ? Math.min(8000, p.x + 240) : 20;
    let y = p?.y ?? 20;
    while (nodes.some((n) => Math.abs(n.x - x) < 228 && Math.abs(n.y - y) < 112)) y += 120;
    const node: Bubble = {
      id: uuid(),
      text: words(text),
      parent,
      x,
      y,
      colour: p?.colour ?? "Indigo",
      folded: false,
    };
    nodes.push(node);
    return node;
  }
  function link(node: Bubble, kind: Link["kind"], day?: string) {
    check(!node.link && ["task", "goal", "page", "event"].includes(kind));
    if (kind === "event") check(typeof day === "string" && validDay(day));
    node.link = { kind, id: uuid(), day: kind === "event" ? day : undefined };
    create = { ...node.link, title: node.text };
  }
  if (a.op === "sort") {
    const parts = words(a.text, 20000)
      .split(/\r?\n|[;；]|(?<=[.!?])\s+/u)
      .map((s) => s.trim())
      .filter(Boolean);
    check(parts.length);
    for (const text of parts)
      cards.push({ id: uuid(), text, kind: planner.classify(text), state: "waiting" });
  } else if (a.op === "add") add(a.text, a.parent);
  else if (a.op === "decide") {
    const c = cards.find((c) => c.id === a.id);
    check(c && (c.state === "waiting" || c.state === "later") && kinds.includes(a.kind));
    check(["later", "away", "kept", "waiting"].includes(a.state));
    c.text = words(a.text, 20000);
    c.kind = a.kind;
    c.state = a.state;
    if (c.state === "kept") {
      const n = add(c.text, a.parent);
      c.bubble = n.id;
      if (c.kind === "task" || c.kind === "event") link(n, c.kind, a.day);
    }
  } else {
    const n = nodes.find((n) => n.id === a.id);
    check(n);
    switch (a.op) {
      case "link":
        check(["task", "page", "goal"].includes(a.kind));
        link(n, a.kind);
        break;
      case "move":
        check([a.x, a.y].every((v) => Number.isInteger(v) && v >= 0 && v <= 30000));
        n.x = a.x;
        n.y = a.y;
        break;
      case "fold":
        n.folded = !n.folded;
        break;
      case "remove":
        check(!n.link);
        nodes.splice(nodes.indexOf(n), 1);
        for (const child of nodes) if (child.parent === n.id) child.parent = n.parent;
        break;
      case "edit":
        check(colours.includes(a.colour) && !beneath(nodes, n.id, a.parent));
        parentOf(a.parent);
        Object.assign(n, { text: words(a.text), parent: a.parent, colour: a.colour });
        break;
      default:
        fail("validation");
    }
  }
  check(nodes.length <= 250 && cards.length <= 1000);
  return { board: { nodes, cards }, create, raw: a.op === "sort" ? a.text : undefined };
}
