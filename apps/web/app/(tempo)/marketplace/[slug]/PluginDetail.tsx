"use client";

import Link from "next/link";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { catalog } from "../catalog";

export function PluginDetail({ listing }: { listing: (typeof catalog)[number] }) {
  const { lang } = useLocale();
  const i = lang === "he" ? 1 : 0;
  return (
    <div className="tp-page" lang={lang} dir={i ? "rtl" : "ltr"}>
      <Link className="tp-btn tp-btn--secondary min-h-11 justify-self-start" href="/marketplace">
        {i ? "קטלוג תוספים" : "Marketplace"}
      </Link>
      <header className="tp-pagehead">
        <div className="tp-pagehead__text">
          <h1 className="tp-pagehead__title">{listing.name[i]}</h1>
          <p>{i ? "תוסף לדוגמה" : "Sample plugin"}</p>
          {listing.slug === "weekly-reset" && (
            <p>{i ? "מאת North Studio · גרסה 1.2" : "By North Studio · Version 1.2"}</p>
          )}
        </div>
      </header>
      <div className="grid items-start gap-4 md:grid-cols-2">
      <section className="tp-surface">
        <h2>{i ? "מה עושה התוסף" : "What this plugin does"}</h2>
        <p>
          {listing.slug === "weekly-reset"
            ? i
              ? "פותח דף קצר לתחילת השבוע עם המבט קדימה, ומוסיף שלוש שורות לדף היום."
              : "Opens a short Sunday page with the week ahead and adds three lines to Today."
            : listing.description[i]}
        </p>
      </section>
      <section className="tp-surface">
        <h2>{i ? "הרשאות" : "Permissions"}</h2>
        {listing.permissions.length ? (
          <ul className="list-disc space-y-2 ps-5">
            {listing.permissions.map((permission) => (
              <li key={permission[0]}>{permission[i]}</li>
            ))}
          </ul>
        ) : (
          <p>{i ? "לא פורטו הרשאות בדוגמה הזאת." : "This sample does not specify permissions."}</p>
        )}
        <p className="rounded-xl bg-muted p-4">
          {i
            ? "התקנה לא זמינה. לא ניתנות הרשאות."
            : "Installation is unavailable. No permissions are granted."}
        </p>
      </section>
      </div>
    </div>
  );
}
