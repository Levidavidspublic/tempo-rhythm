"use client";

import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { TpIcon } from "@/components/tempo/TpIcon";
import type { MessageKey } from "@/lib/i18n";

/**
 * Settings → AI keys (Tempo Flow TRD §4.3, contract P04). The person adds their own key for a
 * provider; answers for the listed models then use that key and cost Amit nothing. The key is
 * sent once, sealed on the server, and only its last 4 characters ever come back.
 */

export type AiKeyRow = {
  id: string;
  provider: string;
  label: string;
  base_url: string;
  models: string[];
  hint: string;
  version?: number;
};

export const PROVIDER_IDS = [
  "deepinfra",
  "together",
  "openai",
  "anthropic",
  "google",
  "mistral",
  "groq",
  "xai",
  "kimi",
  "minimax",
  "zai",
  "meta",
  "ollama",
  "custom",
] as const;

export type TestState = { id: string; state: "testing" | "pass" | "fail" } | null;

const ERROR_KEYS: Record<string, MessageKey> = {
  no_server_key: "aik.err.noServerKey",
  bad_url: "aik.err.badUrl",
  bad_input: "aik.err.badInput",
  sealed_broken: "aik.err.broken",
  full: "aik.err.full",
  stale: "aik.err.stale",
};

export function errorKey(code: unknown): MessageKey {
  return (typeof code === "string" && ERROR_KEYS[code]) || "aik.err.generic";
}

export type AiKeysViewProps = {
  keys: AiKeyRow[] | undefined;
  loadError?: boolean;
  formError?: MessageKey | null;
  busy?: "add" | string | null;
  test?: TestState;
  onAdd?: (form: { provider: string; label: string; baseUrl: string; key: string; models: string }) => void;
  onRemove?: (id: string) => void;
  onTest?: (id: string) => void;
  onRetry?: () => void;
};

/** The screen from plain props, so render tests and screenshots can show every state. */
export function AiKeysView({
  keys,
  loadError,
  formError,
  busy = null,
  test = null,
  onAdd,
  onRemove,
  onTest,
  onRetry,
}: AiKeysViewProps) {
  const { t } = useLocale();
  const [provider, setProvider] = useState<string>("deepinfra");
  const [label, setLabel] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [key, setKey] = useState("");
  const [models, setModels] = useState("");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    onAdd?.({ provider, label, baseUrl, key, models });
  };

  return (
    <>
      <section className="tp-settings-section" aria-labelledby="aik-list-title" data-component="SettingsSection">
        <div className="tp-settings-section__head">
          <h2 className="tp-settings-section__title" id="aik-list-title">
            {t("aik.listTitle")}
          </h2>
        </div>
        {loadError ? (
          <div className="tp-setting-row" role="alert">
            <span className="tp-help">{t("aik.loadError")}</span>
            <button className="tp-btn tp-btn--secondary" type="button" onClick={onRetry}>
              <span>{t("set.retry")}</span>
            </button>
          </div>
        ) : keys === undefined ? (
          <p className="tp-help" aria-live="polite">
            {t("aik.loading")}
          </p>
        ) : keys.length === 0 ? (
          <p className="tp-help" data-testid="aik-empty">
            {t("aik.empty")}
          </p>
        ) : (
          <ul className="tp-list" data-component="ListRow" data-testid="aik-list">
            {keys.map((k) => {
              const state = test?.id === k.id ? test.state : null;
              const stateId = `aik-state-${k.id}`;
              return (
                <li key={k.id}>
                  <div className="tp-setting-row tp-setting-row--stack" data-component="SettingRow">
                    <div className="tp-setting-row__text">
                      <span className="tp-setting-row__label">
                        <TpIcon name="lock" size="sm" />
                        <bdi>{k.label}</bdi>
                      </span>
                      <span className="tp-help">
                        {t(`aik.provider.${k.provider}` as MessageKey)} · {t("aik.endsWith")}{" "}
                        <bdi dir="ltr" data-testid="aik-hint">
                          …{k.hint}
                        </bdi>
                      </span>
                      <span className="tp-help">
                        {t("aik.models")}: <bdi dir="ltr">{k.models.join(", ")}</bdi>
                      </span>
                      <span className="tp-help" id={stateId} aria-live="polite">
                        {state === "testing"
                          ? t("aik.testing")
                          : state === "pass"
                            ? t("aik.testPass")
                            : state === "fail"
                              ? t("aik.testFail")
                              : ""}
                      </span>
                    </div>
                    <div className="tp-setting-row__control">
                      <button
                        className="tp-btn tp-btn--secondary"
                        type="button"
                        aria-describedby={stateId}
                        aria-disabled={test?.state === "testing" || busy !== null ? true : undefined}
                        onClick={() => {
                          if (test?.state !== "testing" && busy === null) onTest?.(k.id);
                        }}
                      >
                        <span>{t("aik.test")}</span>
                        <span className="tp-sr-only"> {k.label}</span>
                      </button>
                      <button
                        className="tp-btn tp-btn--ghost"
                        type="button"
                        aria-disabled={busy !== null ? true : undefined}
                        onClick={() => {
                          if (busy === null) onRemove?.(k.id);
                        }}
                      >
                        <span>{busy === k.id ? t("aik.removing") : t("aik.remove")}</span>
                        <span className="tp-sr-only"> {k.label}</span>
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="tp-settings-section" aria-labelledby="aik-add-title" data-component="SettingsSection">
        <div className="tp-settings-section__head">
          <h2 className="tp-settings-section__title" id="aik-add-title">
            {t("aik.addTitle")}
          </h2>
        </div>
        <p className="tp-help">{t("aik.addHelp")}</p>
        <form className="tp-form" onSubmit={submit} data-testid="aik-form" noValidate>
          <label className="tp-field" htmlFor="aik-provider">
            <span className="tp-label">{t("aik.provider")}</span>
            <span className="tp-select" data-component="Select">
              <select
                id="aik-provider"
                className="tp-select__input"
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
              >
                {PROVIDER_IDS.map((id) => (
                  <option key={id} value={id}>
                    {t(`aik.provider.${id}` as MessageKey)}
                  </option>
                ))}
              </select>
              <TpIcon name="down" size="sm" className="tp-select__icon" />
            </span>
          </label>
          {provider === "custom" ? (
            <label className="tp-field" htmlFor="aik-url">
              <span className="tp-label">{t("aik.baseUrl")}</span>
              <input
                id="aik-url"
                className="tp-input"
                dir="ltr"
                type="url"
                inputMode="url"
                autoComplete="off"
                placeholder="https://"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
              />
            </label>
          ) : null}
          <label className="tp-field" htmlFor="aik-label">
            <span className="tp-label">{t("aik.label")}</span>
            <input
              id="aik-label"
              className="tp-input"
              dir="auto"
              maxLength={80}
              autoComplete="off"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </label>
          <label className="tp-field" htmlFor="aik-key">
            <span className="tp-label">{t("aik.key")}</span>
            <input
              id="aik-key"
              className="tp-input"
              dir="ltr"
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={key}
              onChange={(e) => setKey(e.target.value)}
            />
          </label>
          <label className="tp-field" htmlFor="aik-models">
            <span className="tp-label">{t("aik.models")}</span>
            <input
              id="aik-models"
              className="tp-input"
              dir="ltr"
              autoComplete="off"
              aria-describedby="aik-models-help"
              value={models}
              onChange={(e) => setModels(e.target.value)}
            />
            <span className="tp-help" id="aik-models-help">
              {t("aik.modelsHelp")}
            </span>
          </label>
          {formError ? (
            <p className="tp-help" role="alert" data-testid="aik-error">
              {t(formError)}
            </p>
          ) : null}
          <div className="tp-form__actions">
            <button
              className="tp-btn tp-btn--primary"
              type="submit"
              aria-disabled={busy !== null ? true : undefined}
            >
              <TpIcon name="lock" size="sm" />
              <span>{busy === "add" ? t("aik.adding") : t("aik.add")}</span>
            </button>
          </div>
        </form>
      </section>
    </>
  );
}

async function call(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await fetch("/api/ai-keys", {
    method: "POST",
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify(input),
    cache: "no-store",
    redirect: "error",
  });
  const data = (await res.json()) as Record<string, unknown>;
  if (!res.ok && !data.code) throw Error(String(res.status));
  return data;
}

/** The live screen: loads the list, adds, tests and removes through /api/ai-keys. */
export function AiKeys() {
  const [keys, setKeys] = useState<AiKeyRow[] | undefined>(undefined);
  const [loadError, setLoadError] = useState(false);
  const [formError, setFormError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [test, setTest] = useState<TestState>(null);

  // Answers can arrive out of order. Only the newest request may change the list.
  const newest = useRef(0);
  const load = useCallback(async () => {
    const request = ++newest.current;
    setLoadError(false);
    try {
      const out = await call({ op: "list" });
      if (!Array.isArray(out.keys)) throw Error("Missing key list");
      if (request === newest.current) setKeys(out.keys as AiKeyRow[]);
    } catch {
      if (request === newest.current) setLoadError(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <AiKeysView
      keys={keys}
      loadError={loadError}
      formError={formError}
      busy={busy}
      test={test}
      onRetry={() => void load()}
      onAdd={async (form) => {
        setBusy("add");
        setFormError(null);
        try {
          const out = await call({ op: "add", ...form });
          if (out.code || out.error) setFormError(errorKey(out.code));
          else await load();
        } catch {
          setFormError("aik.err.generic");
        } finally {
          setBusy(null);
        }
      }}
      onRemove={async (id) => {
        setBusy(id);
        try {
          // A key that was replaced since this list was drawn stays. Without a version, 0 never matches.
          const version = keys?.find((k) => k.id === id)?.version ?? 0;
          const out = await call({ op: "remove", id, version });
          setFormError(out.code ? errorKey(out.code) : null);
          await load();
        } catch {
          setFormError("aik.err.generic");
        } finally {
          setBusy(null);
        }
      }}
      onTest={async (id) => {
        setTest({ id, state: "testing" });
        try {
          const out = await call({ op: "test", id });
          setTest({ id, state: out.ok === true ? "pass" : "fail" });
        } catch {
          setTest({ id, state: "fail" });
        }
      }}
    />
  );
}
