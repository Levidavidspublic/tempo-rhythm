"use client";

import { useRef, useState } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";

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

export default function NewPage() {
  const { lang } = useLocale();
  const he = lang === "he";
  const [selected, select] = useState(0);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [editing, edit] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const [title, ...sections] = templates[selected][lang];
  const contents = drafts[selected] ?? sections.map((section) => `## ${section}\n`).join("\n");
  return (
    <main className="tp-page tp-page--wide" dir={he ? "rtl" : "ltr"} lang={lang}>
      <header className="tp-pagehead">
        <div className="tp-pagehead__text">
          <p>{he ? "דפים" : "Pages"}</p>
          <h1 className="tp-pagehead__title">{he ? "דף חדש" : "New page"}</h1>
          <p>
            {he
              ? "טיוטה זמנית בעמוד הזה. אפשר להעתיק אותה לפתק כשתהיה מוכנה."
              : "Draft here, then copy your text into a note. This draft lasts while this page is open."}
          </p>
        </div>
      </header>
      <section className="tp-card" aria-labelledby="template-preview">
        <h2 id="template-preview">{title}</h2>
        <ul>
          {sections.map((section) => (
            <li key={section}>{section}</li>
          ))}
        </ul>
        <button
          type="button"
          className="tp-btn tp-btn--primary"
          onClick={() => {
            edit(true);
            requestAnimationFrame(() => editor.current?.focus());
          }}
        >
          {he ? "כתיבה בתבנית הזאת" : "Write with this template"}
        </button>
      </section>
      <fieldset className="tp-card">
        <legend>{he ? "בחירת תבנית" : "Choose a template"}</legend>
        {templates.map((template, index) => (
          <label key={template.en[0]} className="tp-list-row">
            <input
              type="radio"
              name="template"
              checked={selected === index}
              onChange={() => {
                select(index);
                edit(false);
              }}
            />
            <span>{template[lang][0]}</span>
          </label>
        ))}
      </fieldset>
      {editing && (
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
            onChange={(event) => setDrafts({ ...drafts, [selected]: event.target.value })}
          />
        </div>
      )}
    </main>
  );
}
