"use client";
// Room brief panel (contract P16, TRD §6.3): the top of a room. Purpose, who does what, decisions,
// open questions. After each round Tempo suggests changes on a card and waits for a yes; lines from
// Tempo say so. The person can edit it any time, and their edits always stay.
import { Button } from "@/components/flow/ui";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { type ReactNode, useId, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { Help, useHelpGate } from "@/components/coach-crisis/Help";
import { useLocale } from "@/components/providers/LocaleProvider";
import {
  type Brief,
  type BriefDraft,
  type BriefEdit,
  type BriefItem,
  briefToDraft,
  draftToEdit,
  editFromInput,
  rebaseBrief,
} from "@/lib/rooms/brief";

export type RoomBriefViewProps = {
  brief: Brief | null;
  /** Edit mode shows the form with this text. */
  draft?: BriefDraft | null;
  conflicts?: Partial<BriefDraft>;
  saving?: boolean;
  error?: string | null;
  help?: ReactNode;
  onEdit?: () => void;
  onDraft?: (d: BriefDraft) => void;
  onCancel?: () => void;
  onSave?: () => void;
};

function FromTempo({ by }: { by: BriefItem["by"] }) {
  const { t } = useLocale();
  if (by !== "auto") return null;
  return <span className="quiet text-sm">{` · ${t("brief.fromTempo")}`}</span>;
}

function Block({ title, empty, children }: { title: string; empty: boolean; children: ReactNode }) {
  const { t } = useLocale();
  return (
    <div style={{ display: "grid", gap: 2, minWidth: 0 }}>
      <h3 className="quiet text-sm" style={{ margin: 0, fontWeight: 600 }}>
        {title}
      </h3>
      {empty ? (
        <p className="quiet text-sm" style={{ margin: 0 }}>
          {t("brief.empty")}
        </p>
      ) : (
        children
      )}
    </div>
  );
}

const listStyle = { margin: 0, paddingInlineStart: 18, display: "grid", gap: 2 } as const;
const textStyle = { overflowWrap: "anywhere", minWidth: 0 } as const;
/** Rows that show the whole text at phone width (about 34 characters a line), 2 to 10. */
export const rowsFor = (text: string, min: number) =>
  Math.min(
    10,
    Math.max(
      min,
      text.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 34)), 0) + 1
    )
  );

// Several forms can stand on one screen. One row of numbers serves them all, until the last warning is closed.
const rows: string[] = [];
const watchers = new Set<() => void>();
const watch = (changed: () => void) => {
  watchers.add(changed);
  return () => watchers.delete(changed);
};
function useOnlyRow(wanted: boolean) {
  const id = useId();
  const shown = useSyncExternalStore(watch, () => rows[0], () => undefined);
  useLayoutEffect(() => {
    if (!wanted) return;
    rows.push(id);
    for (const changed of watchers) changed();
    return () => {
      rows.splice(rows.indexOf(id), 1);
      for (const changed of watchers) changed();
    };
  }, [wanted, id]);
  return wanted && shown === id;
}

/** The two numbers while words of danger stand in a form for the brief. They come before every refusal and save. */
export function useBriefHelp(typed: string) {
  const gate = useHelpGate();
  const [closed, setClosed] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const warning = gate.read(typed);
  const asked = !!warning || refused === typed;
  const only = useOnlyRow(asked && closed !== typed);
  return {
    panel: only && (
      <Help
        typing
        line={warning?.line} hint={warning?.hint}
        close={() => {
          if (warning) gate.close(warning);
          setClosed(typed);
        }}
      />
    ),
    /** The person closed the help sentence for exactly these words. */
    read: closed === typed,
    /** True when nothing may be sent now. The numbers are in sight again. */
    stop: () => {
      const waits = !!warning || (refused === typed && closed !== typed);
      if (waits) setClosed(null);
      return waits;
    },
    /** The address read danger in these words. */
    refuse: () => {
      setRefused(typed);
      setClosed(null);
    },
    /** Other words, or a new draft: what was closed before does not count. */
    reset: () => {
      gate.reset();
      setClosed(null);
      setRefused(null);
    },
  };
}

export function RoomBriefView(props: RoomBriefViewProps) {
  const { t } = useLocale();
  const id = useId();
  const { brief, draft } = props;
  const field = (key: keyof BriefDraft, label: string, hint: string | null, rows: number) => (
    <div className="tp-field">
      <Label className="tp-label" htmlFor={`${id}-${key}`}>
        {label}
      </Label>
      <Textarea
        id={`${id}-${key}`}
        dir="auto"
        rows={rowsFor(draft?.[key] ?? "", rows)}
        aria-describedby={
          [
            hint && `${id}-${key}-hint`,
            props.conflicts?.[key] !== undefined && `${id}-${key}-saved`,
          ]
            .filter(Boolean)
            .join(" ") || undefined
        }
        value={draft?.[key] ?? ""}
        disabled={props.saving}
        onChange={(e) => draft && props.onDraft?.({ ...draft, [key]: e.target.value })}
      />
      {props.conflicts?.[key] !== undefined && (
        <div className="tp-small" id={`${id}-${key}-saved`} style={textStyle}>
          <strong>Saved now</strong>
          <div dir="auto" style={{ whiteSpace: "pre-wrap" }}>
            {props.conflicts[key] || t("brief.empty")}
          </div>
        </div>
      )}
      {hint ? (
        <span id={`${id}-${key}-hint`} className="tp-help">
          {hint}
        </span>
      ) : null}
    </div>
  );

  return (
    <section
      aria-labelledby={`${id}-title`}
      data-component="RoomBrief"
      style={{
        display: "grid",
        gap: "var(--tp-space-3, 12px)",
        minWidth: 0,
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 8,
          alignItems: "baseline",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "grid", gap: 2, minWidth: 0, flex: "1 1 200px" }}>
          <h2 id={`${id}-title`} className="sr-only">
            {t("brief.title")}
          </h2>
          <p className="quiet text-sm" style={{ margin: 0 }}>
            {t("brief.sub")}
          </p>
        </div>
        {!draft && props.onEdit ? (
          <Button type="button" className="text" onClick={props.onEdit}>
            {t("brief.edit")}
          </Button>
        ) : null}
      </div>

      {draft ? (
        <form
          className="brief-words"
          style={{ display: "grid", gap: "var(--tp-space-3, 12px)", minWidth: 0 }}
          onSubmit={(e) => {
            e.preventDefault();
            props.onSave?.();
          }}
        >
          {props.help}
          {field("purpose", t("brief.purpose"), null, 2)}
          {field("roles", t("brief.roles"), t("brief.rolesHint"), 3)}
          {field("decisions", t("brief.decisions"), t("brief.linesHint"), 3)}
          {field("questions", t("brief.questions"), t("brief.linesHint"), 3)}
          {props.error ? (
            <p className="tp-error-text" role="alert" style={{ margin: 0 }}>
              {props.error}
            </p>
          ) : null}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <Button type="submit" disabled={props.saving}>
              {props.saving ? t("brief.saving") : t("brief.save")}
            </Button>
            <Button type="button" className="text" onClick={props.onCancel} disabled={props.saving}>
              {t("brief.cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <div style={{ display: "grid", gap: "var(--tp-space-2, 8px)", minWidth: 0 }}>
          <Block title={t("brief.purpose")} empty={!brief?.purpose}>
            <p className="tp-small" dir="auto" style={{ margin: 0, ...textStyle }}>
              {brief?.purpose}
            </p>
          </Block>
          <Block title={t("brief.roles")} empty={!brief?.roles.length}>
            <ul
              data-list="roles"
              style={{ ...listStyle, listStyle: "none", paddingInlineStart: 0 }}
            >
              {brief?.roles.map((r) => (
                <li
                  key={r.handle}
                  className="tp-small"
                  style={{ display: "flex", flexWrap: "wrap", columnGap: 6, minWidth: 0 }}
                >
                  <span dir="ltr" style={{ fontWeight: 600, flex: "none" }}>{`@${r.handle}`}</span>
                  <span dir="auto" style={{ ...textStyle, flex: "1 1 12ch" }}>
                    {r.duty}
                    <FromTempo by={r.by} />
                  </span>
                </li>
              ))}
            </ul>
          </Block>
          <Block title={t("brief.decisions")} empty={!brief?.decisions.length}>
            <ul data-list="decisions" style={listStyle}>
              {brief?.decisions.map((d) => (
                <li key={d.text} className="tp-small" dir="auto" style={textStyle}>
                  {d.text}
                  <FromTempo by={d.by} />
                </li>
              ))}
            </ul>
          </Block>
          <Block title={t("brief.questions")} empty={!brief?.open_questions.length}>
            <ul data-list="questions" style={listStyle}>
              {brief?.open_questions.map((q) => (
                <li key={q.text} className="tp-small" dir="auto" style={textStyle}>
                  {q.text}
                  <FromTempo by={q.by} />
                </li>
              ))}
            </ul>
          </Block>
        </div>
      )}
      {!draft && props.error ? (
        <p className="tp-error-text" role="alert" style={{ margin: 0 }}>
          {props.error}
        </p>
      ) : null}
    </section>
  );
}

/** The panel with its own edit state. `onSave` returns false when the save did not go through. */
export function RoomBrief({
  brief,
  onSave,
}: {
  brief: Brief | null;
  onSave: (edit: BriefEdit, version?: number) => Promise<boolean | "help" | Brief>;
}) {
  const { t } = useLocale();
  const [base, setBase] = useState<Brief | null>(null);
  const [conflicts, setConflicts] = useState<Partial<BriefDraft>>({});
  const [draft, setDraft] = useState<BriefDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const help = useBriefHelp(Object.values(draft ?? {}).join("\n"));

  const save = async () => {
    if (!draft || saving || help.stop()) return;
    const parsed = draftToEdit(draft);
    if ("badRoleLine" in parsed) {
      setError(
        t(parsed.twice ? "brief.twiceRole" : "brief.badRole").replace("{n}", String(parsed.badRoleLine))
      );
      return;
    }
    if (!editFromInput(parsed.edit)) return setError(t("needs.brief.tooLong"));
    setSaving(true);
    setError(null);
    const result = await onSave({ ...parsed.edit, ...(help.read && { acknowledged: true }) }, base?.version).catch(() => false);
    setSaving(false);
    if (result === "help") help.refuse();
    else if (typeof result === "object") {
      const next = rebaseBrief(briefToDraft(base), draft, result, conflicts);
      setBase(result);
      setDraft(next.draft);
      setConflicts(next.conflicts);
      setError(
        "The brief changed while you were typing. Your words are still here. Check them, then save."
      );
    } else if (result) setDraft(null);
    else setError(t("brief.saveError"));
  };

  return (
    <RoomBriefView
      brief={brief}
      draft={draft}
      conflicts={conflicts}
      saving={saving}
      error={error}
      help={help.panel}
      onEdit={() => {
        help.reset();
        setError(null);
        setBase(brief);
        setConflicts({});
        setDraft(briefToDraft(brief));
      }}
      onDraft={(next) => {
        help.reset();
        setDraft(next);
        setConflicts((current) =>
          Object.fromEntries(
            Object.entries(current).filter(([key, text]) => next[key as keyof BriefDraft] !== text)
          )
        );
      }}
      onCancel={() => {
        help.reset();
        setError(null);
        setDraft(null);
      }}
      onSave={() => void save()}
    />
  );
}
