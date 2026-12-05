"use client";

import Link from "next/link";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { catalog } from "../catalog";

export function PluginDetail({ listing }: { listing: (typeof catalog)[number] }) {
  const { lang } = useLocale();
  const i = lang === "he" ? 1 : 0;
  return (
    <div className="tp-page" lang={lang} dir={i ? "rtl" : "ltr"}>
      <Link className="tp-site-link" href="/marketplace">
        {i ? "קטלוג תוספים" : "Marketplace"}
      </Link>
      <header className="tp-pagehead">
        <div className="tp-pagehead__text">
          <h1 className="tp-pagehead__title">{listing.name[i]}</h1>
          <p>{i ? "תוסף לדוגמה" : "Sample plugin"}</p>
        </div>
      </header>
      <section className="tp-card">
        <h2>{i ? "מה עושה התוסף" : "What this plugin does"}</h2>
        <p>{listing.description[i]}</p>
      </section>
      <section className="tp-card">
        <h2>{i ? "הרשאות" : "Permissions"}</h2>
        {listing.permissions.length ? (
          <ul>
            {listing.permissions.map((permission) => (
              <li key={permission[0]}>{permission[i]}</li>
            ))}
          </ul>
        ) : (
          <p>{i ? "לא פורטו הרשאות בדוגמה הזאת." : "This sample does not specify permissions."}</p>
        )}
        <p>
          {i
            ? "התקנה לא זמינה. לא ניתנות הרשאות."
            : "Installation is unavailable. No permissions are granted."}
        </p>
      </section>
    </div>
  );
}
