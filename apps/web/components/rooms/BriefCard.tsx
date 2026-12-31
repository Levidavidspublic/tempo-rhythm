"use client";
// A change to the room brief that Tempo suggests: old and new words side by side, with the same Accept,
// Edit and Reject as every other suggestion (components/flow/ProposalCard.tsx). Nothing is saved before Accept.
import { Button } from "@/components/flow/ui";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import Link from "next/link";
import { useId, useState } from "react";
import { Help, useHelpGate } from "@/components/coach-crisis/Help";
import { useLocale } from "@/components/providers/LocaleProvider";
import {
  type BriefDraft,
  type BriefSuggestion,
  draftToEdit,
  editFromInput,
  suggestionDraft,
  suggestionWords,
} from "@/lib/rooms/brief";
import type { MessageKey } from "@/lib/i18n";
import { type ApprovalCardProps, type CardOutcome, cardWhere, isSettled } from "./ApprovalCard";
import { rowsFor } from "./RoomBrief";

const OUTCOME_WORD: Record<CardOutcome, MessageKey> = {
  approved: "needs.brief.saved",
  kept: "needs.brief.kept",
  declined: "needs.brief.notSaved",
  already: "needs.already",
  stale: "needs.brief.stale",
  closed: "needs.brief.closed",
  error: "needs.error",
};

const PARTS: [keyof BriefDraft, MessageKey, MessageKey | null][] = [
  ["purpose", "brief.purpose", null],
  ["decisions", "brief.decisions", "brief.linesHint"],
  ["roles", "brief.roles", "brief.rolesHint"],
  ["questions", "brief.questions", "brief.linesHint"],
];

export function BriefCard({
  item,
  suggestion,
  busy = null,
  outcome = null,
  showWhere,
  primary = true,
  onDecide,
  onEdit,
}: ApprovalCardProps & { suggestion: BriefSuggestion }) {
  const { t } = useLocale();
  const id = useId();
  const gate = useHelpGate();
  const [help, setHelp] = useState(false);
  const [draft, setDraft] = useState<Partial<BriefDraft> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const settled = isSettled(outcome);
  // Typed words stay in sight until they are saved, also when the answer came from another device.
  const typing = draft !== null && (!settled || outcome === "already");
  const { before, after } = suggestionWords(suggestion);
  const typed = Object.values(draft ?? {}).join("\n");
  const warning = draft && gate.read(typed);

  const edit = (next: Partial<BriefDraft> | null) => {
    setDraft(next);
    setError(null);
    setHelp(false);
    gate.reset();
  };
  const save = () => {
    // Help comes before every refusal.
    if (warning) return setHelp(true);
    const parsed = draftToEdit({ purpose: "", roles: "", decisions: "", questions: "", ...draft });
    if ("badRoleLine" in parsed)
      return setError(t("brief.badRole").replace("{n}", String(parsed.badRoleLine)));
    if (!editFromInput(parsed.edit)) return setError(t("needs.brief.tooLong"));
    setError(null);
    onDecide(item, "approved", parsed.edit);
  };
  const words = (label: MessageKey, lines: string[]) => (
    <div>
      <h4>{t(label)}</h4>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: long text scrolls, so the keyboard must reach it */}
      <p className="proposal-text" dir="auto" tabIndex={0}>
        {lines.join("\n") || t("needs.brief.none")}
      </p>
    </div>
  );

  const card = (
    <article
      className="room-request proposal-card"
      data-component="ApprovalCard"
      data-kind={item.kind}
      data-reason={item.reason}
      aria-labelledby={`${id}-title`}
      aria-busy={busy ? "true" : undefined}
      style={{ padding: "var(--tp-space-3, 12px)", minWidth: 0 }}
    >
      <h3 id={`${id}-title`} className="tp-small" style={{ fontWeight: 600 }}>
        {t("needs.brief.title")}
      </h3>
      {showWhere && (
        <p className="tp-xs tp-muted" style={{ margin: 0 }}>
          {item.where.href ? (
            <Link href={item.where.href}>{cardWhere(t, item)}</Link>
          ) : (
            cardWhere(t, item)
          )}
        </p>
      )}
      <div className="room-brief-change">
        {words("needs.brief.before", before)}
        {words("needs.brief.after", after)}
      </div>
      {typing && draft && (
        <form
          id={`${id}-form`}
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          {help && warning && (
            <Help
              hint={warning.hint}
              close={() => {
                gate.close(warning);
                setHelp(false);
              }}
            />
          )}
          {PARTS.filter(([key]) => draft[key] !== undefined).map(([key, label, hint]) => (
            <div className="tp-field" key={key}>
              <Label className="tp-label" htmlFor={`${id}-${key}`}>
                {t(label)}
              </Label>
              <Textarea
                id={`${id}-${key}`}
                dir="auto"
                rows={rowsFor(draft[key] ?? "", 2)}
                aria-describedby={`${hint ? `${id}-${key}-hint ` : ""}${id}-leave`}
                value={draft[key]}
                disabled={busy !== null}
                onChange={(event) => edit({ ...draft, [key]: event.target.value })}
              />
              {hint && (
                <span id={`${id}-${key}-hint`} className="tp-help">
                  {t(hint)}
                </span>
              )}
            </div>
          ))}
          <p id={`${id}-leave`} className="tp-help" style={{ margin: 0 }}>
            {t("needs.brief.leaveOut")}
          </p>
          {error && (
            <p className="tp-error-text" role="alert" style={{ margin: 0 }}>
              {error}
            </p>
          )}
        </form>
      )}
      <p
        className="tp-small"
        role={outcome === "error" ? "alert" : "status"}
        data-outcome={outcome ?? undefined}
        style={{ margin: 0 }}
      >
        {t(outcome ? OUTCOME_WORD[outcome] : "needs.brief.waiting")}
      </p>
      {!settled && (
        <div className="line">
          <Button
            {...(typing
              ? { type: "submit" as const, form: `${id}-form` }
              : { type: "button" as const, onClick: () => onDecide(item, "approved") })}
            className={primary ? "primary" : undefined}
            data-action="approve"
            disabled={busy !== null}
          >
            {t(busy === "approved" ? "brief.saving" : typing ? "needs.brief.saveEdit" : "needs.brief.accept")}
          </Button>
          <Button
            type="button"
            data-action="edit"
            disabled={busy !== null}
            onClick={() => {
              edit(typing ? null : suggestionDraft(suggestion));
              onEdit?.(item, !typing);
            }}
          >
            {t(typing ? "brief.cancel" : "needs.brief.edit")}
          </Button>
          {!typing && (
            <Button
              type="button"
              data-action="decline"
              disabled={busy !== null}
              onClick={() => onDecide(item, "declined")}
            >
              {t("needs.brief.reject")}
            </Button>
          )}
        </div>
      )}
    </article>
  );
  return primary && !settled ? <Card asChild>{card}</Card> : card;
}
