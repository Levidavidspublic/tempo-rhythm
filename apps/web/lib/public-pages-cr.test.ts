import { describe, expect, mock, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Compare } from "../components/coming-soon/sections/Compare";
import { Hero } from "../components/coming-soon/sections/Hero";
import { LocaleProvider } from "../components/providers/LocaleProvider";
import { aboutAmitWords } from "./about-amit-words";
import { aboutWords } from "./about-words";

mock.module("@/lib/useOnline", () => ({
  useOnline: () => false,
}));

const { default: AboutPage } = await import("../app/about/page");
const { default: AmitPage } = await import("../app/about/amit/page");
const { default: PrivacyPage } = await import("../app/privacy/page");
const { default: TermsPage } = await import("../app/terms/page");

const offlineTitle = "You're offline.";
const offlineBody = "This page may not be up to date. It loads again when you're connected.";

function renderPage(Page: () => React.JSX.Element) {
  return renderToStaticMarkup(createElement(LocaleProvider, null, createElement(Page)))
    .replaceAll("&#x27;", "'")
    .replaceAll("&amp;", "&");
}

function currentLinks(html: string) {
  return [...html.matchAll(/<a\b[^>]*aria-current="page"[^>]*>/g)].map((match) => match[0]);
}

function hasCurrent(html: string, href: string) {
  return currentLinks(html).some((tag) => tag.includes(`href="${href}"`));
}

describe("public pages cr", () => {
  test("on /about/amit only the About me links carry aria-current, and /about keeps its About mark", () => {
    const about = renderPage(AboutPage);
    const amit = renderPage(AmitPage);

    const aboutCurrent = currentLinks(about);
    expect(aboutCurrent.length).toBeGreaterThan(0);
    for (const tag of aboutCurrent) expect(tag).toContain('href="/about"');
    expect(hasCurrent(about, "/about")).toBe(true);

    const amitCurrent = currentLinks(amit);
    expect(amitCurrent.length).toBeGreaterThan(0);
    for (const tag of amitCurrent) expect(tag).toContain('href="/about/amit"');
    expect(hasCurrent(amit, "/about")).toBe(false);
    expect(hasCurrent(amit, "/about/amit")).toBe(true);
  });

  test("the offline notice of /about and /about/amit uses the shared offline words", () => {
    expect(aboutWords.offlineTitle).toBe(offlineTitle);
    expect(aboutWords.offlineBody).toBe(offlineBody);
    expect(aboutAmitWords.offlineTitle).toBe(offlineTitle);
    expect(aboutAmitWords.offlineBody).toBe(offlineBody);

    const about = renderPage(AboutPage);
    const amit = renderPage(AmitPage);
    for (const html of [about, amit]) {
      expect(html).toContain(offlineTitle);
      expect(html).toContain(offlineBody);
    }
    expect(about).not.toMatch(
      new RegExp(`tp-notice__title">${aboutWords.p1.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`)
    );
    expect(amit).not.toMatch(
      new RegExp(`tp-notice__title">${aboutAmitWords.p1.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`)
    );
  });

  test("the coming nudge row no longer marks Tempo's cell as a finished feature", () => {
    const html = renderToStaticMarkup(createElement(Compare));
    expect(html).toContain("Nudges you first, in your own words coming next");
    expect(html).toContain("Coming: your words, at the right time");
    expect(html).not.toContain("✓ Your words, at the right time");
    expect(html).toContain("Reminders you set");
    expect(html).toContain("✓ Built for it");
  });

  test("the terms and privacy pages show the 31 December 2026 draft date", () => {
    const terms = renderPage(TermsPage);
    const privacy = renderPage(PrivacyPage);
    for (const html of [terms, privacy]) {
      expect(html).toContain("Draft of 31 December 2026");
      expect(html).not.toContain("Draft of 16 October 2026");
    }
  });

  test("the hero marks both nudge lines as coming next and drops the old lines", () => {
    const html = renderToStaticMarkup(createElement(Hero, { waitlist: null }));
    expect(html).toContain("Coming next: nudges that sound like a friend.");
    expect(html).toContain("Coming next: your words, sent for you.");
    expect(html).not.toContain("Nudges that sound like a friend.");
    expect(html).not.toContain("Your words. Tempo just sends them.");
  });
});
