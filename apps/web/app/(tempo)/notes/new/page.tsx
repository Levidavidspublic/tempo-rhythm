"use client";

import { WritingArea } from "@/components/coach-crisis/WritingField";
import { useRef, useState } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";

const templates = [
  {
    en: ["Daily page", "Intention", "Energy check-in", "Top three tasks", "End of day"],
  },
  {
    en: ["Weekly page", "This week's intentions", "Tasks by day"],
  },
  {
    en: ["Project page", "Status", "Goals", "Linked pages", "Tasks"],
  },
  {
    en: ["Weekend reset", "Kitchen", "Packing", "Short note"],
  },
  { en: ["Plain note"] },
];

export default function NewPage() {
  const { lang } = useLocale();
  const [selected, select] = useState(0);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [editing, edit] = useState(false);
  const [showOffer, setShowOffer] = useState(true);
  const editor = useRef<HTMLTextAreaElement>(null);
  const [title, ...sections] = templates[selected].en;
  const contents = drafts[selected] ?? sections.map((section) => `## ${section}\n`).join("\n");
  function startDraft(index: number) {
    select(index);
    edit(true);
    requestAnimationFrame(() => editor.current?.focus());
  }
  return (
    <main className="tp-page tp-page--wide" dir="ltr" lang={lang}>
      <header className="tp-pagehead">
        <div className="tp-pagehead__text">
          <p>Pages</p>
          <h1 className="tp-pagehead__title">New page</h1>
          <p>
            Draft here, then copy your text into a note. This draft lasts while this page is open.
          </p>
        </div>
      </header>
      {showOffer && (
        <section className="tp-card" aria-labelledby="template-preview">
          <h2 id="template-preview">Use the Daily template?</h2>
          <p>
            Start with a day plan. You can delete any part of it.
          </p>
          <ul>
            {templates[0].en.slice(1).map((section) => (
              <li key={section}>{section}</li>
            ))}
          </ul>
          <button type="button" className="tp-btn tp-btn--primary" onClick={() => startDraft(0)}>
            Use Daily template
          </button>
          <button
            type="button"
            className="tp-btn tp-btn--ghost"
            onClick={() => setShowOffer(false)}
          >
            Not now
          </button>
        </section>
      )}
      <section aria-labelledby="choose-template">
        <h2 id="choose-template">Or pick another</h2>
        <p>5 templates</p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {templates.map((template, index) => (
            <article key={template.en[0]} className="tp-card">
              <h3>{template.en[0]}</h3>
              <p>
                {template.en.slice(1).join(" · ") ||
                  ("A blank page. Just write.")}
              </p>
              <button
                type="button"
                className="tp-btn"
                aria-pressed={selected === index}
                onClick={() => startDraft(index)}
              >
                {selected === index
                  ? "Chosen"
                  : "Use this one"}
              </button>
            </article>
          ))}
        </div>
        <button type="button" className="tp-btn tp-btn--ghost" onClick={() => startDraft(4)}>
          Start a plain note
        </button>
      </section>
      {editing && (
        <div className="tp-field">
          <label className="tp-label" htmlFor="new-page-draft">
            {title}
          </label>
          <WritingArea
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
