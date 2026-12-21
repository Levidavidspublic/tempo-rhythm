"use client";
// Needs-you list (contract P15): every card that waits for a yes, across rooms, plus Executor jobs
// (PR #2331 connect_jobs) in "needs you". Oldest first. A decided card stays with its outcome word
// until the page is opened again, so the person sees what happened.
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { NeedsYouItem } from "@/lib/rooms/needs-you";
import { ApprovalCard, type CardOutcome, type Decision, useDecisions } from "./ApprovalCard";
import { roomsApi } from "./api";

export type NeedsYouViewProps = {
  items: readonly NeedsYouItem[];
  state: "loading" | "ready" | "error";
  jobsError?: boolean;
  busyOf?: (item: NeedsYouItem) => Decision | null;
  outcomeOf?: (item: NeedsYouItem) => CardOutcome | null;
  onDecide: (item: NeedsYouItem, decision: Decision) => void;
  onRetry: () => void;
};

export function NeedsYouView(props: NeedsYouViewProps) {
  const { t } = useLocale();
  const { items, state } = props;
  return (
    <div
      data-component="NeedsYou"
      style={{ display: "grid", gap: "var(--tp-space-4, 16px)", minWidth: 0 }}
    >
      <header className="tp-pagehead" data-component="PageHeader">
        <div className="tp-pagehead__text">
          <h1 className="tp-pagehead__title">{t("needs.title")}</h1>
          <p className="tp-pagehead__sub" style={{ margin: 0 }}>
            {t("needs.sub")}
          </p>
        </div>
      </header>
      {state === "loading" ? (
        <output className="tp-small tp-muted" style={{ display: "block" }}>
          {t("needs.loading")}
        </output>
      ) : state === "error" ? (
        <div style={{ display: "grid", gap: 8, justifyItems: "start" }}>
          <p className="tp-small" role="alert" style={{ margin: 0 }}>
            {t("needs.loadError")}
          </p>
          <button type="button" className="tp-btn tp-btn--sm" onClick={props.onRetry}>
            {t("needs.retry")}
          </button>
        </div>
      ) : (
        <>
          {props.jobsError ? (
            <output className="tp-small" style={{ display: "block", margin: 0 }}>
              {t("needs.jobsError")}
            </output>
          ) : null}
          {items.length === 0 ? (
            <p className="tp-small tp-muted" style={{ margin: 0 }}>
              {t("needs.empty")}
            </p>
          ) : (
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 }}>
              {items.map((item) => (
                <li key={`${item.kind}:${item.id}`} style={{ minWidth: 0 }}>
                  <ApprovalCard
                    item={item}
                    showWhere
                    busy={props.busyOf?.(item) ?? null}
                    outcome={props.outcomeOf?.(item) ?? null}
                    onDecide={props.onDecide}
                  />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

const keyOf = (i: NeedsYouItem) => `${i.kind}:${i.id}`;

export function NeedsYouScreen() {
  const [items, setItems] = useState<NeedsYouItem[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [jobsError, setJobsError] = useState(false);
  const decided = useRef(new Set<string>());
  const alive = useRef(true);

  const load = useCallback(async () => {
    try {
      const out = await roomsApi({ op: "needs_you" });
      if (!alive.current) return;
      const fresh = Array.isArray(out.items) ? (out.items as NeedsYouItem[]) : [];
      setItems((shown) => {
        const ids = new Set(fresh.map(keyOf));
        // Keep a decided card on screen (with its outcome) after it leaves the list.
        const kept = shown.filter((i) => decided.current.has(keyOf(i)) && !ids.has(keyOf(i)));
        return [...kept, ...fresh].sort((a, b) =>
          (a.created_at ?? "").localeCompare(b.created_at ?? "")
        );
      });
      setJobsError(out.jobsError === true);
      setState("ready");
    } catch {
      if (alive.current) setState((s) => (s === "ready" ? s : "error"));
    }
  }, []);

  const { decide, busyOf, outcomeOf } = useDecisions(() => void load());

  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
    };
  }, [load]);

  return (
    <NeedsYouView
      items={items}
      state={state}
      jobsError={jobsError}
      busyOf={busyOf}
      outcomeOf={outcomeOf}
      onDecide={(item, decision) => {
        decided.current.add(keyOf(item));
        void decide(item, decision);
      }}
      onRetry={() => {
        setState("loading");
        void load();
      }}
    />
  );
}
