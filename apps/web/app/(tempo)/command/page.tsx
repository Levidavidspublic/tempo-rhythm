/**
 * @screen: command
 * @source: docs/design/v3/screens/web/command.html
 * @summary: The command bar as a page: find a screen or an action, then press Enter.
 * @queries: (none)
 * @mutations: notes.create (New page)
 * @auth: required
 */
"use client";

import { useLocale } from "@/components/providers/LocaleProvider";
import { CommandPanel } from "@/components/tempo/CommandPalette";

export default function Page() {
  const { t, lang } = useLocale();
  return (
    <div className="tp-page tp-page--narrow" data-component="PageLayout">
      <header className="tp-pagehead" data-component="PageHeader">
        <div className="tp-pagehead__text">
          <h1 className="tp-pagehead__title">{t("cmd.page.title")}</h1>
          <p className="tp-pagehead__sub">{t("cmd.page.sub")}</p>
        </div>
      </header>
      <CommandPanel />
      <p className="tp-muted tp-small flex flex-wrap items-center gap-3 px-4">
        <kbd className="rounded-md border bg-card px-2 py-1" dir="ltr">↑ ↓</kbd>
        {lang === "he" ? "מעבר בין תוצאות" : "Move between results"}
        <kbd className="rounded-md border bg-card px-2 py-1" dir="ltr">Enter</kbd>
        {lang === "he" ? "פתיחת הבחירה" : "Open selection"}
      </p>
    </div>
  );
}
