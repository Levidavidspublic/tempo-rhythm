"use client";

import { WritingContacts } from "../coach-crisis/WritingContacts";
import { watchRanges } from "@/lib/i18n/ranges";
import { useEffect, createContext, type ReactNode, useContext } from "react";
import { translate, type MessageKey } from "@/lib/i18n";

const english = {
  lang: "en" as const,
  dir: "ltr" as const,
  t: (key: MessageKey) => translate("en", key),
};
const LocaleContext = createContext<typeof english | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const nested = useContext(LocaleContext);
  useEffect(watchRanges, []);
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      void navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);
  return <LocaleContext.Provider value={english}>{children}{!nested && <WritingContacts />}</LocaleContext.Provider>;
}

export function useLocale() {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error("useLocale must be used inside <LocaleProvider>");
  return ctx;
}
