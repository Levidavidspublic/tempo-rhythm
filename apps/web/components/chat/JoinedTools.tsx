"use client";

import { lazy, type ReactNode, Suspense, useContext, useState } from "react";
import type { AnswerMeta } from "@/lib/ai/models";

import { Drafts, openDrafts, type SessionDrafts } from "../flow/Pages";
import { useInsforgeSession } from "../../lib/insforge/session";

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

type Pending = { id: string; text: string; chatId: string | null };

function threadDrafts(store: SessionDrafts, prefix: string) {
  const key = (id: string | null) => prefix + ":thread:" + (id ?? "new");
  const current = prefix + ":current";
  const read = (id: string | null) => store.pages.get(key(id));
  return {
    read,
    // The host also saves the active editor. Never copy a saved thread's
    // mirror into the blank conversation on a later mount.
    wasInThread: store.pages.has(current),
    save(id: string | null, body: string, pending: Pending | null) {
      const base = { title: "", body: "" };
      const page = { title: "", body, inline: "", base };
      if (body) {
        const fields = pending?.chatId === id && pending.text === body.trim()
          ? { turn: pending.id } : undefined;
        store.pages.set(key(id), { ...page, fields });
      } else store.pages.delete(key(id));
      if (id && body) store.pages.set(current, { ...page, body: id });
      else store.pages.delete(current);
      store.flush();
    },
    moveNew() {
      store.pages.delete(key(null));
      store.flush();
    },
    pending(id: string | null): Pending | null {
      const page = read(id);
      const turn = page?.fields?.turn;
      return turn && page ? { id: turn, text: page.body.trim(), chatId: id } : null;
    },
  };
}

export type ThreadDrafts = ReturnType<typeof threadDrafts>;

type ScopeProps = { prefix?: string; children: (drafts: ThreadDrafts) => ReactNode };
function Scope({ prefix, children, owner }: ScopeProps & { owner: string | null }) {
  const workspace = useContext(Drafts);
  const [store] = useState(() => workspace ?? openDrafts(owner));
  const [drafts] = useState(() => threadDrafts(store, prefix ?? "tempo:coach:chat"));
  return <Drafts.Provider value={store}>
    <style>{`
      [data-component="UniversalChat"] [data-component="AnswerTools"] :is(button, summary),
      [data-component="UniversalChat"] [data-component="Composer"] :is(button, select) {
        min-width: 44px !important;
        min-height: 44px !important;
      }
    `}</style>
    {children(drafts)}
  </Drafts.Provider>;
}

export function ChatScope(props: ScopeProps) {
  const session = useInsforgeSession();
  const owner = session.status === "signedIn" ? session.uid : null;
  return <Scope key={props.prefix ?? owner} {...props} owner={props.prefix ? null : owner} />;
}
