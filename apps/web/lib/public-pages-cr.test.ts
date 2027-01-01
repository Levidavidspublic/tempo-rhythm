import { spawnSync } from "bun";
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import type { Metadata } from "next";
import { NextRequest } from "next/server";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import AmitPage, { metadata as amitMetadata } from "../app/about/amit/page";
import { metadata as aboutMetadata } from "../app/about/layout";
import AboutPage from "../app/about/page";
import { metadata as frontMetadata } from "../app/coming-soon/page";
import { metadata as contactMetadata } from "../app/contact/page";
import { metadata as pricingMetadata } from "../app/pricing/page";
import PrivacyPage, { metadata as privacyMetadata } from "../app/privacy/page";
import TermsPage, { metadata as termsMetadata } from "../app/terms/page";
import { Compare } from "../components/coming-soon/sections/Compare";
import { Demo } from "../components/coming-soon/sections/Demo";
import { Header } from "../components/coming-soon/sections/Header";
import { Hero } from "../components/coming-soon/sections/Hero";
import { MarketingChrome } from "../components/marketing-pages/MarketingChrome";
import { LocaleProvider } from "../components/providers/LocaleProvider";
import { aboutAmitWords } from "./about-amit-words";
import { aboutWords } from "./about-words";
import { betaStartPage } from "./beta-start-page.fixture";
import { MESSAGES } from "./i18n";
import { betaProxy } from "../proxy";
import { decideComingSoon, decideLaunchRequest } from "./surface";

const offlineTitle = "You're offline.";
const offlineBody = "This page may not be up to date. Reload it after you reconnect.";

function renderPage(Page: () => React.JSX.Element) {
  return renderToStaticMarkup(createElement(LocaleProvider, null, createElement(Page)))
    .replaceAll("&#x27;", "'")
    .replaceAll("&amp;", "&");
}

type Mounted = { first: string; changed: string; left: number };
let mountedPages: Record<"about" | "about/amit", { offline: Mounted; online: Mounted }> | undefined;

/**
 * Mounts both pages with react-dom in a browser-like process, once with navigator.onLine false and
 * once true, and returns the HTML before and after the connection changes. The real useOnline
 * decides. The small DOM lives in its own process, so neither it nor the offline flag can reach
 * another test file.
 */
function mountPages() {
  if (mountedPages) return mountedPages;
  const mounted = spawnSync([process.execPath, "-e", `
    class Node {
      constructor(name, type = 1) { this.nodeName = this.tagName = name; this.nodeType = type; this.childNodes = []; this.attributes = {}; this.parentNode = null; this.namespaceURI = "http://www.w3.org/1999/xhtml"; this.style = { setProperty() {} }; }
      get ownerDocument() { return document; }
      get firstChild() { return this.childNodes[0] ?? null; }
      get lastChild() { return this.childNodes.at(-1) ?? null; }
      get nextSibling() { return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null; }
      set textContent(text) { this.childNodes = []; if (text) this.appendChild(document.createTextNode(text)); }
      insertBefore(child, before) {
        child.parentNode?.removeChild(child);
        const at = before ? this.childNodes.indexOf(before) : this.childNodes.length;
        this.childNodes.splice(at, 0, child);
        child.parentNode = this;
        return child;
      }
      appendChild(child) { return this.insertBefore(child, null); }
      removeChild(child) { this.childNodes.splice(this.childNodes.indexOf(child), 1); child.parentNode = null; return child; }
      setAttribute(name, value) { this.attributes[name] = String(value); }
      setAttributeNS(_, name, value) { this.setAttribute(name, value); }
      removeAttribute(name) { delete this.attributes[name]; }
      addEventListener() {}
      removeEventListener() {}
      // Nobody is in a field here.
      matches() { return false; }
      closest() { return null; }
      contains(other) { return other === this; }
      get html() {
        if (this.nodeType === 3) return this.nodeValue;
        const attributes = Object.entries(this.attributes).map(([name, value]) => " " + name + '="' + value + '"').join("");
        return "<" + this.nodeName + attributes + ">" + this.childNodes.map((child) => child.html).join("") + "</" + this.nodeName + ">";
      }
    }
    const document = new Node("#document", 9);
    Object.assign(document, {
      oninput: null,
      defaultView: globalThis,
      createElement: (name) => new Node(name),
      createElementNS: (_, name) => new Node(name),
      createTextNode: (text) => Object.assign(new Node("#text", 3), { nodeValue: text }),
    });
    document.documentElement = document.appendChild(new Node("html"));
    document.body = document.activeElement = document.documentElement.appendChild(new Node("body"));
    const listeners = new Map();
    const set = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    set("window", globalThis);
    set("document", document);
    set("navigator", { userAgent: "bun-test", onLine: true });
    set("HTMLIFrameElement", class {});
    set("HTMLElement", Node);
    set("addEventListener", (type, listener) => listeners.set(type, listener));
    set("removeEventListener", (type) => listeners.delete(type));
    set("IS_REACT_ACT_ENVIRONMENT", true);
    const { act, createElement: h } = await import("react");
    const { createRoot } = await import("react-dom/client");
    const { LocaleProvider } = await import("./components/providers/LocaleProvider");
    const mount = async (Page, online) => {
      navigator.onLine = online;
      const host = document.body.appendChild(new Node("div"));
      const root = createRoot(host);
      await act(async () => root.render(h(LocaleProvider, null, h(Page))));
      const first = host.html;
      navigator.onLine = !online;
      await act(async () => listeners.get(online ? "offline" : "online")());
      const changed = host.html;
      await act(async () => root.unmount());
      return { first, changed, left: listeners.size };
    };
    const pages = {};
    for (const page of ["about", "about/amit"]) {
      const { default: Page } = await import("./app/" + page + "/page");
      pages[page] = { offline: await mount(Page, false), online: await mount(Page, true) };
    }
    process.stdout.write(JSON.stringify(pages));
    process.exit(0);
  `], { cwd: `${import.meta.dir}/..` });
  if (mounted.exitCode !== 0) throw new Error(mounted.stderr.toString());
  mountedPages = JSON.parse(mounted.stdout.toString()) as NonNullable<typeof mountedPages>;
  return mountedPages;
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

    const { first: about } = mountPages().about.offline;
    const { first: amit } = mountPages()["about/amit"].offline;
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

  test("the offline notice comes and goes with the connection", () => {
    for (const page of ["about", "about/amit"] as const) {
      const lost = mountPages()[page].online;
      expect(lost.first).not.toContain(offlineTitle);
      expect(lost.changed).toContain(offlineTitle);
      const back = mountPages()[page].offline;
      expect(back.first).toContain(offlineTitle);
      expect(back.changed).not.toContain(offlineTitle);
      expect([lost.left, back.left]).toEqual([0, 0]);
    }
  });

  test("header and footer links take their words from the catalog", () => {
    expect(MESSAGES.en["mk.aboutMe"]).toBe("About me");
    expect(MESSAGES.en["mk.contact"]).toBe("Contact");
    expect(MESSAGES.en["mk.github"]).toBe("Open source on GitHub");
    const html = renderPage(AboutPage);
    const labels = (href: string) =>
      [...html.matchAll(new RegExp(`<a\\b[^>]*href="${href}"[^>]*>([^<]*)</a>`, "g"))].map((match) => match[1]);
    expect(labels("/about/amit")).toEqual(["About me", "About me"]);
    expect(labels("/contact")).toEqual(["Contact", "Contact"]);
    expect(labels("https://github.com/Levidavidspublic/tempo-rhythm")).toEqual(["Open source on GitHub"]);
  });

  test("the Contact link follows the catalog when its word changes", () => {
    const word = MESSAGES.en["mk.contact"];
    MESSAGES.en["mk.contact"] = "Write to us";
    try {
      const links = [...renderPage(AboutPage).matchAll(/<a\b[^>]*href="\/contact"[^>]*>([^<]*)<\/a>/g)];
      expect(links.map((match) => match[1])).toEqual(["Write to us", "Write to us"]);
    } finally {
      MESSAGES.en["mk.contact"] = word;
    }
  });

  test("the shared header and footer both mark Pricing when it is the present page", () => {
    const chrome = {
      current: "pricing" as const,
      mainClassName: "",
      offline: { title: "", body: "", className: "" },
      children: null,
    };
    const html = renderPage(() => createElement(MarketingChrome, chrome));
    expect(currentLinks(html)).toHaveLength(2);
    for (const part of ["header", "footer"]) {
      const start = html.indexOf(`<${part}`);
      expect(hasCurrent(html.slice(start, html.indexOf(`</${part}>`, start)), "/pricing")).toBe(true);
    }
  });

  test("header and footer both mark the present page, and each page has one heading", () => {
    for (const [Page, heading] of [[AboutPage, "About"], [AmitPage, "About me"]] as const) {
      const html = renderPage(Page);
      expect(currentLinks(html)).toHaveLength(2);
      expect([...html.matchAll(/<h1\b[^>]*>([^<]*)<\/h1>/g)].map((match) => match[1])).toEqual([heading]);
    }
  });

  test("every public page shares a square PNG that a signed-out visitor can load", async () => {
    const pages: [string, Metadata][] = [
      ["/", frontMetadata],
      ["/about", aboutMetadata],
      ["/about/amit", amitMetadata],
      ["/pricing", pricingMetadata],
      ["/contact", contactMetadata],
      ["/privacy", privacyMetadata],
      ["/terms", termsMetadata],
    ];
    const address = "https://tempoflow.dev/share-picture.png";
    for (const [path, metadata] of pages) {
      expect(metadata.alternates?.canonical).toBe(`https://tempoflow.dev${path}`);
      const picture = { url: address, type: "image/png", width: 512, height: 512, alt: "Tempo Flow" };
      expect(metadata.openGraph).toMatchObject({ url: `https://tempoflow.dev${path}`, title: metadata.title, images: [picture] });
      expect(metadata.twitter).toMatchObject({ card: "summary", title: metadata.title, images: [picture] });
    }

    const { pathname } = new URL(address);
    const file = `${import.meta.dir}/../public${pathname}`;
    const bytes = readFileSync(file);
    expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([512, 512]);
    expect(bytes.length).toBeLessThan(5 * 1024 * 1024);

    for (const method of ["GET", "HEAD"]) {
      const response = await betaProxy(new NextRequest(address, { method }), async () => null);
      expect(response.headers.get("x-middleware-next")).toBe("1");
      expect(decideLaunchRequest(pathname, method, false)).toEqual({ action: "next" });
    }
    expect(decideComingSoon(pathname, "GET")).toEqual({ action: "next" });
    for (const other of ["/share-picture.png/x", "/SHARE-PICTURE.PNG", "/other.png"]) {
      const response = await betaProxy(new NextRequest(`https://tempoflow.dev${other}`), async () => null);
      expect(response.headers.get("x-middleware-next")).not.toBe("1");
    }
  });

  test("only public pages share the texts and picture; every other address keeps the plain root words", () => {
    // The root layout loads next/font, which only runs inside a Next build, so its source is read here.
    const layout = readFileSync(`${import.meta.dir}/../app/layout.tsx`, "utf8");
    const start = layout.indexOf("export const metadata");
    const root = layout.slice(start, layout.indexOf("};", start));
    expect(root).toContain(
      'description: "An overwhelm-first AI daily planner for ADHD, autistic, and neurodivergent brains."'
    );
    expect(root).not.toMatch(/openGraph|twitter|images|frontWords|sharePicture/);
  });

  test("the start page header is only pinned on wide screens", () => {
    const html = renderToStaticMarkup(createElement(Header, { nav: null }));
    expect(html).toMatch(/^<header class="tf-navin"/);
    expect(html).not.toMatch(/position:\s*(?:sticky|fixed)/);
    const css = readFileSync(`${import.meta.dir}/../components/coming-soon/sections/launch.css`, "utf8");
    expect(css).toMatch(/\.tf-page \.tf-navin \{\s*position: sticky;/);
    expect(css).toMatch(
      /@media \(max-width: 767px\) \{\s*\.tf-launch \.tf-navin \{\s*position: relative;\s*top: auto;/
    );
  });

  test("the start page opens with the owner's heading and text", () => {
    const html = renderToStaticMarkup(createElement(Hero, { waitlist: null })).replaceAll("&#x27;", "'");
    const headings = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)];
    expect(headings).toHaveLength(1);
    expect(headings[0]?.[1]).toStartWith("Find your rhythm.");
    expect(headings[0]?.[1]).toContain("Get things done. Don't burn out.");
    expect(html).toContain(
      ">An executive function aid for adults with ADHD, autism or learning disabilities. Most AI agents do the job for you. Tempo helps you do it.</p>"
    );
  });

  test("the whole beta start page opens with the owner's heading and first paragraph", () => {
    const html = betaStartPage();
    const headings = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)];
    expect(headings).toHaveLength(1);
    const words = (part = "") => part.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    expect(words(headings[0]?.[1])).toBe("Find your rhythm. Get things done. Don't burn out.");
    const after = html.slice(html.indexOf("</h1>"));
    expect(words(after.match(/<p\b[^>]*>([\s\S]*?)<\/p>/)?.[1])).toBe(
      "An executive function aid for adults with ADHD, autism or learning disabilities. Most AI agents do the job for you. Tempo helps you do it."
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

  test("the demo marks its nudge as coming next, like the hero", () => {
    const html = renderToStaticMarkup(createElement(Demo));
    const nudge = html.indexOf("Teapot on? Then Dana.");
    const mark = html.indexOf("Coming next: your words, sent for you.");
    expect(nudge).toBeGreaterThan(-1);
    expect(mark).toBeGreaterThan(nudge);
    expect(html.indexOf("<button", nudge)).toBeGreaterThan(mark);
  });
});
