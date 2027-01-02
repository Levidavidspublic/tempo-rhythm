import { color } from "bun";
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ComingSoon } from "../components/coming-soon/ComingSoon";
import { Pledge } from "../components/coming-soon/sections/Pledge";
import { places } from "../components/flow/shell/places";
import { screens } from "../components/flow/routes";
import { frontWords } from "./front-words";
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

/**
 * What the live start page says against a rule below, word for word. The live pages decide, so these
 * sentences are read apart. Every other sentence still has to keep every rule.
 */
const LIVE_SAYS = [
  "How Tempo compares with ChatGPT, Notion, Todoist and NotePlan",
  "\"Not now\" moves it gently. No red, no streaks, no guilt.",
  "Beta tester? Sign in with a magic link",
  "Talk or type. Messy is fine.",
  "Undo anything for five minutes.",
  "Write in any language.",
  "Voice note · 0:14",
  "Turns voice notes into notes",
  "✓ Notes, people, patterns",
  "10 min · draft ready",
  "· I drafted it",
  "Undo ✓ Call the dentist",
  "NotePlan",
];
const apart = (text: string) => LIVE_SAYS.reduce((rest, line) => rest.replaceAll(line, " "), text);

const about = Object.keys(extras)
  .filter((key) => /^(?:mk|ab)\./.test(key))
  .map((key) => translate("en", key as Parameters<typeof translate>[1]))
  .join(" ");
const landing = JSON.stringify(getLandingCopy("en"));
const pages: [string, string][] = [
  ["/", landing],
  ["/about", about],
  ["/contact", read("app/contact/page.tsx")],
  ["/coming-soon, launch", apart(comingSoon("launch-only"))],
  ["/coming-soon, beta", apart(comingSoon("invite-beta"))],
];
/** The one line of /coming-soon that differs outside the launch. */
const pledge = words(renderToStaticMarkup(createElement(Pledge, { launchOnly: false })));
/** The live words of that line. */
const LIVE_PLEDGE = "No red badges.";

describe("the public pages promise only what works", () => {
  test("each sentence that is read apart still stands on the live start page", () => {
    for (const line of LIVE_SAYS) expect(comingSoon("launch-only")).toContain(line);
  });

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

  test.each(pages)("%s promises Undo for an accepted card only", (page, text) => {
    const said = text.split(/(?<=[.?!])\s|","/).filter((line) => /\bundo|take .{0,12}back/i.test(line));
    // What the live start page says about Undo is in LIVE_SAYS.
    if (/^\/(?:about)?$/.test(page)) expect(said.length).toBeGreaterThan(0);
    for (const line of said) {
      expect(line).toMatch(/accepted card|accept a card/i);
      expect(line).not.toMatch(/\btick|\bremove|anything|everything/i);
    }
  });

  test("Find goes to sections, and no page says it finds every screen", () => {
    // Some screens open from another one and are not in the list.
    expect(places(false, false).length).toBeLessThan(screens.length);
    expect(landing).toContain("Find a section");
    for (const [page, text] of pages)
      expect(text, page).not.toMatch(/(?:any|every|each|all)(?: the)? (?:screen|page|place)s?\b(?! with)/i);
  });

  test("the example cards say what the example text says", () => {
    const { hero, features } = getLandingCopy("en");
    expect(hero.dump).not.toMatch(/\bbefore\b/);
    for (const { tag } of features.brainDump.order)
      for (const day of tag.match(/\w+day\b/g) ?? [])
        expect(hero.dump).toContain(tag.includes("due") ? `by ${day}` : `on ${day}`);
    expect(JSON.stringify(features.brainDump.order)).toContain("due Sunday");
  });

  test("the example nudge and its block are the live ones, and In 10 minutes is ten minutes", () => {
    const later = Number(read("components/flow/Reach.tsx").match(/start: \{[^}]*later: (\d+)/)?.[1]);
    expect(later).toBe(10);
    // The live example is shorter than that button waits, and its nudge comes two minutes before the block.
    const demo = comingSoon("launch-only");
    expect(demo).toContain("Tempo · 11:28");
    expect(demo).toMatch(/11:30 Email Dana (?:\S+ ){0,6}10 min/);
  });

  test("no page says there are no badges or no red, and no screen counts what is overdue", () => {
    for (const [page, text] of [...pages, ["the pledge", pledge.replace(LIVE_PLEDGE, "")]]) expect(text, page).not.toMatch(/\bno (?:red )?(?:badges|numbers)|\bno red\b(?! “overdue”)/i);
    expect(pledge).toContain(LIVE_PLEDGE);
    expect(about).toContain("no count of what is late");
    for (const file of files("components/flow").filter((name) => name.endsWith(".tsx") && !name.includes(".test.")))
      expect(read(file), file).not.toMatch(/overdue|streak/i);
  });

  test("the top of each page says what it is and for whom", () => {
    const top = "a planner and coach for adults with ADHD, autism or learning disabilities";
    expect(getLandingCopy("en").hero.lede).toContain(top);
    expect(translate("en", "ab.lede")).toContain(top);
    // The live words of these two.
    expect(words(read("app/contact/page.tsx"))).toContain("Tempo Flow is built by one person.");
    expect(comingSoon("launch-only")).toContain(frontWords.description);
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
    // The live launch page, where sign-in is closed, still says magic link. The beta page only says Sign in.
    expect(comingSoon("launch-only")).toContain("Beta tester? Sign in with a magic link");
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
    // What the live pages still have of it, file by file. Nothing may be added.
    const live: Record<string, string[]> = {
      "app/contact/page.tsx": ["font-mono", "BrandMark", "BrandMark", "Wordmark", "Wordmark"],
      "components/coming-soon/ComingSoon.tsx": ["<button"],
      "components/coming-soon/sections/Compare.tsx": ["Plex Mono"],
      "components/coming-soon/sections/Demo.tsx": [...Array(6).fill("Plex Mono"), ...Array(6).fill("<button")],
      "components/coming-soon/sections/Hero.tsx": Array(3).fill("Plex Mono"),
      "components/coming-soon/sections/Metronome.tsx": ["Plex Mono"],
      "components/coming-soon/sections/Problem.tsx": ["Plex Mono"],
    };
    for (const path of sources) {
      // The hidden field that catches scripts is no control for a person.
      const source = read(path).replace(/<input id="tf-company-hero"/, "");
      const old = source.match(/font-mono|Plex Mono|BrandMark|Wordmark|tp-btn|<(?:button|input|select|textarea)\b/g) ?? [];
      expect([...old].sort(), path).toEqual([...(live[path] ?? [])].sort());
    }
  });

  /** Every declaration of a rule, colours in one notation, so #12161d and rgb(18 22 29) are the same. */
  function list(css: string, start: string) {
    const at = css.replace(/\/\*[\s\S]*?\*\//g, "").split(start);
    expect(at.length, start).toBe(2);
    return Object.fromEntries(
      (at[1] ?? "")
        .slice(0, at[1]?.indexOf("}"))
        .split(";")
        .map((line) => [line.split(":")[0] ?? "", line.split(":").slice(1).join(":")].map((part) => part.trim()))
        .filter(([name = ""]) => /^(?:--tp-|color-scheme)/.test(name))
        .map(([name, value = ""]) => [name, color(value.toLowerCase(), "[rgba]")?.join() ?? value.replace(/\s+/g, " ")])
    );
  }

  test("night is the Workspace's night: the same names and the same colours, no more and no fewer", () => {
    const flow = list(read("components/flow/flow.css"), '.tf[data-tempo-flow][data-zen-theme="dark"] {');
    const night = list(read("components/marketing-pages/night.css"), "@variant night {");
    expect(Object.keys(flow).length).toBeGreaterThan(20);
    expect(night).toEqual(flow);
  });

  test("the comparison sees a missing colour and reads every notation", () => {
    const start = "a {";
    expect(list("a { --tp-ink: #12161D; }", start)).toEqual(list("a{ }a {--tp-ink:rgb(18 22 29)}".slice(4), start));
    expect(list("a { --tp-ink: red; --tp-seal: red }", start)).not.toEqual(list("a { --tp-ink: red }", start));
    // To the browser --tp-Ink is another name than --tp-ink.
    expect(list("a { --tp-Ink: red }", start)).not.toEqual(list("a { --tp-ink: red }", start));
    expect(list("a { --TP-ink: red }", start)).not.toEqual(list("a { --tp-ink: red }", start));
    expect(list("a { --tp-ink: RED }", start)).toEqual(list("a { --tp-ink: red }", start));
  });
});
