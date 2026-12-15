"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ReadView } from "@/components/editor/ReadView";
import { useLocale } from "@/components/providers/LocaleProvider";
import { TpIcon, TpIconSprite } from "@/components/tempo/TpIcon";
import { api } from "@/convex/_generated/api";
import { localIsoDate } from "@/lib/period-pages";
import { templatePageDraft } from "@/lib/template-pages";
import { useLocalDayBounds } from "@/lib/useLocalDayBounds";
import { ProposalBanner } from "./ProposalBanner";

/**
 * Template run (v3, OVERNIGHT-RUN.md decision 6): a preview of the page a template makes, with
 * today's {{tokens}} filled, and one choice. "Make the page" creates an ordinary Markdown page
 * and opens it at /notes/[id]; nothing is made until then.
 */
export function TemplateRun({ templateId }: { templateId: string }) {
  const router = useRouter();
  const { t, lang } = useLocale();
  const template = useQuery(api.templates.get, { templateId });
  const createNote = useMutation(api.notes.create);
  const bounds = useLocalDayBounds();
  const [mounted, setMounted] = useState(false);
  const [title, setTitle] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const declined = useRef(false);
  useEffect(() => setMounted(true), []);

  if (template === undefined) {
    return (
      <main className="tp-page tp-run" id="main" data-component="PageLayout">
        <output className="tp-muted">{t("tplRun.loading")}</output>
      </main>
    );
  }

  if (template === null) {
    return (
      <main className="tp-page tp-run" id="main" data-component="PageLayout">
        <header className="tp-pagehead">
          <div className="tp-pagehead__text">
            <h1 className="tp-pagehead__title">{t("tplRun.missing")}</h1>
            <p className="tp-pagehead__sub">{t("tplRun.missingHint")}</p>
          </div>
        </header>
        <Link className="tp-btn tp-btn--secondary" href="/templates">
          {t("tplRun.back")}
        </Link>
      </main>
    );
  }

  // The local date is read after mount, so the server render and the first client render agree.
  const today = mounted ? localIsoDate(new Date(bounds.startMs)) : null;
  const draft = today ? templatePageDraft(template, { title, isoDate: today, lang }) : null;

  const onReject = () => {
    declined.current = true;
    router.push("/templates");
  };

  const onAccept = async () => {
    if (pending || declined.current || !draft) return;
    setPending(true);
    setError("");
    try {
      const id = await createNote({ title: draft.title, body: draft.body, periodType: template.periodType });
      if (declined.current) return;
      router.push(`/notes/${id}`);
    } catch {
      if (declined.current) return;
      setError(t("tplRun.error"));
      setPending(false);
    }
  };

  return (
    // The (bare) layout has no shell, so this page holds its own main landmark.
    <main className="tp-page tp-run" id="main" data-component="PageLayout">
      <TpIconSprite />
      {pending ? (
        <button type="button" disabled className="tp-btn tp-btn--ghost min-h-11 justify-self-start">
          {t("tplRun.back")}
        </button>
      ) : (
        <Link href="/templates" className="tp-btn tp-btn--ghost min-h-11 justify-self-start">
          <TpIcon name="chevron" size="sm" className="tp-icon--back" />
          {t("tplRun.back")}
        </Link>
      )}
      <header className="tp-pagehead wrap-anywhere" data-component="PageHeader">
        <div className="tp-pagehead__text">
          <span className="tp-eyebrow">{t("tplRun.eyebrow")}</span>
          <h1 className="tp-pagehead__title" dir="auto">
            {template.name}
          </h1>
          {template.description ? (
            <p className="tp-pagehead__sub" dir="auto">
              {template.description}
            </p>
          ) : null}
        </div>
      </header>
      <ProposalBanner periodType={template.periodType} title={title} />
      <div className="grid min-w-0 items-start gap-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="tp-field min-w-0">
        <label className="tp-label" htmlFor="template-run-title">
          {t("tplRun.title")}
        </label>
        <input
          className="tp-input"
          id="template-run-title"
          dir="auto"
          disabled={pending}
          value={title}
          placeholder={t("tplRun.optional")}
          onChange={(event) => setTitle(event.target.value)}
        />
      </div>
      <section className="tp-surface wrap-anywhere" aria-label={t("tplRun.preview")}>
        <h2 className="tp-eyebrow">{t("tplRun.preview")}</h2>
        {draft && <p className="text-xl font-semibold" dir="auto">{draft.title}</p>}
        <p className="tp-small tp-muted">{t("tplRun.previewHint")}</p>
        <ReadView
          body={draft?.body ?? template.body}
          labels={{ minutes: t("editor.minutes"), brokenBlock: t("editor.broken"), template: t("editor.template") }}
        />
      </section>
      </div>
      {error ? (
        <p className="tp-notice" data-tone="caution" role="alert">
          <span className="tp-notice__text">{error}</span>
        </p>
      ) : null}
      <div className="tp-pagehead__actions border-t pt-4">
        <button type="button" className="tp-btn tp-btn--primary" onClick={onAccept} disabled={pending || !draft}>
          <TpIcon name="play" size="sm" />
          <span>{pending ? t("tplRun.creating") : t("tplRun.accept")}</span>
        </button>
        <button type="button" className="tp-btn tp-btn--ghost" onClick={onReject} disabled={pending}>
          {t("tplRun.reject")}
        </button>
      </div>
    </main>
  );
}
