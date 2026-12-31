"use client";
// A change to the room brief that Tempo suggests: old and new words side by side, with the same Accept,
// Edit and Reject as every other suggestion (components/flow/ProposalCard.tsx). Nothing is saved before Accept.
import { Button } from "@/components/flow/ui";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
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
import { rowsFor, useBriefHelp } from "./RoomBrief";

const OUTCOME_WORD: Record<CardOutcome, MessageKey> = {
  approved: "needs.brief.saved",
  kept: "needs.brief.kept",
  declined: "needs.brief.notSaved",
  already: "needs.already",
  stale: "needs.brief.stale",
  closed: "needs.brief.closed",
  same: "needs.brief.same",
  unsaved: "needs.brief.unsaved",
  empty: "needs.brief.empty",
  help: "needs.brief.help",
  changed: "needs.brief.changed",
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
  const [draft, setDraft] = useState<Partial<BriefDraft> | null>(null);
  // The suggested removals the person leaves in. An emptied box for questions takes none out.
  const [takeOut, setTakeOut] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const settled = isSettled(outcome);
  // Typed words stay in sight until all of them are saved, also when the answer came from another device.
  const typing = draft !== null && (!settled || outcome === "already");
  // The version of the card these words were typed for, and whether they were sent and not touched since.
  const seen = useRef(item.revision);
  const sent = useRef(false);
  const offered = useRef<Partial<BriefDraft>>({});
  const [moved, setMoved] = useState(false);
  const waits = suggestionDraft(suggestion);
  useEffect(() => {
    if (item.revision === seen.current || draft === null || busy) return;
    if (sent.current && outcome === "kept") {
      // Our own yes was saved in part. All that was not saved is what the card holds now.
      offered.current = suggestionDraft(suggestion);
      setDraft(offered.current);
      setTakeOut(suggestion.questions_done);
      seen.current = item.revision;
      sent.current = false;
    } else if (outcome === "changed") seen.current = item.revision;
    else setMoved(true);
  }, [item.revision, draft, busy, outcome, suggestion]);
  const { before, after } = suggestionWords(suggestion);
  const help = useBriefHelp(Object.values(draft ?? {}).join("\n"));

  const { refuse } = help;
  const latest = useRef(refuse);
  latest.current = refuse;
  useEffect(() => {
    if (outcome === "help" && !busy) latest.current();
  }, [outcome, busy]);

  const edit = (next: Partial<BriefDraft> | null) => {
    help.reset();
    setDraft(next);
    setError(null);
  };
  const type = (key: keyof BriefDraft, text: string) => {
    sent.current = false;
    edit({ ...draft, [key]: text });
    if (key === "questions" && !text.trim()) setTakeOut([]);
  };
  const save = () => {
    // Help comes before every refusal.
    if (help.stop()) return;
    // The card changed under these words: the person looks at it before their yes counts for it.
    if (item.revision !== seen.current) {
      seen.current = item.revision;
      setMoved(false);
      return setError(t("needs.brief.changed"));
    }
    // Only what this card still asks about is sent. Other typed words stay in sight below.
    const asked = Object.fromEntries(Object.entries(draft ?? {}).filter(([key]) => key in waits));
    const out = takeOut.filter((q) => suggestion.questions_done.includes(q));
    const parsed = draftToEdit({ purpose: "", roles: "", decisions: "", questions: "", ...asked });
    if ("badRoleLine" in parsed)
      return setError(
        t(parsed.twice ? "brief.twiceRole" : "brief.badRole").replace("{n}", String(parsed.badRoleLine))
      );
    if (!editFromInput(parsed.edit)) return setError(t("needs.brief.tooLong"));
    if (!out.length && !Object.values(asked).some((text) => text.trim()))
      return setError(t("needs.brief.empty"));
    setError(null);
    sent.current = true;
    onDecide(item, "approved", {
      ...parsed.edit,
      questions_done: out,
      ...(help.read && { acknowledged: true }),
    });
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
          className="brief-words grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          {help.panel}
          {PARTS.filter(([key]) => key in waits ? draft[key] !== undefined : draft[key]?.trim() && draft[key] !== offered.current[key]).map(([key, label, hint]) => (
            <div className="tp-field" key={key}>
              <Label className="tp-label" htmlFor={`${id}-${key}`}>
                {t(label)}
              </Label>
              <Textarea
                id={`${id}-${key}`}
                dir="auto"
                rows={rowsFor(draft[key] ?? "", 2)}
                aria-describedby={`${hint || !(key in waits) ? `${id}-${key}-hint ` : ""}${id}-leave`}
                value={draft[key]}
                disabled={busy !== null}
                onChange={(event) => type(key, event.target.value)}
              />
              {(hint || !(key in waits)) && (
                <span id={`${id}-${key}-hint`} className="tp-help">
                  {t(key in waits && hint ? hint : "needs.brief.notAsked")}
                </span>
              )}
            </div>
          ))}
          {suggestion.questions_done.map((text) => (
            <Label key={text} className="min-h-11">
              <Checkbox
                checked={takeOut.includes(text)}
                disabled={busy !== null}
                onCheckedChange={(on) =>
                  setTakeOut((all) => [...all.filter((q) => q !== text), ...(on === true ? [text] : [])])
                }
              />
              <span dir="auto">{t("needs.brief.takeOut").replace("{text}", () => text)}</span>
            </Label>
          ))}
          <p id={`${id}-leave`} className="tp-help" style={{ margin: 0 }}>
            {t("needs.brief.leaveOut")}
          </p>
          {(error || moved) && (
            <p className="tp-error-text" role="alert" style={{ margin: 0 }}>
              {error ?? t("needs.brief.changed")}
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
      {settled && typing && (
        <Button type="button" data-action="close" onClick={() => { edit(null); onEdit?.(item, false); }}>
          {t("needs.brief.close")}
        </Button>
      )}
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
              edit(typing ? null : waits);
              offered.current = waits;
              seen.current = item.revision;
              sent.current = false;
              setMoved(false);
              setTakeOut(suggestion.questions_done);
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
