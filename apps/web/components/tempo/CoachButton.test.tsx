/**
 * On a phone the coach button must not cover a task field or a bottom tab (TEMPO-B07-26).
 * The source checks read tempo.css. The browser check paints the phone shell at 360px and
 * 390px and checks the visible boxes. The painted CSS is the phone tokens, tempo.css, then
 * the unlayered aside-open grid from globals.css, in that import order.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LocaleProvider } from "@/components/providers/LocaleProvider";
import { CoachButton } from "./CoachButton";
import { launchChrome } from "../../../../tests/unit/launch-chrome";

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const tempoCss = strip(readFileSync(join(import.meta.dir, "../../app/tempo.css"), "utf8"));
const globalsCss = strip(readFileSync(join(import.meta.dir, "../../app/globals.css"), "utf8"));

const PHONE = "@media (max-width: 767px)";

type Rule = { selectors: string[]; body: string; at: string[]; offset: number };

/** Every style rule in source order, with the at-rules (layers, media queries) around it. */
function rules(css: string): Rule[] {
  const out: Rule[] = [];
  const open: string[] = [];
  let start = 0;
  for (let i = 0; i < css.length; i++) {
    if (css[i] === "{") {
      open.push(css.slice(start, i).split(";").pop()?.trim() ?? "");
      start = i + 1;
    } else if (css[i] === "}") {
      const prelude = open.pop() ?? "";
      if (!prelude.startsWith("@")) {
        out.push({
          selectors: prelude.split(",").map((s) => s.trim()),
          body: css.slice(start, i),
          at: open.filter((p) => p.startsWith("@")),
          offset: i,
        });
      }
      start = i + 1;
    }
  }
  return out;
}

const all = rules(tempoCss);
const declared = (rule: Rule, prop: string) =>
  new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`).exec(rule.body)?.[1]?.trim();
const inPhone = (rule: Rule) => rule.at.includes(PHONE);
const unconditional = (rule: Rule) => !rule.at.some((a) => a.startsWith("@media"));
const targets = (rule: Rule, selector: string) =>
  rule.selectors.some((item) => item === selector || item.endsWith(` ${selector}`));

/** The `--tp-*` lengths in px, from the :root tokens in globals.css. */
const tokens = new Map(
  [...globalsCss.matchAll(/--tp-([a-z0-9-]+):\s*(\d+)px\s*;/g)].map(
    (m) => [m[1], Number(m[2])] as const
  )
);

/** A length in px: a sum of var(--tp-*) tokens, plain px, and env() at its fallback (no notch). */
function px(value: string): number {
  const inner = value.replace(/^calc\(([\s\S]*)\)$/, "$1");
  return inner.split("+").reduce((sum, raw) => {
    const term = raw.trim();
    const token = /^var\(--tp-([a-z0-9-]+)\)$/.exec(term);
    if (token) {
      const length = tokens.get(token[1] as string);
      if (length === undefined) throw new Error(`unknown token ${term}`);
      return sum + length;
    }
    const env = /^env\([a-z-]+,\s*(\d+)px\)$/.exec(term);
    if (env) return sum + Number(env[1]);
    const plain = /^(\d+)px$/.exec(term);
    if (plain) return sum + Number(plain[1]);
    throw new Error(`cannot measure "${term}"`);
  }, 0);
}

/** The phone rule that wins for main's bottom padding: the last one in source order. */
function phoneMainClearance(): Rule | undefined {
  return all
    .filter(
      (r) =>
        inPhone(r) &&
        targets(r, ".tp-app__main") &&
        (declared(r, "padding") ||
          declared(r, "padding-bottom") ||
          declared(r, "padding-block-end"))
    )
    .at(-1);
}

describe("CoachButton", () => {
  test("is the floating .tp-coach-fab the phone clearance is measured against", () => {
    const html = renderToStaticMarkup(
      createElement(
        LocaleProvider,
        null,
        createElement(CoachButton, { expanded: false, onOpen: () => {} })
      )
    );
    expect(html).toContain('class="tp-coach-fab tp-glass"');
    expect(html).toContain('data-component="CoachButton"');
    expect(html).toContain('aria-controls="coach-panel"');
  });
});

describe("on a phone, main scrolls clear of the coach button", () => {
  test("the coach button and the tab bar each have their own row, and main keeps a space-4 gap", () => {
    const fab = all.find((r) => unconditional(r) && r.selectors.includes(".tp-coach-fab"));
    expect(declared(fab as Rule, "min-height")).toBeDefined();
    const phoneFab = all.filter((r) => inPhone(r) && targets(r, ".tp-coach-fab")).at(-1) as Rule;
    const phoneTabs = all.filter((r) => inPhone(r) && targets(r, ".tp-tabbar")).at(-1) as Rule;
    expect(declared(phoneFab, "position")).toBe("relative");
    expect(declared(phoneFab, "grid-area")).toBe("fab");
    expect(declared(phoneTabs, "position")).toBe("relative");
    expect(declared(phoneTabs, "grid-area")).toBe("tabs");

    const main = phoneMainClearance();
    const clearance = declared(main as Rule, "padding-block-end");
    expect(clearance).toBeDefined();
    expect(px(clearance as string)).toBeGreaterThanOrEqual(tokens.get("space-4") as number);
  });

  test("the clearance comes after the locked phone padding, in the same layer, so it wins", () => {
    const main = phoneMainClearance() as Rule;
    const locked = all.find(
      (r) => inPhone(r) && r.selectors.includes(".tp-app__main") && declared(r, "padding")
    );
    expect(locked).toBeDefined();
    expect(main.offset).toBeGreaterThan((locked as Rule).offset);
    expect(main.at.filter((a) => a.startsWith("@layer"))).toEqual(
      (locked as Rule).at.filter((a) => a.startsWith("@layer"))
    );
  });

  test("uses tokens and the safe-area inset, no physical sides and no motion", () => {
    const main = phoneMainClearance() as Rule;
    const clearance = declared(main, "padding-block-end") as string;
    expect(clearance).toContain("env(safe-area-inset-bottom");
    expect(clearance.replace(/env\([^)]*\)/g, "")).not.toMatch(/\d+(px|rem|em)\b/);
    expect(main.body.replace(/env\([^)]*\)/g, "")).not.toMatch(/\b(left|right|top|bottom)\b/);
    expect(main.body).not.toMatch(/\b(transition|animation)\b/);
  });

  test("desktop keeps its padding", () => {
    const desktop = all.filter((r) => unconditional(r) && r.selectors.includes(".tp-app__main"));
    expect(desktop.map((r) => declared(r, "padding"))).toEqual([
      "var(--tp-space-8) var(--tp-space-6) var(--tp-space-20)",
    ]);
    expect(
      desktop.some((r) => declared(r, "padding-block-end") || declared(r, "padding-bottom"))
    ).toBe(false);
  });
});

const rootStart = globalsCss.indexOf(":root {");
const rootCss = globalsCss.slice(rootStart, globalsCss.indexOf("}", rootStart) + 1);
const largeText = globalsCss.match(/\[data-text-size="l"\]\s*\{[^}]+\}/)?.[0] ?? "";

/** The aside-open grid lives in globals.css after the tempo.css import, so it follows here too. */
function asideOpenShellCss(css: string): string {
  const start = css.indexOf('.tp-app[data-aside="open"]');
  if (start < 0) throw new Error("globals.css has no aside-open grid");
  const phone = css.indexOf("@media (max-width: 767px)", start);
  if (phone < 0) throw new Error("globals.css aside-open grid has no phone rule");
  let depth = 0;
  for (let i = css.indexOf("{", phone); i < css.length; i++) {
    if (css[i] === "{") depth += 1;
    else if (css[i] === "}") {
      depth -= 1;
      if (depth === 0) return css.slice(start, i + 1);
    }
  }
  throw new Error("globals.css aside-open phone rule is unclosed");
}

const phoneShellCss = `${rootCss}\n${largeText}\n${tempoCss}\n${asideOpenShellCss(globalsCss)}`;

const TAB_LABELS = {
  en: ["Today", "Tasks", "Pages", "Calendar", "More"],
  he: ["היום", "משימות", "דפים", "לוח שנה", "עוד"],
} as const;

/** A phone shell: a scrolling task form, the coach button, and the five bottom tabs. */
function phoneShell(lang: keyof typeof TAB_LABELS, aside: "open" | "closed" = "closed"): string {
  const dir = lang === "he" ? "rtl" : "ltr";
  const tabs = TAB_LABELS[lang]
    .map(
      (name, index) =>
        `<a class="tp-tab" href="#tab-${index}"><svg class="tp-icon" viewBox="0 0 24 24" aria-hidden="true"></svg><span>${name}</span></a>`
    )
    .join("");
  const fields = Array.from({ length: 8 }, (_, index) => {
    return `<label class="tp-field"><span class="tp-label">Task ${index + 1}</span><input class="tp-input" id="task-${index}" value="Task ${index + 1}"></label>`;
  }).join("");
  return `<!doctype html><html lang="${lang}" dir="${dir}" data-text-size="l"><head><meta charset="utf-8"><style>${phoneShellCss}</style></head><body>
<div class="tp-app" data-coach="closed" data-rail="closed" data-aside="${aside}">
  <header class="tp-topbar"><strong>Tasks</strong></header>
  <main class="tp-app__main" id="main">
    <form class="tp-form">${fields}</form>
  </main>
  <button class="tp-coach-fab tp-glass" type="button" id="coach"><svg class="tp-icon" viewBox="0 0 24 24" aria-hidden="true"></svg><span class="tp-coach-fab__label">Coach</span></button>
  <nav class="tp-tabbar tp-glass" aria-label="Tabs">${tabs}</nav>
</div></body></html>`;
}

function browserExecutable(): string {
  const candidates = [
    chromium.executablePath(),
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
  ];
  const found = candidates.find((path) => existsSync(path));
  if (!found)
    throw new Error(
      `No Playwright Chromium or system Chrome found; checked ${candidates.join(", ")}`
    );
  return found;
}

describe("on a phone, the coach button, task inputs and tab labels do not overlap", () => {
  test("every label is visible and tappable at 360px and 390px", async () => {
    const browser = await launchChrome({
      executablePath: browserExecutable(),
      headless: true,
      args: ["--no-sandbox"],
    });
    try {
      const problems: string[] = [];
      for (const width of [360, 390]) {
        for (const lang of ["en", "he"] as const) {
          const page = await browser.newPage({
            viewport: { width, height: 844 },
            deviceScaleFactor: 1,
          });
          await page.setContent(phoneShell(lang), { waitUntil: "load" });
          for (const where of ["first screen", "scrolled to the end"]) {
            if (where === "scrolled to the end") {
              await page.evaluate(() => {
                const main = document.querySelector(".tp-app__main");
                if (main && main.scrollHeight > main.clientHeight + 1)
                  main.scrollTop = main.scrollHeight;
                const root = document.scrollingElement;
                if (root) root.scrollTop = root.scrollHeight;
              });
            }
            const found = await page.evaluate((place) => {
              const hits: string[] = [];
              type Box = {
                top: number;
                right: number;
                bottom: number;
                left: number;
                width: number;
                height: number;
              };
              const box = (el: Element): Box => {
                const r = el.getBoundingClientRect();
                return {
                  top: r.top,
                  right: r.right,
                  bottom: r.bottom,
                  left: r.left,
                  width: r.width,
                  height: r.height,
                };
              };
              // A field that has scrolled under the list's edge is clipped. Only the painted part can overlap.
              const visible = (el: Element): Box | null => {
                const raw = box(el);
                const port = el.closest(".tp-app__main");
                if (!port) return raw;
                const edge = box(port);
                const top = Math.max(raw.top, edge.top);
                const bottom = Math.min(raw.bottom, edge.bottom);
                const left = Math.max(raw.left, edge.left);
                const right = Math.min(raw.right, edge.right);
                if (right - left < 1 || bottom - top < 1) return null;
                return { top, right, bottom, left, width: right - left, height: bottom - top };
              };
              const overlaps = (a: Box, b: Box) => {
                const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
                const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
                return x > 0.5 && y > 0.5;
              };
              const fab = document.querySelector(".tp-coach-fab");
              const bar = document.querySelector(".tp-tabbar");
              if (!fab || !bar) return ["missing coach button or tab bar"];
              const fabBox = box(fab);
              const barBox = box(bar);
              if (overlaps(fabBox, barBox))
                hits.push(`${place}: coach button overlaps the tab bar`);
              const inputs = [...document.querySelectorAll<HTMLInputElement>(".tp-input")];
              const first = inputs[0];
              const last = inputs[inputs.length - 1];
              const fullyInside = (el: Element) => {
                const raw = box(el);
                const port = el.closest(".tp-app__main");
                if (!port) return false;
                const edge = box(port);
                return (
                  raw.top >= edge.top - 0.5 &&
                  raw.bottom <= edge.bottom + 0.5 &&
                  raw.left >= edge.left - 0.5 &&
                  raw.right <= edge.right + 0.5
                );
              };
              if (place === "first screen" && first && !visible(first))
                hits.push(`${place}: first task is not visible`);
              if (place === "scrolled to the end" && last && !fullyInside(last))
                hits.push(`${place}: last task is not fully visible`);
              for (const input of inputs) {
                const inputBox = visible(input);
                if (!inputBox) continue;
                if (overlaps(fabBox, inputBox))
                  hits.push(`${place}: coach button overlaps ${input.id}`);
                if (overlaps(barBox, inputBox)) hits.push(`${place}: tab bar overlaps ${input.id}`);
                const cy = inputBox.top + inputBox.height / 2;
                const cx = inputBox.left + inputBox.width / 2;
                if (cy > 0 && cy < window.innerHeight && cx > 0 && cx < window.innerWidth) {
                  const top = document.elementFromPoint(cx, cy);
                  if (top !== input) hits.push(`${place}: ${input.id} is not tappable`);
                }
              }
              for (const tab of document.querySelectorAll<HTMLElement>(".tp-tab")) {
                const tabBox = box(tab);
                const label = tab.querySelector("span");
                if (!label) {
                  hits.push(`${place}: a tab has no label`);
                  continue;
                }
                if (overlaps(fabBox, tabBox))
                  hits.push(`${place}: coach button overlaps ${label.textContent}`);
                const labelBox = box(label);
                const name = label.textContent ?? "";
                if (labelBox.width < 8 || labelBox.height < 8)
                  hits.push(`${place}: ${name} has no visible label`);
                if (
                  labelBox.top < -0.5 ||
                  labelBox.left < -0.5 ||
                  labelBox.bottom > window.innerHeight + 0.5 ||
                  labelBox.right > window.innerWidth + 0.5
                ) {
                  hits.push(`${place}: ${name} sits outside the screen`);
                }
                const top = document.elementFromPoint(
                  labelBox.left + labelBox.width / 2,
                  labelBox.top + labelBox.height / 2
                );
                if (top !== label && !tab.contains(top))
                  hits.push(`${place}: ${name} is not tappable`);
              }
              return hits;
            }, where);
            for (const hit of found) problems.push(`${width}px ${lang} ${hit}`);
          }
          await page.close();
        }
      }
      for (const width of [360, 390]) {
        const page = await browser.newPage({
          viewport: { width, height: 844 },
          deviceScaleFactor: 1,
        });
        await page.setContent(phoneShell("en", "open"), { waitUntil: "load" });
        const found = await page.evaluate(() => {
          const hits: string[] = [];
          for (const tab of document.querySelectorAll<HTMLElement>(".tp-tab")) {
            const label = tab.querySelector("span");
            if (!label) {
              hits.push("a tab has no label");
              continue;
            }
            const rect = label.getBoundingClientRect();
            const name = label.textContent ?? "";
            if (rect.width < 8 || rect.height < 8) hits.push(`${name} has no visible label`);
            if (
              rect.top < -0.5 ||
              rect.left < -0.5 ||
              rect.bottom > window.innerHeight + 0.5 ||
              rect.right > window.innerWidth + 0.5
            ) {
              hits.push(`${name} sits outside the screen`);
            }
            const top = document.elementFromPoint(
              rect.left + rect.width / 2,
              rect.top + rect.height / 2
            );
            if (top !== label && !tab.contains(top)) hits.push(`${name} is not tappable`);
          }
          return hits;
        });
        for (const hit of found) problems.push(`${width}px aside open ${hit}`);
        await page.close();
      }
      expect(problems).toEqual([]);
    } finally {
      await browser.close();
    }
  }, 60_000);
});
