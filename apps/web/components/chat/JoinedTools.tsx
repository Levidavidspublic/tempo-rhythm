"use client";

import { lazy, Suspense } from "react";
import type { AnswerMeta } from "@/lib/ai/models";

const accounts = process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS === "1";
const modes = process.env.NEXT_PUBLIC_TEMPO_PART_MODES === "1";
type UsageMeta = AnswerMeta & { actualModel?: string; costUsd?: number | null };

function count(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : "unknown";
}

// Use the saved meter, never the currently selected model or an estimated price.
function details(meta: UsageMeta, label?: (meta: unknown) => string) {
  const receipt = accounts ? meta.receipt : undefined;
  const account = receipt?.account ?? (meta.byok ? meta.key?.label || "Your account" : "Tempo");
  const model = receipt?.model ?? (modes && meta.actualModel || meta.model);
  const cost = receipt ? receipt.costUsd : modes && !meta.byok ? meta.costUsd : null;
  const known = typeof cost === "number" && Number.isFinite(cost) && cost >= 0;
  const summary = label
    ? label({ actualModel: model, provider: account, costUsd: cost }).replace(/Cost unavailable$/, "Cost unknown")
    : [model, account, known ? new Intl.NumberFormat("en-US", {
        style: "currency", currency: "USD", maximumFractionDigits: 6,
      }).format(cost) : "Cost unknown"].join(" · ");
  return <div dir="ltr" style={{ overflowWrap: "anywhere" }}>
    <bdi>{summary}</bdi>
    <div>Tokens in {count(receipt?.tokensIn)} · Tokens out {count(receipt?.tokensOut)}</div>
  </div>;
}

// The Modes action bar also contains temporary ratings. Use just its formatter
// so the saved vote remains the only rating on an answer.
const Meter = modes ? lazy(async () => {
  const { usageLabel } = await import("../../lib/parts/modes/display");
  return { default: ({ meta }: { meta: UsageMeta }) => details(meta, usageLabel) };
}) : null;

export function Usage({ meta }: { meta: AnswerMeta }) {
  return (
    <details style={{ fontSize: "0.9rem", maxWidth: "100%", color: "var(--tp-ink)" }}>
      <summary style={{ minHeight: 44, minWidth: 44, lineHeight: "44px", cursor: "pointer" }}>
        Answer usage
      </summary>
      {Meter ? <Suspense fallback={details(meta)}><Meter meta={meta} /></Suspense> : details(meta)}
    </details>
  );
}
