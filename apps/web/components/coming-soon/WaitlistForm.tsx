"use client";

import { WritingInput } from "@/components/coach-crisis/WritingField";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { dirFor, type Lang } from "@/lib/i18n";

type Status = "idle" | "sending" | "joined" | "error" | "limited";

const copy = {
  en: {
    email: "Your email",
    company: "Company",
    join: "Join the waitlist",
    sending: "Joining…",
    consent:
      "By joining, you agree that Tempo Flow can save your email and use it to send one message when your spot opens. We use a browser cookie to limit repeat submissions.",
    joined: "You're on the list. We'll send one email when your spot opens.",
    saved: "The address we saved:",
    close: "Close",
    limited: "Too many attempts. Please try again in a few minutes.",
    error: "That didn't go through. Try again in a moment.",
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
  const [saved, setSaved] = useState("");

  /** Posts the email to /api/waitlist and sets the joined or error state. Ignores a second submit while one is sending. */
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "sending") {
      return;
    }
    const data = new FormData(event.currentTarget);
    setStatus("sending");
    setSaved(String(data.get("email")).trim().toLowerCase());
    try {
      const request = {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: data.get("email"), company: data.get("company") }),
      };
      const first = await fetch("/api/waitlist", request);
      const response = first.status === 428 ? await fetch("/api/waitlist", request) : first;
      // A redirect or a generic 200 page is not a receipt from the waitlist.
      const result = waitlistResult(response);
      if (result === "joined" && (await response.json())?.ok !== true) {
        setStatus("error");
        return;
      }
      setStatus(result);
    } catch {
      setStatus("error");
    }
  }

  return (
    <WaitlistView
      lang="en"
      note={note}
      status={status}
      saved={saved}
      onSubmit={onSubmit}
      onClose={() => setStatus("idle")}
    />
  );
}

export function WaitlistView({
  lang,
  note,
  status,
  saved,
  onSubmit,
  onClose,
}: {
  lang: Lang;
  note: ReactNode;
  status: Status;
  /** The address that was saved, as it stands on the list. */
  saved?: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onClose?: () => void;
}) {
  const text = copy.en;
  // Leave the uncontrolled input editable while scripts load. A disabled
  // default submitter also prevents implicit submission with Enter.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  // On a small phone the answer stands under the first view, and the pressed button is off by then.
  // So the answer gets the focus: it is seen, and a screen reader says it. It stays until it is
  // closed or another address is sent.
  const failed = status === "limited" || status === "error";
  const problem = useRef<HTMLParagraphElement>(null);
  const answer = useRef<HTMLParagraphElement>(null);
  const email = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const message = failed ? problem.current : status === "joined" ? answer.current : null;
    message?.focus({ preventScroll: true });
    message?.parentElement?.scrollIntoView({ block: "nearest" });
  }, [failed, status]);
  return (
    <div lang="en" dir={dirFor("en")}>
      <form
        data-join=""
        method="post"
        onSubmit={onSubmit}
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "12px",
          alignItems: "flex-end",
          maxWidth: "520px",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "6px",
            flex: "1 1 260px",
            minWidth: "0",
          }}
        >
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
          <Input
            ref={email}
            id="tf-email-hero"
            className="tf-field"
            name="email"
            type="email"
            dir="ltr"
            autoComplete="email"
            aria-describedby={failed ? "tf-waitlist-consent tf-waitlist-error" : "tf-waitlist-consent"}
            placeholder="you@example.com"
            required
            maxLength={254}
            // Locked, not disabled, while it is sent: focus stays where it is.
            readOnly={status === "sending"}
            style={{
              width: "100%",
              minWidth: "0",
              height: "auto",
              minHeight: "48px",
              boxSizing: "border-box",
              padding: "8px 16px",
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
          <WritingInput id="tf-company-hero" name="company" type="text" tabIndex={-1} autoComplete="off" />
        </div>
        <Button
          type="submit"
          className="tf-shine"
          disabled={!ready || status === "sending"}
          aria-busy={status === "sending"}
          style={{
            height: "auto",
            minHeight: "48px",
            padding: "8px 22px",
            border: "none",
            borderRadius: "24px",
            background: "var(--tp-accent)",
            color: "var(--tp-on-accent)",
            fontFamily: SANS,
            fontSize: "17px",
            fontWeight: "600",
            cursor: ready && status !== "sending" ? "pointer" : "wait",
          }}
        >
          {status === "sending" ? text.sending : text.join}
        </Button>
      </form>
      <p id="tf-waitlist-consent" style={{ color: "var(--tp-ink-muted)" }}>
        {text.consent}
      </p>
      <div data-joined="" hidden={status !== "joined"}>
        {/* biome-ignore lint/a11y/useSemanticElements: the export's markup; a paragraph keeps its block layout */}
        <p
          role="status"
          ref={answer}
          tabIndex={-1}
          style={{
            margin: "12px 0 0",
            fontFamily: SANS,
            fontSize: "16px",
            color: "var(--tp-done)",
          }}
        >
          {text.joined}
          {saved && (
            <>
              {" "}
              {text.saved} <strong dir="ltr">{saved}</strong>
            </>
          )}
        </p>
        <Button
          type="button"
          className="tf-close"
          onClick={() => {
            onClose?.();
            email.current?.focus();
          }}
        >
          {text.close}
        </Button>
      </div>
      <div hidden={!failed}>
        <p
          role="alert"
          id="tf-waitlist-error"
          ref={problem}
          tabIndex={-1}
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
        {note}
      </p>
    </div>
  );
}
