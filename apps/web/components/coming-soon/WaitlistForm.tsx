"use client";

import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { dirFor, type Lang, resolveLang } from "@/lib/i18n";

type Status = "idle" | "sending" | "joined" | "error" | "limited";

const copy = {
  en: {
    email: "Your email",
    company: "Company",
    join: "Join the waitlist",
    consent:
      "By joining, you agree that Tempo Flow can save your email and use it to send one message when your spot opens. We use a browser cookie to limit repeat submissions.",
    joined: "You're on the list. We'll send one email when your spot opens.",
    limited: "Too many attempts. Please try again in a few minutes.",
    error: "That didn't go through. Try again in a moment.",
  },
  he: {
    email: "כתובת האימייל שלכם",
    company: "חברה",
    join: "הצטרפו לרשימת ההמתנה",
    consent:
      "בהצטרפות לרשימה אתם מסכימים ש־Tempo Flow תשמור את כתובת האימייל שלכם ותשלח לכם הודעה אחת כשיתפנה מקום. אנחנו משתמשים בעוגייה בדפדפן כדי להגביל ניסיונות חוזרים.",
    joined: "אתם ברשימה. נשלח לכם מייל אחד כשיתפנה מקום.",
    limited: "היו יותר מדי ניסיונות. נסו שוב בעוד כמה דקות.",
    error: "הבקשה לא עברה. נסו שוב בעוד רגע.",
  },
};

export function waitlistResult(response: Pick<Response, "ok" | "status">): Status {
  if (response.status === 429) return "limited";
  return response.ok ? "joined" : "error";
}

const SANS = "'Source Sans 3',sans-serif";

/**
 * The join form from the design export (public-coming-soon.html, hero).
 * Posts the email to /api/waitlist. The success line is the export's; the "sending" and
 * "try again" states are not in the export.
 */
export function WaitlistForm({ note }: { note: ReactNode }) {
  const [status, setStatus] = useState<Status>("idle");

  // The public surface has no LocaleProvider. The app also updates <html lang> after hydration.
  const [lang, setLang] = useState<Lang>("en");
  useEffect(() => {
    const root = document.documentElement;
    setLang(resolveLang(new URLSearchParams(window.location.search).get("lang"), root.lang));
    const observer = new MutationObserver(() => setLang(resolveLang(root.lang, null)));
    observer.observe(root, { attributes: true, attributeFilter: ["lang"] });
    return () => observer.disconnect();
  }, []);

  /** Posts the email to /api/waitlist and sets the joined or error state. Ignores a second submit while one is sending. */
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "sending") {
      return;
    }
    const data = new FormData(event.currentTarget);
    setStatus("sending");
    try {
      const request = {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: data.get("email"), company: data.get("company") }),
      };
      const first = await fetch("/api/waitlist", request);
      const response = first.status === 428 ? await fetch("/api/waitlist", request) : first;
      setStatus(waitlistResult(response));
    } catch {
      setStatus("error");
    }
  }

  return <WaitlistView lang={lang} note={note} status={status} onSubmit={onSubmit} />;
}

export function WaitlistView({
  lang,
  note,
  status,
  onSubmit,
}: {
  lang: Lang;
  note: ReactNode;
  status: Status;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const text = copy[lang];
  return (
    <div lang={lang} dir={dirFor(lang)}>
      <form
        data-join=""
        onSubmit={onSubmit}
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "12px",
          alignItems: "flex-end",
          maxWidth: "520px",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: "1 1 260px" }}>
          <label
            htmlFor="tf-email-hero"
            style={{
              fontFamily: SANS,
              fontSize: "15px",
              fontWeight: "500",
              color: "var(--tp-ink)",
            }}
          >
            {text.email}
          </label>
          <input
            id="tf-email-hero"
            className="tf-field"
            name="email"
            type="email"
            dir="ltr"
            autoComplete="email"
            aria-describedby="tf-waitlist-consent"
            placeholder="you@example.com"
            required
            maxLength={254}
            style={{
              height: "48px",
              boxSizing: "border-box",
              padding: "0 16px",
              border: "1.5px solid var(--tp-line-control)",
              borderRadius: "10px",
              background: "var(--tp-input)",
              fontFamily: SANS,
              fontSize: "17px",
              color: "var(--tp-ink)",
            }}
          />
        </div>
        {/* Left empty by people; filled by form-filling scripts. Hidden from sight and from assistive tech. */}
        <div className="tf-trap" aria-hidden="true">
          <label htmlFor="tf-company-hero">{text.company}</label>
          <input id="tf-company-hero" name="company" type="text" tabIndex={-1} autoComplete="off" />
        </div>
        <button
          type="submit"
          className="tf-shine"
          aria-disabled={status === "sending"}
          style={{
            height: "48px",
            padding: "0 22px",
            border: "none",
            borderRadius: "999px",
            background: "var(--tp-accent)",
            color: "var(--tp-on-accent)",
            fontFamily: SANS,
            fontSize: "17px",
            fontWeight: "600",
            cursor: "pointer",
          }}
        >
          {text.join}
        </button>
      </form>
      <p id="tf-waitlist-consent" style={{ color: "var(--tp-ink-muted)" }}>
        {text.consent}
      </p>
      <div data-joined="" hidden={status !== "joined"}>
        {/* biome-ignore lint/a11y/useSemanticElements: the export's markup; a paragraph keeps its block layout */}
        <p
          role="status"
          style={{
            margin: "12px 0 0",
            fontFamily: SANS,
            fontSize: "16px",
            color: "var(--tp-done)",
          }}
        >
          {text.joined}
        </p>
      </div>
      <div hidden={status !== "error" && status !== "limited"}>
        <p
          role="alert"
          style={{ margin: "12px 0 0", fontFamily: SANS, fontSize: "16px", color: "var(--tp-ink)" }}
        >
          {status === "limited" ? text.limited : text.error}
        </p>
      </div>
      <p
        style={{
          margin: "14px 0 0",
          fontFamily: SANS,
          fontSize: "15px",
          color: "var(--tp-ink-muted)",
        }}
      >
        {lang === "he" && note === "No spam, ever." ? "בלי ספאם, אף פעם." : note}
      </p>
    </div>
  );
}
