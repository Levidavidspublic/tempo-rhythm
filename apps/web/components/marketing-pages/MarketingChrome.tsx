"use client";

import "@tempo/ui/theme/tempo-flow-tokens.css";
import "./front.css";
import "./night.css";
import Link from "next/link";
import type { ReactNode } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { TpIcon, TpIconSprite } from "@/components/tempo/TpIcon";
import { Button } from "@/components/ui/button";
import { useOnline } from "@/lib/useOnline";
import { Mark } from "./Mark";

type Current = "about" | "changelog" | "pricing";

/**
 * The marketing pages' header and footer around the page's own main, in the look of "/".
 */
export function MarketingChrome({
  current,
  mainClassName,
  offline,
  children,
}: {
  current: Current;
  mainClassName: string;
  /** The page's offline notice (shown only while offline). */
  offline: { title: string; body: string; className: string };
  children: ReactNode;
}) {
  const { t } = useLocale();
  const online = useOnline();
  return (
    <div className="front" data-tempo-flow="">
      {/* No app shell here, so the page draws the icon sprite itself. */}
      <TpIconSprite />
      <a className="tp-skip" href="#main">
        {t("mk.skip")}
      </a>
      <header className="front-wrap front-head" data-component="SiteHeader">
        <Link className="front-brand" href="/">
          <Mark />
          {t("mk.brand")}
        </Link>
        <nav className="flex" aria-label={t("mk.nav")}>
          <Button asChild variant="ghost" size="touch" className="front-wide">
            <Link href="/#features">{t("mk.what")}</Link>
          </Button>
          <Button asChild variant="ghost" size="touch" className="front-wide">
            <Link href="/#pricing" aria-current={current === "pricing" ? "page" : undefined}>
              {t("mk.pricing")}
            </Link>
          </Button>
          <Button asChild variant="ghost" size="touch" className="front-wide">
            <Link href="/about" aria-current={current === "about" ? "page" : undefined}>
              {t("mk.about")}
            </Link>
          </Button>
          <Button asChild variant="ghost" size="touch">
            <Link href="/sign-in">{t("mk.signin")}</Link>
          </Button>
        </nav>
      </header>

      <main id="main" className={`front-wrap ${mainClassName}`} tabIndex={-1}>
        {online ? null : (
          <output
            className={`tp-notice tp-offline ${offline.className}`}
            data-tone="caution"
            data-component="StateOffline"
          >
            <span className="tp-notice__icon">
              <TpIcon name="wifi-off" />
            </span>
            <span className="tp-notice__text">
              <span className="tp-notice__title">{offline.title}</span> <span>{offline.body}</span>
            </span>
          </output>
        )}
        {children}
      </main>

      <footer className="front-wrap" data-component="SiteFooter">
        <div className="front-foot">
          <nav aria-label={t("mk.foot")}>
            <Button asChild variant="ghost" size="touch">
              <Link href="/terms">{t("mk.terms")}</Link>
            </Button>
            <Button asChild variant="ghost" size="touch">
              <Link href="/privacy">{t("mk.privacy")}</Link>
            </Button>
            <Button asChild variant="ghost" size="touch">
              <Link href="/contact">{t("mk.contact")}</Link>
            </Button>
            <Button asChild variant="ghost" size="touch">
              <Link href="/changelog" aria-current={current === "changelog" ? "page" : undefined}>
                {t("mk.changelog")}
              </Link>
            </Button>
          </nav>
          <p className="front-quiet">{t("mk.small")}</p>
        </div>
      </footer>
    </div>
  );
}
