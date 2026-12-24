"use client";

import { useEffect } from "react";
import { callAccess } from "@/lib/access/client";

const EVERY_MS = 30_000;

/** While someone waits, asks now and then whether they are in. The proxy decides again when Tempo opens. */
export function useWaiting(waiting: boolean) {
  useEffect(() => {
    if (!waiting) return;
    let gone = false;
    async function look() {
      if (document.visibilityState !== "visible") return;
      const { state } = await callAccess<{ state?: string }>("me").catch(() => ({ state: undefined }));
      if (!gone && state === "in") window.location.replace("/today");
    }
    const timer = setInterval(look, EVERY_MS);
    document.addEventListener("visibilitychange", look);
    return () => {
      gone = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [waiting]);
}
