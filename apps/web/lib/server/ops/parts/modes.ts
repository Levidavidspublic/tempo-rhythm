type Reading = {
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  priceKnown: boolean;
};

// A retry belongs to this answer. A fallback price or absent meter cannot establish the bill.
export function meter() {
  let total: number | null = 0;
  return {
    add<T extends Reading>(reply: T) {
      total = total !== null && reply.priceKnown && reply.tokensIn + reply.tokensOut > 0
        ? total + reply.costUsd : null;
      return reply;
    },
    unknown() { total = null; },
    get total() { return total; },
  };
}

// Keep the provider's actual model separate from the person's menu choice.
export function receipt(out: { model: string; provider: string; byok: boolean }, total: number | null) {
  return {
    actualModel: out.provider === "tempo" ? "Local reply" : out.model,
    provider: out.provider,
    costUsd: out.byok ? null : total,
  };
}

export function attachReceipts(turns: { id: string; role: string }[], rows: unknown) {
  if (!Array.isArray(rows)) return;
  const byId = new Map(rows.filter(Boolean).map(row => [row.id, row]));
  for (const turn of turns) {
    const row = byId.get(turn.id);
    if (turn.role !== "assistant" || row?.role !== "assistant") continue;
    const { actualModel, provider, costUsd } = row;
    Object.assign(turn, { actualModel, provider, costUsd });
  }
}
