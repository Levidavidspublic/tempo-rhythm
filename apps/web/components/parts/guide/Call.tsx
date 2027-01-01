"use client";
import { useSyncExternalStore } from "react";
import { copy } from "@/lib/parts/guide/copy";
import { show, size, watch } from "@/lib/parts/guide/shown";

/** The way back, in Settings and in the Coach's settings. */
export default function Call({ lang = "en" }: { lang?: "en" | "he" }) {
  const shown = useSyncExternalStore(watch, size, () => "small" as const);
  const words = copy[lang];
  return (
    <section data-guide-call="">
      <label style={{ minHeight: 44, display: "flex", alignItems: "center", gap: "0.6rem" }}>
        <input type="checkbox" checked={shown !== "gone"} onChange={(event) => show(event.target.checked ? "small" : "gone")} />
        {words.call}
      </label>
      <small>{words.callHint}</small>
    </section>
  );
}
