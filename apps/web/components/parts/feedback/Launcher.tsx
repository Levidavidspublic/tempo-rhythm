"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MessageSquareMore } from "lucide-react";
import { question } from "../../../lib/parts/feedback/question";
import type { Report } from "../../../lib/parts/feedback/model";
import "./launcher.css";

type Form = typeof import("./Feedback").default;

// Keep the editor and picture tools out of the signed-in page's initial requests.
export default function Launcher({ uid, page, requested, onOpen }: {
  uid: string;
  page: string;
  requested: boolean;
  onOpen: () => void;
}) {
  const [Feedback, setForm] = useState<Form>();
  const [failed, setFailed] = useState(false);
  const [host, mount] = useState<Element>();
  const [active, activate] = useState(false);
  const [clicked, click] = useState(false);
  const [label, name] = useState("Something is off");
  const error = useRef<Report["error"]>("none");
  // Warm the editor after page load. A rejected lazy component would rethrow
  // on every render and unmount the page containing the unfinished draft.
  const load = useCallback(() => {
    void import("./Feedback").then(
      form => setForm(() => form.default),
      () => setFailed(true),
    );
  }, []);
  useEffect(() => {
    if (Feedback) return;
    if (active || requested || clicked || document.readyState === "complete") load();
    else window.addEventListener("load", load);
    window.addEventListener("online", load);
    return () => {
      window.removeEventListener("load", load);
      window.removeEventListener("online", load);
    };
  }, [Feedback, active, requested, clicked, load]);

  useEffect(() => {
    if (active) return;
    mount(document.querySelector('[data-look-slot="feedback"]') ?? document.querySelector("[data-tempo-flow] .topbar") ?? document.body);
    const check = () => {
      try {
        if (Object.keys(localStorage).some(k => k.startsWith("feedback:" + uid + ":"))) activate(true);
      } catch {
        // The form explains unavailable storage when opened.
      }
    };
    try {
      const key = "feedback-days:" + uid;
      const start = Number(localStorage.getItem(key)) || Date.now();
      localStorage.setItem(key, String(start));
      const day = question(start, Number(localStorage.getItem(key + "-last")), Date.now());
      if (day && localStorage.getItem(key + "-off") !== "yes")
        name(day === 3 ? "How is Tempo?" : "What could be better?");
    } catch {
      // Asking on day three or ten requires a remembered start date.
    }
    const script = () => { error.current = "script"; };
    const promise = () => { error.current = "promise"; };
    check();
    window.addEventListener("online", check);
    window.addEventListener("error", script);
    window.addEventListener("unhandledrejection", promise);
    return () => {
      window.removeEventListener("online", check);
      window.removeEventListener("error", script);
      window.removeEventListener("unhandledrejection", promise);
    };
  }, [uid, active]);

  if (!host) return null;
  const opening = clicked || requested;
  const retry = failed && opening;
  const title = retry ? "Retry feedback" : page === "coach" ? "Something is off" : label;
  if (!Feedback || (!active && !opening)) return createPortal(
    <div data-feedback="">
      <button type="button" className="feedback-launch" aria-haspopup="dialog"
        aria-label={title} title={title} onClick={() => clicked ? load() : click(true)}>
        {retry ? <output>{title}</output> : <>
          <MessageSquareMore size={22} aria-hidden="true" />
          <bdi>{title}</bdi>
        </>}
      </button>
    </div>, host
  );
  return <Feedback uid={uid} page={page} requested={opening} priorError={error} retryOnMount={active}
    onOpen={() => { activate(true); click(false); onOpen(); }} />;
}
