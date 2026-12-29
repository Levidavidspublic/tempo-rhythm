"use client";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MessageSquareMore } from "lucide-react";
import { question } from "../../../lib/parts/feedback/question";
import type { Report } from "../../../lib/parts/feedback/model";
import "./launcher.css";

const Feedback = lazy(() => import("./Feedback"));

// Keep the editor and picture tools out of the signed-in page's initial requests.
export default function Launcher({ uid, page, requested, onOpen }: {
  uid: string;
  page: string;
  requested: boolean;
  onOpen: () => void;
}) {
  const [host, mount] = useState<Element>();
  const [active, activate] = useState(false);
  const [clicked, click] = useState(false);
  const [label, name] = useState("Something is off");
  const error = useRef<Report["error"]>("none");
  useEffect(() => {
    if (active) return;
    mount(document.querySelector("[data-tempo-flow] .topbar") ?? document.body);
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
  const title = page === "coach" ? "Something is off" : label;
  const trigger = createPortal(
    <div data-feedback="">
      <button type="button" className="feedback-launch" aria-haspopup="dialog"
        aria-label={title} title={title} onClick={() => click(true)}>
        <MessageSquareMore size={22} aria-hidden="true" />
        <bdi>{title}</bdi>
      </button>
    </div>, host
  );
  if (!active && !clicked && !requested) return trigger;
  return <Suspense fallback={trigger}>
    <Feedback uid={uid} page={page} requested={clicked || requested} priorError={error} retryOnMount={active}
      onOpen={() => { activate(true); click(false); onOpen(); }} />
  </Suspense>;
}
