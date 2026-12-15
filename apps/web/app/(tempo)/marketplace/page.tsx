"use client";

import Link from "next/link";
import { useState } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { catalog, categories } from "./catalog";

export default function Marketplace() {
  const { lang } = useLocale();
  const i = lang === "he" ? 1 : 0;
  const [category, setCategory] = useState(0);
  const [sort, setSort] = useState("popular");
  const matches = catalog
    .filter((item) => category === 0 || item.category === category)
    .sort((a, b) => (sort === "popular" ? b.installs - a.installs : b.recent - a.recent));
  return (
    <div className="tp-page tp-page--wide" lang={lang} dir={i ? "rtl" : "ltr"}>
      <header className="tp-pagehead">
        <div className="tp-pagehead__text">
          <h1 className="tp-pagehead__title">{i ? "קטלוג תוספים" : "Marketplace"}</h1>
          <p>
            {i
              ? "דוגמאות מהעיצוב. אין התקנה של תוספים."
              : "Sample listings from the design. Installation is unavailable."}
          </p>
        </div>
      </header>
      <fieldset className="tp-card flex min-w-0 flex-wrap items-center gap-2">
        <legend>{i ? "קטגוריות" : "Categories"}</legend>
        {categories.map((label, n) => (
          <button
            key={label[0]}
            type="button"
            className={category === n ? "tp-btn tp-btn--primary min-h-11" : "tp-btn tp-btn--secondary min-h-11"}
            aria-pressed={category === n}
            onClick={() => setCategory(n)}
          >
            {label[i]}
          </button>
        ))}
        <label>
          {i ? "מיון" : "Sort"}{" "}
          <select className="tp-input" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="popular">{i ? "פופולרי" : "Popular"}</option>
            <option value="recent">{i ? "אחרונים" : "Recent"}</option>
          </select>
        </label>
      </fieldset>
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {matches.map((item) => (
          <li key={item.slug} className="tp-card min-w-0 wrap-anywhere">
            <div>
              <h2>
                <Link className="tp-site-link" href={`/marketplace/${item.slug}`}>
                  {item.name[i]}
                </Link>
              </h2>
              <p className="my-3">{item.description[i]}</p>
              <div className="flex flex-wrap gap-2 text-sm text-muted-foreground">
                <span>{categories[item.category][i]}</span>
                <span>
                  <bdi>{item.installs.toLocaleString(i ? "he-IL" : "en-US")}</bdi>{" "}
                  {i ? "התקנות לדוגמה" : "sample installs"}
                </span>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {matches.length === 0 && (
        <output>{i ? "אין דוגמאות בקטגוריה הזאת." : "No sample listings in this category."}</output>
      )}
    </div>
  );
}
