export type RequestCard = {
  kind: "room" | "app" | "tool" | "step" | "handoff" | "crew" | "proposal";
  id: string;
  stamp: string;
  who: string;
  what: string;
  target: string;
  since: string;
  until: string;
  words: string;
  detail?: string | null;
  cents?: number | null;
  limit?: number | null;
  reason?: string;
  version?: number;
  task?: string;
  digest?: string;
};

export type List = { uid: string; access: boolean; items: RequestCard[] };
export type Answer = { uid: string; ok?: boolean; help?: string; uncertain?: boolean };

export function payment(card: RequestCard) {
  return ["app", "room", "tool"].includes(card.kind) &&
    (card.reason === "buy" || /(^|[._ -])(pay|buy|purchase|charge|transfer|checkout|payment)([._ -]|$)/i.test(card.what));
}

// Reviewed tools take one string. Keep its field name fixed and visible.
export function preview(card: RequestCard) {
  if (card.kind !== "app" && card.kind !== "tool")
    return { label: "", words: card.words, editable: !!card.limit };
  try {
    const entries = Object.entries(JSON.parse(card.words));
    const [label, words] = entries[0];
    if (entries.length === 1 && typeof words === "string")
      return { label, words, editable: !!card.limit };
  } catch { /* Leave unfamiliar inputs intact. */ }
  return { label: "", words: card.words, editable: false };
}
