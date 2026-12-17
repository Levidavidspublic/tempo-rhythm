"use client";

import Link from "next/link";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { catalog } from "../catalog";

export function PluginDetail({ listing }: { listing: (typeof catalog)[number] }) {
  const { lang } = useLocale();
  return (
    <div className="tp-page" lang={lang} dir="ltr">
      <Link className="tp-site-link" href="/marketplace">
        Marketplace
      </Link>
      <header className="tp-pagehead">
        <div className="tp-pagehead__text">
          <h1 className="tp-pagehead__title">{listing.name}</h1>
          <p>Sample plugin</p>
          {listing.slug === "weekly-reset" && (
            <p>By North Studio · Version 1.2</p>
          )}
        </div>
      </header>
      <section className="tp-card">
        <h2>What this plugin does</h2>
        <p>
          {listing.slug === "weekly-reset"
            ? "Opens a short Sunday page with the week ahead and adds three lines to Today."
            : listing.description}
        </p>
      </section>
      <section className="tp-card">
        <h2>Permissions</h2>
        {listing.permissions.length ? (
          <ul>
            {listing.permissions.map((permission) => (
              <li key={permission}>{permission}</li>
            ))}
          </ul>
        ) : (
          <p>This sample does not specify permissions.</p>
        )}
        <p>
          Installation is unavailable. No permissions are granted.
        </p>
      </section>
    </div>
  );
}
