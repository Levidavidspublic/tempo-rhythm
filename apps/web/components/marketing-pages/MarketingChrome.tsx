"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useLocale } from "@/components/providers/LocaleProvider";
import { TpIcon, TpIconSprite } from "@/components/tempo/TpIcon";
import { useOnline } from "@/lib/useOnline";

type Current = "about" | "about-amit" | "changelog" | "pricing";

/**
 * The marketing pages' header and footer (docs/design/v3/screens/web/about.html,
 * changelog.html): SiteHeader, the page's own main, SiteFooter. Solid, not glass.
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
    <>
      {/* No app shell here, so the page draws the icon sprite itself. */}
      <TpIconSprite />
      <a className="tp-skip" href="#main" style={{ minHeight: 44, minWidth: 44 }}>
        {t("mk.skip")}
      </a>
      <header className="tp-site-header" data-component="SiteHeader">
        <div className="tp-container tp-site-header__inner">
          <Link className="tp-site-header__brand" href="/" style={{ minHeight: 44, minWidth: 44 }}>
            {t("mk.brand")}
          </Link>
          <nav className="tp-site-nav" aria-label={t("mk.nav")}>
            <Link
              className="tp-site-link tp-site-link--wide"
              href="/pricing"
              aria-current={current === "pricing" ? "page" : undefined}
            >
              {t("mk.pricing")}
            </Link>
            <Link
              className="tp-site-link tp-site-link--wide"
              href="/about"
              aria-current={current === "about" ? "page" : undefined}
            >
              {t("mk.about")}
            </Link>
            <Link
              className="tp-site-link tp-site-link--wide"
              href="/about/amit"
              aria-current={current === "about-amit" ? "page" : undefined}
            >
              {t("mk.aboutMe")}
            </Link>
            <Link className="tp-site-link tp-site-link--wide" href="/contact">
              {t("mk.contact")}
            </Link>
            <Link className="tp-site-link" href="/sign-in">
              {t("mk.signin")}
            </Link>
          </nav>
        </div>
      </header>

      <main id="main" className={`tp-container ${mainClassName}`} tabIndex={-1}>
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

      <footer className="tp-site-footer" data-component="SiteFooter">
        <div className="tp-container tp-site-footer__inner">
          <nav className="tp-site-footer__links" aria-label={t("mk.foot")}>
            <Link className="tp-site-link" href="/terms">
              {t("mk.terms")}
            </Link>
            <Link className="tp-site-link" href="/privacy">
              {t("mk.privacy")}
            </Link>
            <Link
              className="tp-site-link"
              href="/about"
              aria-current={current === "about" ? "page" : undefined}
            >
              {t("mk.about")}
            </Link>
            <Link
              className="tp-site-link"
              href="/about/amit"
              aria-current={current === "about-amit" ? "page" : undefined}
            >
              {t("mk.aboutMe")}
            </Link>
            <Link
              className="tp-site-link"
              href="/pricing"
              aria-current={current === "pricing" ? "page" : undefined}
            >
              {t("mk.pricing")}
            </Link>
            <Link className="tp-site-link" href="/contact">
              {t("mk.contact")}
            </Link>
            <a
              className="tp-site-link"
              href="https://github.com/Levidavidspublic/tempo-rhythm"
              target="_blank"
              rel="noopener noreferrer"
            >
              {t("mk.github")}
            </a>
          </nav>
          <p className="tp-site-footer__small">{t("mk.small")}</p>
        </div>
      </footer>
    </>
  );
}
