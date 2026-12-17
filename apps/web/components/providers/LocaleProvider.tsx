"use client";

import { createContext, type ReactNode, useContext } from "react";
import { translate, type MessageKey } from "@/lib/i18n";

const english = {
  lang: "en" as const,
  dir: "ltr" as const,
  t: (key: MessageKey) => translate("en", key),
};
const LocaleContext = createContext<typeof english | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  return <LocaleContext.Provider value={english}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error("useLocale must be used inside <LocaleProvider>");
  return ctx;
}
