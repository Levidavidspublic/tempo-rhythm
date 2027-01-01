"use client";
// Needs-you cards (contract P15): one card for something an agent waits on, in a room or in the
// Needs-you list. Approve runs the waiting call once; Decline records it and tells the agent.
// While a card's own request runs, both buttons wait (disabled), so a double tap sends nothing twice.
import { Button } from "@/components/flow/ui";
import { Button as ButtonPart } from "@/components/ui/button";
import { ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { changeFields, changeWords } from "./change-words";
import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { MessageKey } from "@/lib/i18n";
import { type NeedsYouItem, toolWords } from "@/lib/rooms/needs-you";
import type { Change } from "@/lib/rooms/apps";
import type { BriefEdit } from "@/lib/rooms/brief";
import { callFlow } from "@/lib/insforge/flow/operations";
import { reason } from "@/lib/insforge/flow/contract";
import { roomsApi } from "./api";
import { BriefCard } from "./BriefCard";

export type Decision = "approved" | "declined";
/** What a card shows after its request: done (approved / declined), already decided, or an error.
 *  A brief card has some of its own (BriefCard.tsx). */
export type CardOutcome = Decision | "already" | "error" | "stale" | BriefOutcome;
/** A part is saved and the rest still waits; nothing to write; no right to this room any more; nothing saved, still waiting. */
type BriefOutcome = "kept" | "same" | "closed" | "unsaved" | "empty" | "help" | "changed";

type T = (key: MessageKey) => string;

const fill = (s: string, vars: Record<string, string | number>) =>
  s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));

/** The card's question in plain words. */
export function cardTitle(t: T, item: NeedsYouItem): string {
  if (item.kind === "job") return fill(t("needs.reason.job"), { tool: toolWords(item.from ?? "") });
  const who = item.from && item.from !== "human" ? `@${item.from}` : t("needs.someone");
  const to = item.to ?? "";
  switch (item.reason) {
    case "instruct":
      return to ? fill(t("needs.reason.instruct"), { to }) : fill(t("needs.reason.send"), { who });
    case "hop_limit":
      return fill(t("needs.reason.hop_limit"), { hop: item.hop ?? "?", to });
    case "plan":
      return t("needs.reason.plan");
    case "buy":
    case "post":
    case "delete":
      return fill(t(`needs.reason.${item.reason}` as MessageKey), { who });
    default:
      return to ? fill(t("needs.reason.sendTo"), { to }) : fill(t("needs.reason.send"), { who });
  }
}

/** "In Launch week" / "Task: Pay rent" under a card in the Needs-you list. */
export function cardWhere(t: T, item: NeedsYouItem): string {
  return item.kind === "job"
    ? fill(t("needs.onTask"), { task: item.where.title || t("needs.unnamedTask") })
    : fill(t("needs.inRoom"), { room: item.where.title || t("needs.unnamedRoom") });
}

const OUTCOME_WORD: Partial<Record<CardOutcome, MessageKey>> = {
  approved: "needs.approved",
  declined: "needs.declined",
  already: "needs.already",
  error: "needs.error",
  stale: "needs.stale",
};

export type ApprovalCardProps = {
  item: NeedsYouItem;
  /** The decision whose request is on its way. Both buttons wait while it runs. */
  busy?: Decision | null;
  outcome?: CardOutcome | null;
  /** Show "In <room>" / "Task: <title>" (the Needs-you list). */
  showWhere?: boolean;
  primary?: boolean;
  onDecide: (item: NeedsYouItem, decision: Decision, edit?: BriefEdit) => void;
  /** A brief card: the person began or ended their own wording of it. */
  onEdit?: (item: NeedsYouItem, open: boolean) => void;
  /** A brief card: typed words that are not sent are still shown, so the card must stay until they are dismissed. */
  onLeft?: (id: string, left: boolean) => void;
};

export function isSettled(outcome?: CardOutcome | null) {
  return (
    outcome === "approved" || outcome === "declined" || outcome === "already" ||
    outcome === "same"
  );
}

// Keep the native summary as the only target for click, Enter and Space.
export function RoomSummary({ children }: { children: string }) {
  return (
    <ButtonPart asChild variant="ghost" size="touch">
      <summary className="list-none [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden="true"
          className="group-open/fold:rotate-90 motion-reduce:transition-none"
        />
        {children}
      </summary>
    </ButtonPart>
  );
}

export function ChangePreview({ change }: { change: Change }) {
  const fields = changeFields(change.after);
  return (
    <div className="room-change">
      <dl>
        <dt>App</dt>
        <dd>{change.app}</dd>
        <dt>Action</dt>
        <dd>{change.action}</dd>
        <dt>Before</dt>
        <dd>{change.before ?? "The current value is unknown."}</dd>
        <dt>After</dt>
        <dd>
          {fields
            ? fields.map(([name, value], index) => (
                <div key={`${index}-${name}`}>
                  {name && <strong>{name}</strong>} <bdi>{value}</bdi>
                </div>
              ))
            : /^\s*(?:\[|\{)/.test(change.after)
              ? "Check the exact input for details."
              : change.after}
        </dd>
      </dl>
      <details className="group/fold">
        <RoomSummary>Show exact input</RoomSummary>
        <code dir="ltr" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
          {change.after}
        </code>
      </details>
    </div>
  );
}

export function ApprovalCard(props: ApprovalCardProps) {
  const { brief } = props.item;
  return brief ? <BriefCard {...props} suggestion={brief} /> : <RequestCard {...props} />;
}

function RequestCard({
  item,
  busy = null,
  outcome = null,
  showWhere,
  primary = true,
  onDecide,
}: ApprovalCardProps) {
  const { t } = useLocale();
  const outcomeWord = outcome && OUTCOME_WORD[outcome];
  const titleId = `needs-${item.kind}-${item.id}`;
  const settled = isSettled(outcome);
  const preview = changeWords(item.text);
  const card = (
    <article
      className="room-request"
      data-component="ApprovalCard"
      data-kind={item.kind}
      data-reason={item.reason}
      aria-labelledby={titleId}
      aria-busy={busy ? "true" : undefined}
      style={{
        display: "grid",
        gap: "var(--tp-space-2, 8px)",
        padding: "var(--tp-space-3, 12px)",
        minWidth: 0,
      }}
    >
      <h3
        id={titleId}
        className="tp-small"
        style={{ margin: 0, fontWeight: 600, overflowWrap: "anywhere" }}
      >
        {item.change ? `Let @${item.change.handle} make this change?` : cardTitle(t, item)}
      </h3>
      {showWhere ? (
        <p className="tp-xs tp-muted" style={{ margin: 0, overflowWrap: "anywhere" }}>
          {item.where.href ? (
            <Link href={item.where.href}>{cardWhere(t, item)}</Link>
          ) : (
            cardWhere(t, item)
          )}
        </p>
      ) : null}
      {item.change ? (
        <ChangePreview change={item.change} />
      ) : item.text ? (
        <>
          <p
            className="tp-small"
            dir="auto"
            style={{ margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
          >
            {preview}
          </p>
          {preview !== item.text && (
            <details className="group/fold">
              <RoomSummary>Show exact input</RoomSummary>
              <code className="whitespace-pre-wrap">{item.text}</code>
            </details>
          )}
        </>
      ) : null}
      {settled ? null : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--tp-space-2, 8px)" }}>
          <Button
            type="button"
            className={primary ? "primary" : undefined}
            data-action="approve"
            disabled={busy !== null}
            onClick={() => onDecide(item, "approved")}
          >
            {busy === "approved" ? t("needs.approving") : t("needs.approve")}
          </Button>
          <Button
            type="button"
            data-action="decline"
            disabled={busy !== null}
            onClick={() => onDecide(item, "declined")}
          >
            {busy === "declined" ? t("needs.declining") : t("needs.decline")}
          </Button>
        </div>
      )}
      {outcome && outcomeWord ? (
        <p
          className="tp-xs"
          role={outcome === "error" ? "alert" : "status"}
          data-outcome={outcome}
          style={{ margin: 0 }}
        >
          {t(outcomeWord)}
        </p>
      ) : null}
    </article>
  );
  return primary && !settled ? <Card asChild>{card}</Card> : card;
}

const BRIEF_REFUSALS: Record<string, CardOutcome | undefined> = {
  stale: "stale",
  no_room: "closed",
  not_saved: "unsaved",
  empty: "empty",
  help: "help",
  changed: "changed",
};

/** Sends one decision per card and keeps each card's busy word and outcome. */
export function useDecisions(onSettled: () => void) {
  const [busy, setBusy] = useState<Record<string, Decision>>({});
  const [outcome, setOutcome] = useState<Record<string, CardOutcome>>({});
  const inFlight = useRef(new Set<string>());
  const decide = useCallback(
    async (item: NeedsYouItem, decision: Decision, edit?: BriefEdit) => {
      const key = `${item.kind}:${item.id}`;
      // One request per card: a second tap while the first runs does nothing.
      if (inFlight.current.has(key)) return;
      inFlight.current.add(key);
      setBusy((b) => ({ ...b, [key]: decision }));
      try {
        if (item.change) {
          const { change } = await callFlow<{ change: Change }>("rooms", "answer_change", {
            id: item.id,
            digest: item.change.digest,
            yes: decision === "approved",
          });
          setOutcome((o) => ({
            ...o,
            [key]: change.status === "waiting" ? "error" : change.status,
          }));
          return;
        }
        const out = await roomsApi({
          op: item.kind === "job" ? "decide_job" : "decide",
          id: item.id,
          decision,
          edit,
          revision: item.revision,
        });
        const refused = item.brief && BRIEF_REFUSALS[String(out.error)];
        const done = out.kept === true ? "kept" : out.same === true ? "same" : decision;
        setOutcome((o) => ({
          ...o,
          [key]:
            out.ok === true
              ? done
              : out.error === "already_decided"
                ? "already"
                : refused || "error",
        }));
      } catch (e) {
        const closed = item.brief && e instanceof Error && e.message === "403";
        setOutcome((o) => ({
          ...o,
          [key]: closed ? "closed" : reason(e) === "stale" ? "stale" : "error",
        }));
      } finally {
        inFlight.current.delete(key);
        setBusy(({ [key]: _done, ...rest }) => rest);
        onSettled();
      }
    },
    [onSettled]
  );
  return {
    decide,
    anyBusy: Object.keys(busy).length > 0,
    busyOf: (item: NeedsYouItem) => busy[`${item.kind}:${item.id}`] ?? null,
    outcomeOf: (item: NeedsYouItem) => outcome[`${item.kind}:${item.id}`] ?? null,
  };
}
