"use client";

import Link from "next/link";
import { useState } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { catalog, categories } from "./catalog";

export default function Marketplace() {
  const { lang } = useLocale();
  const [category, setCategory] = useState(0);
  const [sort, setSort] = useState("popular");
  const matches = catalog
    .filter((item) => category === 0 || item.category === category)
    .sort((a, b) => (sort === "popular" ? b.installs - a.installs : b.recent - a.recent));
  return (
    <div className="tp-page tp-page--wide" lang={lang} dir="ltr">
      <header className="tp-pagehead">
        <div className="tp-pagehead__text">
          <h1 className="tp-pagehead__title">Marketplace</h1>
          <p>
            Sample listings from the design. Installation is unavailable.
          </p>
        </div>
      </header>
      <fieldset className="tp-toolbar">
        <legend>Categories</legend>
        {categories.map((label, n) => (
          <button
            key={label}
            type="button"
            className="tp-btn"
            aria-pressed={category === n}
            onClick={() => setCategory(n)}
          >
            {label}
          </button>
        ))}
        <label>
          Sort{" "}
          <select className="tp-input" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="popular">Popular</option>
            <option value="recent">Recent</option>
          </select>
        </label>
      </fieldset>
      <ul className="tp-list">
        {matches.map((item) => (
          <li key={item.slug} className="tp-list-row">
            <div>
              <h2>
                <Link className="tp-site-link" href={`/marketplace/${item.slug}`}>
                  {item.name}
                </Link>
              </h2>
              <p>{item.description}</p>
              <div className="flex flex-wrap gap-2 text-sm text-muted-foreground">
                <span>{categories[item.category]}</span>
                <span>
                  <bdi>{item.installs.toLocaleString("en-US")}</bdi>{" "}
                  sample installs
                </span>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {matches.length === 0 && (
        <output>No sample listings in this category.</output>
      )}
    </div>
  );
}
