import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ComingSoon } from "../components/coming-soon/ComingSoon";
import { translate } from "./i18n";
import { en as extras } from "./i18n-groups/extras";
import { getLandingCopy } from "./landing-copy";

const web = join(import.meta.dir, "..");
const read = (path: string) => readFileSync(join(web, path), "utf8");
const files = (folder: string) =>
  readdirSync(join(web, folder), { recursive: true })
    .map(String)
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => join(folder, name));

/** What a reader sees: tags out, entities back. */
function words(html: string) {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ");
}

function comingSoon(surface: string) {
  const before = process.env.TEMPO_SURFACE;
  try {
    process.env.TEMPO_SURFACE = surface;
    return words(renderToStaticMarkup(createElement(ComingSoon, { trialHref: null })));
  } finally {
    if (before === undefined) delete process.env.TEMPO_SURFACE;
    else process.env.TEMPO_SURFACE = before;
  }
}

const about = Object.keys(extras)
  .filter((key) => /^(?:mk|ab)\./.test(key))
  .map((key) => translate("en", key as Parameters<typeof translate>[1]))
  .join(" ");
const landing = JSON.stringify(getLandingCopy("en"));
const pages: [string, string][] = [
  ["/", landing],
  ["/about", about],
  ["/contact", read("app/contact/page.tsx")],
  ["/coming-soon, launch", comingSoon("launch-only")],
  ["/coming-soon, beta", comingSoon("invite-beta")],
];

describe("the public pages promise only what works", () => {
  test.each(pages)("%s", (_page, text) => {
    expect(text.length).toBeGreaterThan(300);
    for (const untrue of [
      /magic link|link we email/i,
      /voice|\btalk or type/i,
      /any language/i,
      /draft(?:ed| ready)/i,
      /up to six/i,
      /another prompt/i,
      /\[\[/,
      /people, patterns/i,
      /export any page/i,
      /three nights/i,
      /everything can be undone|undo anything|every change/i,
      /change the app itself/i,
      /before a trial ends/i,
      /NotePlan/,
      /\$\d/,
    ])
      expect(text).not.toMatch(untrue);
  });

  test("the top of each page says what it is and for whom", () => {
    const top = "a planner and coach for adults with ADHD, autism or learning disabilities";
    expect(getLandingCopy("en").hero.lede).toContain(top);
    expect(translate("en", "ab.lede")).toContain(top);
    expect(words(read("app/contact/page.tsx"))).toContain(top);
    expect(comingSoon("launch-only")).toContain(top);
  });

  test("the numbers are the numbers in the code", () => {
    expect(read("lib/server/ops/flow/capture.ts")).toContain("MAX_CARDS = 20;");
    expect(landing).toContain("up to 20 at a time");
    expect(read("components/flow/Coach.tsx")).toMatch(/type="range"\s+min=\{0\}\s+max=\{10\}/);
    expect(landing).toContain("from 0 to 10");
    expect(read("lib/insforge/flow/practice.ts")).toContain("undoWindow = 300000");
    expect(landing).toContain("for five minutes");
    expect(read("components/flow/Memory.tsx")).toContain("Export Markdown");
    expect(read("components/flow/Reach.tsx")).toContain('"In 10 minutes"');
  });

  test("the words of consent are the same, letter for letter", () => {
    expect(comingSoon("launch-only")).toContain(
      "By joining, you agree that Tempo Flow can save your email and use it to send one message when your spot opens. We use a browser cookie to limit repeat submissions."
    );
  });

  test("the front page says sign-in is a code", () => {
    expect(landing).toContain("six-digit code");
    expect(comingSoon("launch-only")).toContain("Beta tester? Sign in with a code by email");
  });
});

describe("the public pages wear one look", () => {
  const sources = [
    ...files("components/marketing-pages"),
    ...files("components/coming-soon"),
    "app/about/page.tsx",
    "app/contact/page.tsx",
  ];

  test("no code font, no old mark and no plain browser control", () => {
    expect(sources.length).toBeGreaterThan(15);
    for (const path of sources) {
      const source = read(path);
      expect(source, path).not.toMatch(/font-mono|Plex Mono|BrandMark|Wordmark|tp-btn/);
      // The hidden field that catches scripts is no control for a person.
      expect(source.replace(/<input id="tf-company-hero"/, ""), path).not.toMatch(
        /<(?:button|input|select|textarea)\b/
      );
    }
  });

  test("night is the Workspace's night", () => {
    const flow = read("components/flow/flow.css")
      .split('.tf[data-tempo-flow][data-zen-theme="dark"] {')[1]
      .split("}")[0];
    const night = read("components/marketing-pages/night.css");
    const values = flow.match(/--tp-[\w-]+: [^;]+;/g) ?? [];
    expect(values.length).toBeGreaterThan(20);
    for (const value of values) expect(night.split(value).length - 1, value).toBe(2);
  });
});
