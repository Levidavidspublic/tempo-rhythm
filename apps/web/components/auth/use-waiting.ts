"use client";

import { useEffect, useState } from "react";
import { callAccess } from "@/lib/access/client";

const EVERY_MS = 30_000;

/** While someone waits, asks now and then whether they are in. The proxy decides again when Tempo opens. */
export function useWaiting(waiting: boolean) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
    if (!waiting) return;
    let gone = false;
    async function look() {
      if (document.visibilityState !== "visible") return;
      try {
        const { state } = await callAccess<{ state?: string }>("me");
        if (gone) return;
        setFailed(false);
        if (state === "in") window.location.replace("/today");
      } catch {
        if (!gone) setFailed(true);
      }
    }
    const timer = setInterval(look, EVERY_MS);
    document.addEventListener("visibilitychange", look);
    return () => {
      gone = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [waiting]);
  return waiting && failed;
}
