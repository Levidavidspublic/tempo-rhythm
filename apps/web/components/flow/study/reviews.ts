import { type Backend, type FlowArea, type Row, fail } from "@/lib/insforge/flow/contract";
import { type calendar, validDay } from "@/lib/insforge/flow/dates";
import { callFlow } from "@/lib/insforge/flow/operations";
import type { StudyAction, StudyItem, StudyReview } from "@/lib/server/ops/study/review";
import { type StudyRating, scheduleReview } from "@/lib/server/ops/study/schedule";

export type Card = Row<"flow_items">;
export type Action = StudyAction & { rating: StudyRating | "undo" };
export type Reviews = {
  list: (cards: Card[]) => Promise<{ items: StudyItem[]; day: string }>;
  write: (action: Action) => Promise<void>;
};

export function joinReviews(cards: Card[], items: StudyItem[]) {
  const byId = new Map(items.map((item) => [item.id, item]));
  if (cards.length !== items.length || cards.some((c) => byId.get(c._id)?.version !== c.updatedAt)) {
    return null;
  }
  return cards.map((card) => {
    const { review, seen } = byId.get(card._id)!;
    return { ...card, review, seen };
  });
}

// The shared Flow area is registered separately. A missing route is a load failure.
export function remoteReviews(zone: string): Reviews {
  const send: typeof fetch = Object.assign(
    (url: Parameters<typeof fetch>[0], init?: RequestInit) =>
      fetch(url, { ...init, headers: { ...init?.headers, "x-tempo-zone": zone } }),
    { preconnect: fetch.preconnect }
  );
  const area = "study" as FlowArea;
  return {
    async list() {
      const result = await callFlow<{ items: StudyItem[]; day: string }>(area, "list", {}, send);
      if (!Array.isArray(result.items) || !validDay(result.day)) fail("unavailable");
      return result;
    },
    async write({ rating, ...args }) {
      const result = rating === "undo"
        ? await callFlow(area, "undo", args, send)
        : await callFlow(area, "rate", { ...args, rating }, send);
      if (result.replayed !== true && result.seen !== args.request) fail("unconfirmed");
    },
  };
}

type History = { seen: string | null; stack: StudyReview[]; requests: Set<string> };
const sessions = new WeakMap<Backend, Map<string, History>>();

// Practice has no account writes. Keep only the review history while its client lives.
export function practiceReviews(client: Backend, cal: ReturnType<typeof calendar>, now = Date.now): Reviews {
  const cards = sessions.get(client) ?? new Map<string, History>();
  sessions.set(client, cards);
  return {
    async list(rows) {
      return {
        day: cal.date(now()),
        items: rows.map(({ _id: id, updatedAt: version }) => {
          const history = cards.get(id);
          return { id, version, seen: history?.seen ?? null, review: history?.stack.at(-1) ?? null };
        }),
      };
    },
    async write({ id, rating, seen, request }) {
      const history = cards.get(id) ?? { seen: null, stack: [], requests: new Set<string>() };
      if (history.requests.has(request)) return;
      if (history.seen !== seen) fail("stale");
      if (rating === "undo") {
        if (!history.stack.pop()) fail("stale");
      } else {
        const reviewedAt = now();
        const schedule = scheduleReview(history.stack.at(-1) ?? null, rating, cal.date(reviewedAt));
        history.stack.push({ ...schedule, rating, reviewedAt });
      }
      history.seen = request;
      history.requests.add(request);
      cards.set(id, history);
    },
  };
}
