"use client";

import { useLocale } from "@/components/providers/LocaleProvider";

// InsForge and practice render this route in FlowEntry. Keep legacy access gated.
export default function Page() {
  const { lang } = useLocale();
  return (
    <a className="tp-btn" href="/sign-in">
      {lang === "he" ? "כניסה לטמפו" : "Open Tempo Flow"}
    </a>
  );
}
