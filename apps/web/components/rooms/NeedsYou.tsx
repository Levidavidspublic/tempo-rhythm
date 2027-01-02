"use client";
// Needs-you list (contract P15): every card that waits for a yes, across rooms, plus Executor jobs
// (PR #2331 connect_jobs) in "needs you". Oldest first. A decided card stays with its outcome word
// until the page is opened again, so the person sees what happened.
import { Loading, Empty, Problem } from "@/components/flow/ui";
import { callFlow } from "@/lib/insforge/flow/operations";
import { accessWords } from "@/lib/dashboards/words";
import { checked, type Library, type Pending } from "@/lib/dashboards/definition";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { BriefEdit } from "@/lib/rooms/brief";
import type { NeedsYouItem } from "@/lib/rooms/needs-you";
import {
  ApprovalCard,
  isSettled,
  type CardOutcome,
  type Decision,
  useDecisions,
} from "./ApprovalCard";
import { roomsApi } from "./api";

export type NeedsYouViewProps = {
  items: readonly NeedsYouItem[];
  state: "loading" | "ready" | "error";
  jobsError?: boolean;
  refreshFailed?: boolean;
  layoutsFailed?: boolean;
  checkingLayouts?: boolean;
  layouts?: Pending[];
  busyOf?: (item: NeedsYouItem) => Decision | null;
  outcomeOf?: (item: NeedsYouItem) => CardOutcome | null;
  onDecide: (item: NeedsYouItem, decision: Decision, edit?: BriefEdit, acknowledged?: boolean) => void;
  onKeep?: (id: string, keep: boolean) => void;
  onRetry: () => void;
};

export function NeedsYouView(props: NeedsYouViewProps) {
  const { t } = useLocale();
  const { items, state } = props;
  const first = items.find((item) => !isSettled(props.outcomeOf?.(item)));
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
      {!!props.layouts?.length && <div className="grid gap-2">
        <h2>{accessWords.pending}</h2>
        {props.layouts.map(p=><Link key={p.id} href="/insights">{p.agent} · {p.definition.name} · {accessWords.review}</Link>)}
      </div>}
      {state === "loading" ? (
        <Loading>{t("needs.loading")}</Loading>
      ) : state === "error" ? (
        <Problem action={{ label: t("needs.retry"), onClick: props.onRetry }}>
          {t("needs.loadError")}
        </Problem>
      ) : (
        <>
          {(props.refreshFailed || props.layoutsFailed) && (
            <Problem action={{ label: t("needs.retry"), onClick: props.onRetry }}>
              {props.refreshFailed ? "Couldn’t refresh requests." : "Couldn’t check dashboard approvals."}
            </Problem>
          )}
          {props.jobsError ? (
            <output className="tp-small" style={{ display: "block", margin: 0 }}>
              {t("needs.jobsError")}
            </output>
          ) : null}
          {items.length === 0 && !props.layouts?.length && !props.refreshFailed && !props.layoutsFailed && !props.checkingLayouts ? (
            <Empty>
              {t("needs.empty")} <Link href="/rooms">All rooms</Link>
            </Empty>
          ) : (
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 }}>
              {items.map((item) => (
                <li key={`${item.kind}:${item.id}`} style={{ minWidth: 0 }}>
                  <ApprovalCard
                    item={item}
                    primary={item === first}
                    showWhere
                    busy={props.busyOf?.(item) ?? null}
                    outcome={props.outcomeOf?.(item) ?? null}
                    onDecide={props.onDecide}
                    onKeep={props.onKeep}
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
  const [layouts,setLayouts]=useState<Pending[]>([]);
  const [items, setItems] = useState<NeedsYouItem[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [layoutState, setLayoutState] = useState<"loading" | "ready" | "error">("loading");
  const [jobsError, setJobsError] = useState(false);
  const decided = useRef(new Set<string>());
  // Brief cards that hold typed words. They stay, also when they are answered on another device.
  const words = useRef(new Set<string>());
  const alive = useRef(true);

  // Answers can arrive out of order. Only the newest request may change the screen.
  const newest = useRef({ items: 0, layouts: 0 });

  const load = useCallback(async () => {
    const request = ++newest.current.items;
    const current = () => alive.current && request === newest.current.items;
    try {
      const out = await roomsApi({ op: "needs_you" });
      if (!current()) return;
      const fresh = Array.isArray(out.items) ? (out.items as NeedsYouItem[]) : [];
      setItems((shown) => {
        const ids = new Set(fresh.map(keyOf));
        // Keep a decided card on screen (with its outcome) after it leaves the list.
        const kept = shown.filter(
          (i) => (decided.current.has(keyOf(i)) || words.current.has(i.id)) && !ids.has(keyOf(i))
        );
        return [...kept, ...fresh].sort((a, b) =>
          (a.created_at ?? "").localeCompare(b.created_at ?? "")
        );
      });
      setRefreshFailed(false);
      setJobsError(out.jobsError === true);
      setState("ready");
    } catch {
      if (!current()) return;
      setRefreshFailed(true);
      setState((s) => (s === "ready" ? s : "error"));
    }
  }, []);

  const { decide, busyOf, outcomeOf } = useDecisions(() => void load());

  const reload = useCallback(() => {
    const request = ++newest.current.layouts;
    const current = () => alive.current && request === newest.current.layouts;
    setLayoutState("loading");
    void callFlow<Pick<Library, "pending">>("dashboards", "pending").then(({ pending }) => {
      if (!current()) return;
      setLayouts(pending.filter(p => checked(p.definition)));
      setLayoutState("ready");
    }).catch(() => {
      if (current()) setLayoutState("error");
    });
    void load();
  }, [load]);

  useEffect(() => {
    alive.current = true;
    reload();
    return () => {
      alive.current = false;
    };
  }, [reload]);

  return (
    <NeedsYouView
      refreshFailed={refreshFailed}
      layoutsFailed={layoutState === "error"}
      checkingLayouts={layoutState === "loading"}
      items={items}
      layouts={layouts}
      state={state}
      jobsError={jobsError}
      busyOf={busyOf}
      outcomeOf={outcomeOf}
      onDecide={(item, decision, edit, acknowledged) => {
        decided.current.add(keyOf(item));
        void decide(item, decision, edit, acknowledged);
      }}
      onKeep={(id, keep) => void (keep ? words.current.add(id) : words.current.delete(id))}
      onRetry={() => {
        if (state === "error") setState("loading");
        reload();
      }}
    />
  );
}
