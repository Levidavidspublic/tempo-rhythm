"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { useNewNoteSave } from "@/components/notes/InsforgeNotes";
import { useLocale } from "@/components/providers/LocaleProvider";
import { DATA_BACKEND } from "@/lib/backend-flag";
import { useInsforgeSession } from "@/lib/insforge/session";

const templates = [
  {
    en: ["Daily page", "Intention", "Energy check-in", "Top three tasks", "End of day"],
    he: ["דף יומי", "כוונה", "בדיקת אנרגיה", "שלוש משימות עיקריות", "סוף היום"],
  },
  {
    en: ["Weekly page", "This week's intentions", "Tasks by day"],
    he: ["דף שבועי", "כוונות השבוע", "משימות לפי יום"],
  },
  {
    en: ["Project page", "Status", "Goals", "Linked pages", "Tasks"],
    he: ["דף פרויקט", "מצב", "יעדים", "דפים מקושרים", "משימות"],
  },
  {
    en: ["Weekend reset", "Kitchen", "Packing", "Short note"],
    he: ["לקראת סוף השבוע", "מטבח", "אריזה", "פתק קצר"],
  },
  { en: ["Plain note"], he: ["דף ריק"] },
];

type Draft = { selected: number; bodies: Record<number, string> };
// Tab-local only. A new URL or a different owner cannot restore this draft.
const draftsByOwnerAndId = new Map<string, Draft>();

export default function NewPage() {
  if (DATA_BACKEND !== "insforge") return <NewPageForm />;
  return (
    <Suspense fallback={null}>
      <OwnerNewPage />
    </Suspense>
  );
}

function OwnerNewPage() {
  const session = useInsforgeSession();
  const draftId = useSearchParams().get("draft");
  useEffect(() => {
    if (session.status !== "signedIn" || draftId) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("draft")) return;
    url.searchParams.set("draft", crypto.randomUUID());
    window.history.replaceState(null, "", url);
  }, [session.status, draftId]);
  if (session.status !== "signedIn" || !draftId) return null;
  const draftKey = JSON.stringify([session.uid, draftId]);
  return <NewPageForm key={draftKey} uid={session.uid} draftKey={draftKey} />;
}

function NewPageForm({ uid, draftKey }: { uid?: string; draftKey?: string }) {
  const { lang } = useLocale();
  const he = lang === "he";
  const [draft, setDraft] = useState<Draft | undefined>(() =>
    draftKey ? draftsByOwnerAndId.get(draftKey) : undefined
  );
  const selected = draft?.selected ?? 0;
  function remember(next: Draft) {
    if (draftKey) draftsByOwnerAndId.set(draftKey, next);
    setDraft(next);
  }
  const [showOffer, setShowOffer] = useState(true);
  const editor = useRef<HTMLTextAreaElement>(null);
  const [title, ...sections] = templates[selected][lang];
  const contents = draft?.bodies[selected] ?? sections.map((section) => `## ${section}\n`).join("\n");
  const { save, status } = useNewNoteSave(uid, draftKey, selected, title, contents);
  useEffect(() => {
    if (draftKey && status === "saved") draftsByOwnerAndId.delete(draftKey);
  }, [draftKey, status]);
  function startDraft(index: number) {
    const bodies = { ...draft?.bodies };
    bodies[index] ??= templates[index][lang].slice(1).map((section) => `## ${section}\n`).join("\n");
    remember({ selected: index, bodies });
    requestAnimationFrame(() => editor.current?.focus());
  }
  return (
    <main className="tp-page tp-page--wide" dir={he ? "rtl" : "ltr"} lang={lang}>
      <header className="tp-pagehead">
        <div className="tp-pagehead__text">
          <p>{he ? "דפים" : "Pages"}</p>
          <h1 className="tp-pagehead__title">{he ? "דף חדש" : "New page"}</h1>
          <p>
            {DATA_BACKEND === "insforge"
              ? he
                ? "בחרו תבנית, כתבו ושמרו בדפים שלכם. טעינה מחדש מוחקת טיוטה שלא נשמרה."
                : "Choose a template, write, then save to your pages. Reloading clears an unsaved draft."
              : he
                ? "טיוטה זמנית בעמוד הזה. אפשר להעתיק אותה לפתק כשתהיה מוכנה."
                : "Draft here, then copy your text into a note. This draft lasts while this page is open."}
          </p>
        </div>
      </header>
      <fieldset disabled={status === "saving" || status === "saved"} className="min-w-0">
        {showOffer && (
          <section className="tp-card" aria-labelledby="template-preview">
            <h2 id="template-preview">
              {he ? "להשתמש בתבנית היומית?" : "Use the Daily template?"}
            </h2>
            <p>
              {he
                ? "אפשר להתחיל עם מתווה ליום ולשנות כל חלק ממנו."
                : "Start with a day plan. You can delete any part of it."}
            </p>
            <ul>
              {templates[0][lang].slice(1).map((section) => (
                <li key={section}>{section}</li>
              ))}
            </ul>
            <button type="button" className="tp-btn tp-btn--primary" onClick={() => startDraft(0)}>
              {he ? "שימוש בתבנית היומית" : "Use Daily template"}
            </button>
            <button
              type="button"
              className="tp-btn tp-btn--ghost"
              onClick={() => setShowOffer(false)}
            >
              {he ? "לא עכשיו" : "Not now"}
            </button>
          </section>
        )}
        <section aria-labelledby="choose-template">
          <h2 id="choose-template">{he ? "או לבחור תבנית אחרת" : "Or pick another"}</h2>
          <p>{he ? "5 תבניות" : "5 templates"}</p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {templates.map((template, index) => (
              <article key={template.en[0]} className="tp-card">
                <h3>{template[lang][0]}</h3>
                <p>
                  {template[lang].slice(1).join(" · ") ||
                    (he ? "דף ריק. אפשר פשוט לכתוב." : "A blank page. Just write.")}
                </p>
                <button
                  type="button"
                  className="tp-btn"
                  aria-pressed={selected === index}
                  onClick={() => startDraft(index)}
                >
                  {selected === index
                    ? he
                      ? "נבחרה"
                      : "Chosen"
                    : he
                      ? "בחירת התבנית"
                      : "Use this one"}
                </button>
              </article>
            ))}
          </div>
          <button type="button" className="tp-btn tp-btn--ghost" onClick={() => startDraft(4)}>
            {he ? "התחלה מדף ריק" : "Start a plain note"}
          </button>
        </section>
        {draft && (
          <div className="tp-field">
            <label className="tp-label" htmlFor="new-page-draft">
              {title}
            </label>
            <textarea
              id="new-page-draft"
              ref={editor}
              className="tp-input"
              dir="auto"
              rows={12}
              value={contents}
              onChange={(event) => remember({ selected, bodies: { ...draft.bodies, [selected]: event.target.value } })}
            />
            {DATA_BACKEND === "insforge" && (
              <>
                <button type="button" className="tp-btn tp-btn--primary" onClick={save}>
                  {he ? "שמירת הדף" : "Save page"}
                </button>
                {status === "error" && (
                  <p role="alert">
                    {he ? "השמירה נכשלה. הטיוטה עדיין כאן." : "Could not save. Your draft is still here."}
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </fieldset>
    </main>
  );
}
