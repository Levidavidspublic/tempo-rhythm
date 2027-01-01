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
  closeForm,
  draftToEdit,
  editFromInput,
  EMPTY_FORM,
  openForm,
  refreshForm,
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
  onKeep,
}: ApprovalCardProps & { suggestion: BriefSuggestion }) {
  const { t } = useLocale();
  const id = useId();
  const [form, setForm] = useState(EMPTY_FORM);
  const draft = form.boxes;
  // The suggested removals the person leaves in. An emptied box for questions takes none out.
  const [takeOut, setTakeOut] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const settled = isSettled(outcome);
  const typing = draft !== null && !settled;
  const unsent = PARTS.filter(([key]) => form.unsent[key]?.length);
  // `seen`: the version the person knows they answer. `based`: the one the form was last brought up to.
  const seen = useRef(item.revision);
  const based = useRef(item.revision);
  const offered = useRef<string[]>([]);
  // True while the words in the form are those of the last tap.
  const sent = useRef(false);
  const [moved, setMoved] = useState(false);
  const waits = suggestionDraft(suggestion);
  useEffect(() => {
    if (draft === null || busy) return;
    const answered = sent.current;
    if (settled) {
      // Answered here: all of it is saved. Answered elsewhere: nothing of it was sent.
      sent.current = false;
      setForm((now) => closeForm(answered && outcome !== "already" ? refreshForm(now, {}, true) : now));
      return;
    }
    if (item.revision === based.current) return;
    based.current = item.revision;
    sent.current = false;
    const was = offered.current;
    offered.current = suggestion.questions_done;
    // Our own yes was saved in part, and nobody else came after it: what the card still asks was not saved.
    const ours = answered && outcome === "kept" && item.revision === (seen.current ?? 1) + 1;
    setForm((now) => refreshForm(now, suggestionDraft(suggestion), ours));
    setTakeOut((ticked) =>
      suggestion.questions_done.filter((q) => !was.includes(q) || ticked.includes(q))
    );
    // A refused tap has told the person already. Otherwise the next tap only tells them.
    if (ours || (answered && outcome === "changed")) seen.current = item.revision;
    else setMoved(true);
  }, [item.revision, draft, busy, settled, outcome, suggestion]);
  const keep = draft !== null || unsent.length > 0;
  const tell = useRef(onKeep);
  tell.current = onKeep;
  useEffect(() => tell.current?.(item.id, keep), [item.id, keep]);
  const { before, after } = suggestionWords(suggestion);
  const help = useBriefHelp(
    [...Object.values(draft ?? {}), ...unsent.flatMap(([key]) => form.unsent[key] ?? [])].join("\n")
  );

  const { refuse } = help;
  const latest = useRef(refuse);
  latest.current = refuse;
  useEffect(() => {
    if (outcome === "help" && !busy) latest.current();
  }, [outcome, busy]);

  const edit = (next: typeof form) => {
    help.reset();
    setForm(next);
    setError(null);
  };
  const type = (key: keyof BriefDraft, text: string) => {
    sent.current = false;
    edit({ ...form, boxes: { ...draft, [key]: text } });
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
    // Only what this card still asks about is sent.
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
      {!typing && !unsent.length && help.panel && <div className="brief-words">{help.panel}</div>}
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
          {PARTS.filter(([key]) => key in waits && draft[key] !== undefined).map(([key, label, hint]) => (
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
                onChange={(event) => type(key, event.target.value)}
              />
              {hint && (
                <span id={`${id}-${key}-hint`} className="tp-help">
                  {t(hint)}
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
      {unsent.length > 0 && (
        <div className="brief-words grid gap-3">
          {!typing && help.panel}
          {unsent.map(([key, label]) => (
            <div className="tp-field" key={key}>
              <Label className="tp-label" htmlFor={`${id}-unsent-${key}`}>
                {t("needs.brief.notSent").replace("{part}", t(label))}
              </Label>
              <Textarea
                id={`${id}-unsent-${key}`}
                dir="auto"
                readOnly
                rows={rowsFor(form.unsent[key]?.join("\n") ?? "", 2)}
                aria-describedby={`${id}-unsent-${key}-hint`}
                value={form.unsent[key]?.join("\n")}
              />
              <span id={`${id}-unsent-${key}-hint`} className="tp-help">
                {t("needs.brief.notAsked")}
              </span>
              <Button
                type="button"
                data-action="dismiss"
                aria-label={`${t("needs.brief.dismiss")}: ${t(label)}`}
                onClick={() => setForm({ ...form, unsent: { ...form.unsent, [key]: [] } })}
              >
                {t("needs.brief.dismiss")}
              </Button>
            </div>
          ))}
        </div>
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
              : { type: "button" as const, onClick: () => {
                  if (!help.stop()) onDecide(item, "approved", undefined, help.read);
                } })}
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
              edit(typing ? closeForm(form) : openForm(form, waits));
              offered.current = suggestion.questions_done;
              seen.current = item.revision;
              based.current = item.revision;
              sent.current = false;
              setMoved(false);
              setTakeOut(suggestion.questions_done);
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
