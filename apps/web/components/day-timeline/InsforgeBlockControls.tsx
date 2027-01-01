"use client";

import { WritingInput } from "@/components/coach-crisis/WritingField";
import { useRef, useState } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { BLOCK_KINDS, type BlockKind, minuteToTimeString, parseBlockForm } from "@/components/time-block-dialog/blockForm";
import { fieldErrorKeys, fillTimes, type FieldErrorKeys } from "@/components/time-block-dialog/TimeBlockDialog";
import { type TimeBlockAction } from "@/lib/data/time-blocks/insforge-time-blocks";
import { useInsforgeTimeBlockActions } from "@/lib/data/time-blocks/use-insforge-time-block-actions";

export type EditableBlock = {
  id: string;
  title: string;
  start_minute: number;
  duration_minutes: number;
  kind: BlockKind;
  status: "planned" | "done" | "skipped";
  updated_at: number;
};

type Draft = {
  id: string;
  version?: number;
  title: string;
  start: string;
  duration: number;
  kind: BlockKind;
};

export function InsforgeBlockControls({ localDate, block }: { localDate: string; block?: EditableBlock }) {
  const { t, lang } = useLocale();
  const write = useInsforgeTimeBlockActions();
  const [draft, setDraft] = useState<Draft>();
  const [removeVersion, setRemoveVersion] = useState<number>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<"timeBlock.error.save" | "timeBlock.error.delete">();
  const [validation, setValidation] = useState<FieldErrorKeys & { localDate?: "timeline.badDate" }>({});
  function clearFieldError(field: keyof FieldErrorKeys) {
    setValidation((previous) => {
      const next = { ...previous };
      delete next[field];
      if (field === "start" && next.durationMinutes === "timeBlock.error.pastMidnight") {
        delete next.durationMinutes;
      }
      return next;
    });
  }
  const inFlight = useRef(false);

  function openForm() {
    setError(undefined);
    setValidation({});
    setRemoveVersion(undefined);
    setDraft({
      id: block?.id ?? crypto.randomUUID(),
      version: block?.updated_at,
      title: block?.title ?? "",
      start: minuteToTimeString(block?.start_minute ?? 540),
      duration: block?.duration_minutes ?? 30,
      kind: block?.kind ?? "focus",
    });
  }
  async function submit(intent: TimeBlockAction) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(undefined);
    try {
      await write(intent);
      setDraft(undefined);
      setRemoveVersion(undefined);
    } catch {
      setError(intent.action === "remove" ? "timeBlock.error.delete" : "timeBlock.error.save");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }
  function save() {
    if (!draft) return;
    const parsed = parseBlockForm({ localDate, title: draft.title, start: draft.start,
      durationMinutes: draft.duration, kind: draft.kind });
    if (!parsed.ok) {
      setError(undefined);
      setValidation({
        ...fieldErrorKeys(parsed.errors, draft.duration),
        ...(parsed.errors.localDate ? { localDate: "timeline.badDate" as const } : {}),
      });
      return;
    }
    setValidation({});
    const action: TimeBlockAction = draft.version === undefined
      ? { ...parsed.value, action: "create", id: draft.id }
      : { ...parsed.value, action: "edit", id: draft.id, version: draft.version };
    void submit(action);
  }
  return (
    <div>
      {draft ? (
        <form onSubmit={(event) => { event.preventDefault(); save(); }}>
          <fieldset disabled={pending} className="grid gap-2">
            <legend>{t(block ? "timeBlock.editTitle" : "timeBlock.newTitle")}</legend>
            <label>{t("timeBlock.field.title")} <WritingInput required value={draft.title}
              onChange={(event) => {
                setDraft({ ...draft, title: event.target.value });
                clearFieldError("title");
              }} /></label>
            <label>{t("timeBlock.field.start")} <input required type="time" value={draft.start}
              onChange={(event) => {
                setDraft({ ...draft, start: event.target.value });
                clearFieldError("start");
              }} /></label>
            <label>{t("timeBlock.field.length")} <WritingInput required type="number" min={5} max={720} step={1}
              value={Number.isNaN(draft.duration) ? "" : draft.duration}
              onChange={(event) => {
                setDraft({ ...draft, duration: event.target.valueAsNumber });
                clearFieldError("durationMinutes");
              }} /></label>
            <label>{t("timeBlock.field.kind")} <select value={draft.kind}
              onChange={(event) => {
                setDraft({ ...draft, kind: event.target.value as BlockKind });
                clearFieldError("kind");
              }}>
              {BLOCK_KINDS.map((kind) => <option key={kind} value={kind}>{t(`timeBlock.kind.${kind}`)}</option>)}
            </select></label>
            {Object.values(validation).map((key) => <p key={key} role="alert">{fillTimes(t(key), lang)}</p>)}
            <button type="submit" className="tp-btn tp-btn--primary">{t(block ? "timeBlock.save" : "timeBlock.add")}</button>
            <button type="button" className="tp-btn" onClick={() => { setDraft(undefined); setError(undefined); }}>{t("timeBlock.cancel")}</button>
          </fieldset>
        </form>
      ) : block && removeVersion !== undefined ? (
        <fieldset disabled={pending}>
          <legend>{t("timeBlock.deleteAsk")}</legend>
          <button type="button" className="tp-btn" onClick={() => void submit({ action:"remove", id:block.id, version:removeVersion })}>{t("timeBlock.deleteYes")}</button>
          <button type="button" className="tp-btn" onClick={() => { setRemoveVersion(undefined); setError(undefined); }}>{t("timeBlock.deleteKeep")}</button>
        </fieldset>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={pending} className="tp-btn" onClick={openForm}>{t(block ? "timeBlock.editTitle" : "timeBlock.newTitle")}</button>
          {block && <>
            <button type="button" disabled={pending} className="tp-btn" onClick={() => void submit({
              action:"status", id:block.id, version:block.updated_at, status:block.status === "planned" ? "done" : "planned",
            })}>{t(block.status === "planned" ? "timeline.done" : "timeline.undo")}</button>
            {block.status === "planned" && <button type="button" disabled={pending} className="tp-btn" onClick={() => void submit({
              action:"status", id:block.id, version:block.updated_at, status:"skipped",
            })}>{t("timeline.letGo")}</button>}
            <button type="button" disabled={pending} className="tp-btn" onClick={() => { setRemoveVersion(block.updated_at); setError(undefined); }}>{t("timeBlock.delete")}</button>
          </>}
        </div>
      )}
      {error && <p role="alert">{t(error)}</p>}
    </div>
  );
}
