"use client";
// Room screens (contract P14): the room list and the "New room" form.
// Agents to pick: built-in Coach and Conductor, any Executor tool from the reviewed list
// (TEMPO_AGENT_TOOLS, PR #2331), your own webhook agent, and a test agent in e2e mode only.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useState } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { MessageKey } from "@/lib/i18n";
import { roomsApi } from "./api";
import { type AgentPick, checkPicks, FAKE_REF, handleFromPath } from "./mention";

export type RoomRow = {
  id: string;
  title: string;
  purpose: string | null;
  agents: number;
  pending: number;
};
export type ToolOption = { path: string; read: boolean };

export type NewRoomForm = {
  title: string;
  purpose: string;
  coach: boolean;
  conductor: boolean;
  tools: string[];
  webhook: boolean;
  webhookHandle: string;
  webhookName: string;
  webhookUrl: string;
  fake: boolean;
};

export const EMPTY_FORM: NewRoomForm = {
  title: "",
  purpose: "",
  coach: true,
  conductor: true,
  tools: [],
  webhook: false,
  webhookHandle: "",
  webhookName: "",
  webhookUrl: "",
  fake: false,
};

/** The agents the form adds, in order. Built-in names come from the caller (they are translated). */
export function picksFrom(
  form: NewRoomForm,
  names: { coach: string; conductor: string; fake: string }
): AgentPick[] {
  const picks: AgentPick[] = [];
  if (form.conductor)
    picks.push({ handle: "conductor", display_name: names.conductor, kind: "builtin", connection_ref: null });
  if (form.coach)
    picks.push({ handle: "coach", display_name: names.coach, kind: "builtin", connection_ref: null });
  const taken = new Set(picks.map((p) => p.handle));
  for (const path of form.tools) {
    const handle = handleFromPath(path, taken);
    taken.add(handle);
    picks.push({ handle, display_name: path.replace(/^tools\./, ""), kind: "executor", connection_ref: path });
  }
  if (form.webhook)
    picks.push({
      handle: form.webhookHandle.trim(),
      display_name: form.webhookName.trim() || form.webhookHandle.trim(),
      kind: "webhook",
      connection_ref: form.webhookUrl.trim() || null,
    });
  if (form.fake)
    picks.push({ handle: "helper", display_name: names.fake, kind: "builtin", connection_ref: FAKE_REF });
  return picks;
}

// ---------- the list ----------

export type RoomListViewProps = {
  rooms: readonly RoomRow[];
  state: "loading" | "ready" | "error";
  onNew: () => void;
  onRetry: () => void;
};

export function RoomListView({ rooms, state, onNew, onRetry }: RoomListViewProps) {
  const { t } = useLocale();
  return (
    <div data-component="RoomList" style={{ display: "grid", gap: "var(--tp-space-4, 16px)", minWidth: 0 }}>
      <header className="tp-pagehead" data-component="PageHeader">
        <div className="tp-pagehead__text">
          <h1 className="tp-pagehead__title">{t("rooms.title")}</h1>
          <p className="tp-pagehead__sub" style={{ margin: 0 }}>
            {t("rooms.sub")}
          </p>
        </div>
        <div className="tp-pagehead__actions">
          <button type="button" className="tp-btn tp-btn--primary primary" onClick={onNew}>
            {t("rooms.new")}
          </button>
        </div>
      </header>
      {state === "loading" ? (
        <output className="tp-small tp-muted" style={{ display: "block" }}>
          {t("rooms.loading")}
        </output>
      ) : state === "error" ? (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <p className="tp-small" role="alert" style={{ margin: 0 }}>
            {t("rooms.loadError")}
          </p>
          <button type="button" className="tp-btn tp-btn--sm" onClick={onRetry}>
            {t("rooms.retry")}
          </button>
        </div>
      ) : rooms.length === 0 ? (
        <p className="tp-empty">{t("rooms.empty")}</p>
      ) : (
        <ul className="tp-list" data-component="RoomRows">
          {rooms.map((r) => (
            <li key={r.id}>
              <Link className="tp-list-row" href={`/rooms/${r.id}`} style={{ gridTemplateColumns: "minmax(0, 1fr) auto" }}>
                <span className="tp-list-row__body">
                  <span className="tp-list-row__title" dir="auto" title={r.title}>
                    {r.title}
                  </span>
                  {r.purpose ? (
                    <span
                      className="tp-list-row__meta"
                      dir="auto"
                      style={{ display: "block", overflowWrap: "anywhere" }}
                    >
                      {r.purpose}
                    </span>
                  ) : null}
                </span>
                <span className="tp-list-row__end" style={{ flexWrap: "wrap", justifyContent: "flex-end" }}>
                  <span>
                    {r.agents === 1
                      ? t("rooms.agentsOne")
                      : t("rooms.agentsCount").replace("{n}", String(r.agents))}
                  </span>
                  {r.pending > 0 ? (
                    <span className="tp-badge" data-tone="caution">
                      {t("rooms.pending").replace("{n}", String(r.pending))}
                    </span>
                  ) : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------- the form ----------

export type NewRoomFormViewProps = {
  form: NewRoomForm;
  tools: readonly ToolOption[];
  showFake: boolean;
  busy?: boolean;
  error?: string | null;
  notice?: { text: string; roomId: string } | null;
  onChange: (form: NewRoomForm) => void;
  onCreate: () => void;
  onCancel: () => void;
};

function Check(props: {
  id: string;
  checked: boolean;
  label: string;
  hint?: string;
  onChange: (on: boolean) => void;
}) {
  return (
    <li style={{ display: "flex", alignItems: "flex-start", gap: 8, minWidth: 0 }}>
      <input
        id={props.id}
        type="checkbox"
        checked={props.checked}
        onChange={(e) => props.onChange(e.target.checked)}
        style={{ marginTop: 4, flex: "0 0 auto" }}
      />
      <label htmlFor={props.id} style={{ display: "grid", gap: 2, minWidth: 0 }}>
        <span className="tp-small" dir="auto" style={{ overflowWrap: "anywhere" }}>
          {props.label}
        </span>
        {props.hint ? <span className="tp-xs tp-muted">{props.hint}</span> : null}
      </label>
    </li>
  );
}

const groupStyle = {
  border: 0,
  margin: 0,
  padding: 0,
  display: "grid",
  gap: "var(--tp-space-2, 8px)",
  minWidth: 0,
} as const;
const listStyle = { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 } as const;

export function NewRoomFormView(props: NewRoomFormViewProps) {
  const { t } = useLocale();
  const id = useId();
  const { form, tools, busy, error, notice } = props;
  const set = (patch: Partial<NewRoomForm>) => props.onChange({ ...form, ...patch });
  return (
    <form
      data-component="NewRoomForm"
      aria-labelledby={`${id}-title`}
      onSubmit={(e) => {
        e.preventDefault();
        props.onCreate();
      }}
      style={{ display: "grid", gap: "var(--tp-space-4, 16px)", minWidth: 0 }}
    >
      <h1 id={`${id}-title`} className="tp-pagehead__title">
        {t("rooms.form.title")}
      </h1>
      <div className="tp-field">
        <label className="tp-label" htmlFor={`${id}-name`}>
          {t("rooms.form.name")}
        </label>
        <input
          id={`${id}-name`}
          className="tp-input"
          dir="auto"
          maxLength={120}
          value={form.title}
          onChange={(e) => set({ title: e.target.value })}
        />
      </div>
      <div className="tp-field">
        <label className="tp-label" htmlFor={`${id}-purpose`}>
          {t("rooms.form.purpose")} <span className="tp-label__opt">{t("rooms.form.optional")}</span>
        </label>
        <textarea
          id={`${id}-purpose`}
          className="tp-textarea"
          dir="auto"
          rows={2}
          maxLength={2000}
          aria-describedby={`${id}-purpose-hint`}
          value={form.purpose}
          onChange={(e) => set({ purpose: e.target.value })}
        />
        <span id={`${id}-purpose-hint`} className="tp-help">
          {t("rooms.form.purposeHint")}
        </span>
      </div>
      <fieldset style={groupStyle}>
        <legend className="tp-label" style={{ padding: 0 }}>
          {t("rooms.form.agents")}
        </legend>
        <p className="tp-help" style={{ margin: 0 }}>
          {t("rooms.form.agentsHint")}
        </p>
        <p className="tp-xs tp-muted" style={{ margin: 0 }}>
          {t("rooms.form.builtin")}
        </p>
        <ul style={listStyle}>
          <Check
            id={`${id}-conductor`}
            checked={form.conductor}
            label={`${t("rooms.agent.conductor")} (@conductor)`}
            hint={t("rooms.agent.conductorHint")}
            onChange={(on) => set({ conductor: on })}
          />
          <Check
            id={`${id}-coach`}
            checked={form.coach}
            label={`${t("rooms.agent.coach")} (@coach)`}
            hint={t("rooms.agent.coachHint")}
            onChange={(on) => set({ coach: on })}
          />
          {props.showFake ? (
            <Check
              id={`${id}-fake`}
              checked={form.fake}
              label={`${t("rooms.form.test")} (@helper)`}
              onChange={(on) => set({ fake: on })}
            />
          ) : null}
        </ul>
        <p className="tp-xs tp-muted" style={{ margin: 0 }}>
          {t("rooms.form.executor")}
        </p>
        {tools.length === 0 ? (
          <p className="tp-small tp-muted" style={{ margin: 0 }}>
            {t("rooms.form.noTools")}
          </p>
        ) : (
          <ul style={listStyle}>
            {tools.map((tool, i) => (
              <Check
                key={tool.path}
                id={`${id}-tool-${i}`}
                checked={form.tools.includes(tool.path)}
                label={tool.path.replace(/^tools\./, "")}
                hint={tool.read ? t("rooms.agent.readTool") : t("rooms.agent.writeTool")}
                onChange={(on) =>
                  set({
                    tools: on
                      ? [...form.tools, tool.path]
                      : form.tools.filter((p) => p !== tool.path),
                  })
                }
              />
            ))}
          </ul>
        )}
        <ul style={listStyle}>
          <Check
            id={`${id}-webhook`}
            checked={form.webhook}
            label={t("rooms.form.webhook")}
            onChange={(on) => set({ webhook: on })}
          />
        </ul>
        {form.webhook ? (
          <div style={{ display: "grid", gap: 8, paddingInlineStart: 24, minWidth: 0 }}>
            <div className="tp-field">
              <label className="tp-label" htmlFor={`${id}-wh-handle`}>
                {t("rooms.form.webhookHandle")}
              </label>
              <input
                id={`${id}-wh-handle`}
                className="tp-input"
                dir="ltr"
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                maxLength={31}
                aria-describedby={`${id}-wh-hint`}
                value={form.webhookHandle}
                onChange={(e) => set({ webhookHandle: e.target.value.toLowerCase() })}
              />
              <span id={`${id}-wh-hint`} className="tp-help">
                {t("rooms.form.webhookHandleHint")}
              </span>
            </div>
            <div className="tp-field">
              <label className="tp-label" htmlFor={`${id}-wh-name`}>
                {t("rooms.form.webhookName")}
              </label>
              <input
                id={`${id}-wh-name`}
                className="tp-input"
                dir="auto"
                maxLength={80}
                value={form.webhookName}
                onChange={(e) => set({ webhookName: e.target.value })}
              />
            </div>
            <div className="tp-field">
              <label className="tp-label" htmlFor={`${id}-wh-url`}>
                {t("rooms.form.webhookUrl")}{" "}
                <span className="tp-label__opt">{t("rooms.form.optional")}</span>
              </label>
              <input
                id={`${id}-wh-url`}
                className="tp-input"
                type="url"
                dir="ltr"
                maxLength={200}
                value={form.webhookUrl}
                onChange={(e) => set({ webhookUrl: e.target.value })}
              />
            </div>
          </div>
        ) : null}
      </fieldset>
      {error ? (
        <p className="tp-error-text" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      ) : null}
      {notice ? (
        <output className="tp-small" style={{ display: "block" }}>
          {notice.text} <Link href={`/rooms/${notice.roomId}`}>{t("rooms.back")}</Link>
        </output>
      ) : null}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <button type="submit" className="tp-btn tp-btn--primary primary" disabled={busy}>
          {busy ? t("rooms.form.creating") : t("rooms.form.create")}
        </button>
        <button type="button" className="tp-btn tp-btn--ghost" onClick={props.onCancel} disabled={busy}>
          {t("rooms.form.cancel")}
        </button>
      </div>
    </form>
  );
}

// ---------- the screen ----------

export function RoomsScreen() {
  const { t } = useLocale();
  const router = useRouter();
  const [rooms, setRooms] = useState<RoomRow[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [tools, setTools] = useState<ToolOption[]>([]);
  const [showFake, setShowFake] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<NewRoomForm>(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; roomId: string } | null>(null);

  const load = useCallback(async () => {
    setState("loading");
    try {
      const out = await roomsApi({ op: "list" });
      setRooms(Array.isArray(out.rooms) ? (out.rooms as RoomRow[]) : []);
      setState("ready");
    } catch {
      setState("error");
    }
  }, []);

  useEffect(() => {
    void load();
    roomsApi({ op: "options" })
      .then((out) => {
        setTools(Array.isArray(out.tools) ? (out.tools as ToolOption[]) : []);
        setShowFake(out.fake === true);
      })
      .catch(() => setTools([]));
  }, [load]);

  const create = async () => {
    const picks = picksFrom(form, {
      coach: t("rooms.agent.coach"),
      conductor: t("rooms.agent.conductor"),
      fake: t("rooms.form.test"),
    });
    const problem: MessageKey | null = checkPicks(form.title, picks);
    if (problem) {
      setError(t(problem));
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const out = await roomsApi({
        op: "create",
        title: form.title.trim(),
        purpose: form.purpose.trim() || null,
      });
      const room = out.room as { id?: string } | null;
      if (!room?.id) throw new Error("not_created");
      const missed: string[] = [];
      for (const p of picks) {
        try {
          const added = await roomsApi({ op: "add_agent", room: room.id, ...p });
          if (!added.agent) missed.push(`@${p.handle}`);
        } catch {
          missed.push(`@${p.handle}`);
        }
      }
      if (missed.length > 0) {
        setNotice({ text: t("rooms.form.someAgents").replace("{list}", missed.join(", ")), roomId: room.id });
        return;
      }
      router.push(`/rooms/${room.id}`);
    } catch {
      setError(t("rooms.form.createError"));
    } finally {
      setBusy(false);
    }
  };

  if (creating)
    return (
      <NewRoomFormView
        form={form}
        tools={tools}
        showFake={showFake}
        busy={busy}
        error={error}
        notice={notice}
        onChange={setForm}
        onCreate={() => void create()}
        onCancel={() => {
          setCreating(false);
          setError(null);
          setNotice(null);
          setForm(EMPTY_FORM);
        }}
      />
    );
  return (
    <RoomListView
      rooms={rooms}
      state={state}
      onRetry={() => void load()}
      onNew={() => {
        setCreating(true);
        setForm(EMPTY_FORM);
      }}
    />
  );
}
