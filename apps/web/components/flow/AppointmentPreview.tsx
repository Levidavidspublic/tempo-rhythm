"use client";

import { useRef, useState } from "react";

const sections = [
  ["say", "What I want to say"],
  ["ask", "What I want to ask"],
  ["changed", "What changed"],
] as const;

/** A selected excerpt from the person's own notes. Keep its ID stable across reordering. */
export type AppointmentLine = {
  id: string;
  section: (typeof sections)[number][0];
  text: string;
  place: string;
};

export function AppointmentPreview({ lines }: { lines: readonly AppointmentLine[] }) {
  const [removed, setRemoved] = useState<string[]>([]);
  const [large, setLarge] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const visible = lines.filter(
    (line) => line.text.trim() && line.place.trim() && !removed.includes(line.id)
  );

  return (
    <article className="appointment" data-large={large} aria-label="Appointment">
      <style>{styles}</style>
      <h2 tabIndex={-1} ref={title}>
        Appointment
      </h2>
      <div className="visit-tools">
        <button type="button" aria-pressed={large} onClick={() => setLarge(!large)}>
          Large text
        </button>
        {removed.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setRemoved((ids) => ids.slice(0, -1));
              title.current?.focus();
            }}
          >
            Undo removal
          </button>
        )}
        <button
          type="button"
          className="visit-print"
          disabled={!visible.length}
          onClick={() => window.print()}
        >
          Print
        </button>
        {lines.some((line) => line.text.trim() && !line.place.trim()) && (
          <span>Lines without a source were left out.</span>
        )}
        <output>
          {removed.length === 1 ? "1 line removed." : removed.length > 1 && `${removed.length} lines removed.`}
        </output>
      </div>
      {!visible.length && (
        <output>
          {removed.length
            ? "No lines left on this page."
            : "Choose lines with a source in your notes."}
        </output>
      )}
      {sections.map(([key, heading]) => (
        <section key={key} aria-label={heading}>
          <h3>{heading}</h3>
          {visible
            .filter((line) => line.section === key)
            .map((line, index) => (
              <div className="visit-line" key={line.id}>
                <div>
                  <p dir="auto">{line.text}</p>
                  <small>
                    From <bdi>{line.place}</bdi>
                  </small>
                </div>
                {!large && (
                  <button
                    type="button"
                    aria-label={`Remove line ${index + 1} from ${heading}`}
                    onClick={() => {
                      setRemoved((ids) => [...ids, line.id]);
                      title.current?.focus();
                    }}
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
        </section>
      ))}
    </article>
  );
}

const styles = `
.appointment {
  max-width: 42rem;
  margin-inline: auto;
  padding: clamp(1rem, 4vw, 2rem);
  background: var(--tp-paper, Canvas);
  color: var(--tp-ink, CanvasText);
  overflow-wrap: anywhere;
  line-height: 1.5;
}
.appointment :is(.visit-tools, .visit-line) {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: .75rem;
  margin-block: 1rem;
}
.appointment section {
  border-top: 1px solid var(--tp-line, currentColor);
  padding-block: 1rem;
}
.appointment .visit-line > div { flex: 1 1 12rem; min-width: 0; }
.appointment :is(p, bdi) { white-space: pre-wrap; margin: 0; }
.appointment .visit-line small { font-size: .9em; color: var(--tp-ink-muted, inherit); }
.appointment button { font: inherit; min-height: 44px; padding-inline: .8em; }
.appointment button[aria-pressed=true] { box-shadow: inset 0 0 0 2px currentColor; }
.appointment .visit-tools button.visit-print:enabled {
  margin-inline-start: auto;
  background: var(--tp-accent, Highlight);
  color: var(--tp-on-accent, HighlightText);
}
@media screen {
  .appointment[data-large=true] section { font-size: 1.5em; }
}
@media print {
  /* Exclude surrounding notes and shell controls, including when printing by keyboard. */
  body:has(.appointment) :not(.appointment, .appointment *, :has(.appointment)),
  .appointment :is(.visit-tools, button) { display: none !important; }
  /* Let the sheet paginate through the viewport-sized workspace and scroll panes. */
  html:has(.appointment), body:has(.appointment), body :has(.appointment) {
    height: auto !important;
    max-height: none !important;
    overflow: visible !important;
    display: block !important;
    min-height: 0 !important;
    margin: 0 !important;
    padding: 0 !important;
    color-scheme: light;
  }
  .tf:has(.appointment)::before, .tf:has(.appointment)::after { content: none; }
  .appointment, .appointment * { color: CanvasText !important; background: Canvas !important; }
  .appointment { padding: 0; font-size: 12pt; }
  .appointment section { display: block !important; padding-block: .5em; }
  .appointment h3 { break-after: avoid; }
  .appointment .visit-line { break-inside: avoid; margin-block: .5em; }
}
`;
