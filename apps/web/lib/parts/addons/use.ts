import { checked } from "../../dashboards/definition";
import { shelf } from "./catalog";
import { group, line, type Piece } from "./piece";

// A destination gets an independent copy. No account identifiers or callbacks in a file.
export type Copy = { kind: "card" | "routine"; title: string; body: string; enabled: true };
export type Destination = { save: (item: Copy) => Promise<string> };
export function exampleDestination(rows: Copy[]): Destination {
  return { save: async item => String(rows.push(item)) };
}
export function copyFor(piece: Piece): Copy | null {
  const category = group(piece.base);
  const title = shelf[piece.base][0];
  const body = piece.steps.map(line).join("\n");
  if (category === "Study sets") return { kind: "card", title: "How do I " + title.toLowerCase() + "?", body, enabled: true };
  if (category === "Routines" || category === "Focus scenes") return { kind: "routine", title, body, enabled: true };
  return null;
}

export function cardsFor(piece: Piece) {
  const copy = copyFor(piece);
  if (copy?.kind !== "card") return [];
  return piece.steps.map((step, i) => ({
    ...copy, title: shelf[piece.base][0] + " — step " + (i + 1), body: line(step),
  }));
}

export function coachDraft(piece: Piece, previous = "") {
  return [previous, ...piece.steps.map(line)].filter(Boolean).join("\n");
}

const layouts = [
  [["timeline", "events"], ["checklist", "today"], ["progress", "habits"]],
  [["checklist", "week"], ["list", "late"], ["note", "notes"]],
  [["list", "energy"], ["checklist", "open"], ["chart", "checks"]],
  [["checklist", "open"], ["list", "projects"], ["note", "notes"]],
];

export function boardFor(piece: Piece, name: string = shelf[piece.base][0]) {
  if (group(piece.base) !== "Dashboards") return null;
  return checked({
    name, purpose: piece.steps.map(line).join(" · "),
    ...piece.board ?? {
      layout: "stack",
      blocks: layouts[piece.base - 8].map(([kind, source]) => ({ kind, source, settings: { limit: 5 } })),
    },
  });
}
