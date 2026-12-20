"use client";
// Universal chat (contract P05): a model menu, a Fast / Think / Super thinking switch, and a
// small label under each answer (model · intensity · "your key"). Layout follows the chat
// references in the universal chat spec; the look is Tempo's own classes.
import { useCallback, useEffect, useId, useState } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";
import {
  type AnswerMeta,
  answerLabel,
  DEFAULT_MODEL_ID,
  INTENSITY_ORDER,
  type Intensity,
  type LabelWords,
  type ModelOption,
} from "@/lib/ai/models";

const WORD = { fast: "uc.fast", think: "uc.think", super: "uc.super" } as const;

export type Turn = { id: string; role: "user" | "assistant"; content: string; meta?: AnswerMeta };

type Translate = ReturnType<typeof useLocale>["t"];

function labelWords(t: Translate): LabelWords {
  return {
    fast: t("uc.fast"),
    think: t("uc.think"),
    super: t("uc.super"),
    yourKey: t("uc.yourKey"),
    defaultModel: t("uc.defaultModel"),
  };
}

export type ModelPickerProps = {
  models: readonly ModelOption[];
  model: string;
  intensity: Intensity;
  disabled?: boolean;
  onModel: (id: string) => void;
  onIntensity: (value: Intensity) => void;
};

/** The model menu and the three-way intensity switch. Native controls, so Tab and arrow keys work. */
export function ModelPicker({
  models,
  model,
  intensity,
  disabled,
  onModel,
  onIntensity,
}: ModelPickerProps) {
  const { t } = useLocale();
  const id = useId();
  return (
    <div
      className="tp-model-picker"
      data-component="ModelPicker"
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: "var(--tp-space-2, 8px)",
      }}
    >
      <label className="tp-small" htmlFor={`${id}-model`}>
        {t("uc.model")}
      </label>
      <select
        id={`${id}-model`}
        className="tp-input tp-small"
        value={model}
        disabled={disabled || models.length === 0}
        onChange={(event) => onModel(event.target.value)}
        style={{ maxWidth: "100%", minWidth: 0 }}
      >
        {models.map((m) => (
          <option key={m.id} value={m.id}>
            {(m.id === DEFAULT_MODEL_ID ? t("uc.defaultModel") : m.label) +
              (m.byok ? ` · ${t("uc.yourKey")}` : "")}
          </option>
        ))}
      </select>
      <fieldset
        className="tp-model-picker__intensity"
        disabled={disabled}
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "var(--tp-space-2, 8px)",
          border: 0,
          margin: 0,
          padding: 0,
        }}
      >
        <legend
          className="tp-small"
          style={{ float: "inline-start", marginInlineEnd: "var(--tp-space-2, 8px)" }}
        >
          {t("uc.intensity")}
        </legend>
        {INTENSITY_ORDER.map((value) => (
          <label
            key={value}
            className="tp-small"
            style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
          >
            <input
              type="radio"
              name={`${id}-intensity`}
              value={value}
              checked={value === intensity}
              onChange={() => onIntensity(value)}
            />
            <span>{t(WORD[value])}</span>
          </label>
        ))}
      </fieldset>
    </div>
  );
}

/** The small line under an answer. */
export function AnswerLabel({ meta }: { meta: AnswerMeta }) {
  const { t } = useLocale();
  return (
    <p
      className="tp-xs tp-muted"
      data-component="AnswerLabel"
      data-intensity={meta.intensity}
      data-byok={meta.byok}
    >
      <span className="tp-sr-only">{t("uc.answeredBy")} </span>
      {answerLabel(meta, labelWords(t))}
    </p>
  );
}

export type UniversalChatViewProps = {
  models: readonly ModelOption[];
  model: string;
  intensity: Intensity;
  turns: readonly Turn[];
  input: string;
  busy: boolean;
  error: string | null;
  notice?: string | null;
  onModel: (id: string) => void;
  onIntensity: (value: Intensity) => void;
  onInput: (text: string) => void;
  onSend: () => void;
};

export function UniversalChatView(props: UniversalChatViewProps) {
  const { t } = useLocale();
  const inputId = useId();
  const { turns, busy, error, notice, input } = props;
  return (
    <section
      className="tp-universal-chat"
      data-component="UniversalChat"
      aria-labelledby={`${inputId}-title`}
    >
      <h1 id={`${inputId}-title`}>{t("uc.title")}</h1>
      <p className="tp-muted tp-small">{t("uc.sub")}</p>
      {notice ? <p className="tp-small tp-muted">{notice}</p> : null}
      <div className="tp-coach-thread" data-component="UniversalThread" aria-live="polite">
        {turns.length === 0 ? <p className="tp-muted">{t("uc.empty")}</p> : null}
        {turns.map((turn) => (
          <div key={turn.id} className="tp-msg" data-role={turn.role}>
            <p className="tp-xs tp-muted">{turn.role === "user" ? t("uc.you") : t("uc.tempo")}</p>
            <p className="tp-msg__text" dir="auto" style={{ whiteSpace: "pre-wrap" }}>
              {turn.content}
            </p>
            {turn.role === "assistant" && turn.meta ? <AnswerLabel meta={turn.meta} /> : null}
          </div>
        ))}
        {busy ? (
          <output className="tp-msg tp-muted" aria-label={t("uc.working")}>
            {t("uc.working")}
          </output>
        ) : null}
      </div>
      <form
        className="tp-composer"
        data-component="Composer"
        onSubmit={(event) => {
          event.preventDefault();
          props.onSend();
        }}
      >
        <div className="tp-composer__box">
          <label className="tp-sr-only" htmlFor={inputId}>
            {t("uc.message")}
          </label>
          <textarea
            id={inputId}
            className="tp-composer__input"
            dir="auto"
            rows={2}
            value={input}
            placeholder={t("uc.placeholder")}
            disabled={busy}
            onChange={(event) => props.onInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                props.onSend();
              }
            }}
          />
          <div className="tp-composer__bar" style={{ flexWrap: "wrap" }}>
            <ModelPicker
              models={props.models}
              model={props.model}
              intensity={props.intensity}
              disabled={busy}
              onModel={props.onModel}
              onIntensity={props.onIntensity}
            />
            <button
              className="tp-btn tp-btn--primary tp-btn--sm"
              type="submit"
              style={{ marginInlineStart: "auto" }}
              disabled={busy || !input.trim()}
            >
              {t("uc.send")}
            </button>
          </div>
        </div>
        {error ? (
          <p role="alert" className="tp-small" style={{ color: "var(--tp-danger)" }}>
            {error}
          </p>
        ) : null}
      </form>
    </section>
  );
}

async function call(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok && typeof data.error !== "string") throw new Error(String(res.status));
  return data;
}

let nextId = 0;
const newId = () => `t${Date.now().toString(36)}${(nextId++).toString(36)}`;

export function UniversalChat() {
  const { t } = useLocale();
  const [models, setModels] = useState<ModelOption[]>([
    { id: DEFAULT_MODEL_ID, label: "", byok: false },
  ]);
  const [model, setModel] = useState(DEFAULT_MODEL_ID);
  const [intensity, setIntensity] = useState<Intensity>("fast");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    call({ op: "models" })
      .then((out) => {
        if (!live) return;
        const list = Array.isArray(out.models) ? (out.models as ModelOption[]) : [];
        if (list.length) {
          setModels(list);
          setModel(list[0].id);
        }
      })
      .catch(() => {
        if (live) setNotice(t("uc.loadError"));
      });
    return () => {
      live = false;
    };
  }, [t]);

  const send = useCallback(async () => {
    const text = input.trim();
    if (!text || busy) return;
    const history = turns.slice(-20).map(({ role, content }) => ({ role, content }));
    setTurns((all) => [...all, { id: newId(), role: "user", content: text }]);
    setInput("");
    setError(null);
    setBusy(true);
    try {
      const out = await call({ op: "ask", text, model, intensity, history });
      if (typeof out.text === "string" && out.meta) {
        const meta = out.meta as AnswerMeta;
        setTurns((all) => [
          ...all,
          { id: newId(), role: "assistant", content: String(out.text), meta },
        ]);
      } else {
        setError(typeof out.error === "string" ? out.error : t("uc.sendError"));
      }
    } catch {
      setError(t("uc.sendError"));
    } finally {
      setBusy(false);
    }
  }, [busy, input, intensity, model, t, turns]);

  return (
    <UniversalChatView
      models={models}
      model={model}
      intensity={intensity}
      turns={turns}
      input={input}
      busy={busy}
      error={error}
      notice={notice}
      onModel={setModel}
      onIntensity={setIntensity}
      onInput={(text) => {
        setInput(text);
        if (error) setError(null);
      }}
      onSend={() => void send()}
    />
  );
}
