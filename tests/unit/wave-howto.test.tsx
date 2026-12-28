// Row 8: a short guide on every main screen. The app shows the same text as docs/guide.
import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { LocaleProvider } from "../../apps/web/components/providers/LocaleProvider";
import { Explore } from "../../apps/web/components/flow/Explore";
import { PageTitle } from "../../apps/web/components/flow/Zen";
import { Context, type View } from "../../apps/web/components/flow/ui";
import { guideText, HELP_SCREENS, parseGuide, spokenGuide } from "../../apps/web/components/help/text";
import { GuideBody } from "../../apps/web/components/help/GuideBody";

const ROOT = join(import.meta.dir, "../..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

const PARTS = [
  "What this is for",
  "Do this first",
  "You should now see",
  "If it looks different",
  "Good to know",
] as const;

const SCREENS = [
  { id: "today", file: "today.md", title: "Today", sources: [
    "apps/web/components/flow/Today.tsx",
    "apps/web/components/flow/Plan.tsx",
    "apps/web/components/flow/Tasks.tsx",
    "apps/web/components/today/MoodPick.tsx",
    "apps/web/lib/self/PlanWithMe.tsx",
  ] },
  { id: "dump", file: "dump.md", title: "Brain dump", sources: [
    "apps/web/components/flow/Capture.tsx",
    "apps/web/components/flow/ProposalCard.tsx",
  ] },
  { id: "coach", file: "coach.md", title: "Coach", sources: [
    "apps/web/components/flow/Coach.tsx",
    "apps/web/components/chat/UniversalChat.tsx",
    "apps/web/lib/i18n-groups/universal-chat.ts",
    "apps/web/components/flow/ProposalCard.tsx",
  ] },
  { id: "pages", file: "pages.md", title: "Pages", sources: [
    "apps/web/components/flow/Pages.tsx",
    "apps/web/components/flow/routes.ts",
  ] },
  { id: "calendar", file: "calendar.md", title: "Calendar", sources: [
    "apps/web/components/flow/Calendar.tsx",
    "apps/web/components/calendar/Planner.tsx",
  ] },
  { id: "habits", file: "habits.md", title: "Habits", sources: [
    "apps/web/components/habits/Habits.tsx",
    "apps/web/components/habits/HabitForm.tsx",
    "apps/web/components/habits/HabitAction.tsx",
    "apps/web/lib/habits/model.ts",
  ] },
] as const;

const SHAME = /\b(behind|failing|lazy|overdue|streak broken)\b/i;

function words(text: string) {
  return text
    .replace(/^#+\s+/gm, "")
    .replace(/[*_`>#-]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function sourceOf(paths: readonly string[]) {
  return paths.map((path) => read(path)).join("\n");
}

function drawTitle(screen: "today" | "dump" | "coach" | "notes" | "calendar" | "habits" | "empty") {
  return renderToStaticMarkup(
    createElement(LocaleProvider, null, createElement(PageTitle, { screen, day: "2026-12-26" }))
  );
}

function drawExplore() {
  const view = { screen: "empty", id: "", mock: false, rows: {}, account: { access: { isAdmin: false } }, go: () => {} };
  return renderToStaticMarkup(
    createElement(
      LocaleProvider,
      null,
      createElement(Context.Provider, { value: view as unknown as View }, createElement(Explore))
    )
  );
}

describe("guide pages", () => {
  test("each of the six screens has its own markdown file with the five parts", () => {
    for (const screen of SCREENS) {
      const path = "docs/guide/" + screen.file;
      expect(existsSync(join(ROOT, path)), path).toBe(true);
      const text = read(path);
      const parsed = parseGuide(text);
      expect(parsed.parts.map((part) => part.heading)).toEqual([...PARTS]);
      expect(parsed.parts[0].body.split(/(?<=\.)\s+/).filter(Boolean).length).toBe(1);
      expect(parsed.parts[1].steps.length).toBeGreaterThan(0);
      expect(parsed.parts[1].steps.length).toBeLessThanOrEqual(5);
      expect(parsed.parts[2].body.split(/(?<=\.)\s+/).filter(Boolean).length).toBe(1);
      expect(parsed.parts[3].items.length).toBe(2);
      expect(parsed.parts[4].items.length).toBeGreaterThan(0);
      expect(parsed.parts[4].items.length).toBeLessThanOrEqual(3);
    }
  });

  test("each page is under 150 words, plain, and free of shame words", () => {
    for (const screen of SCREENS) {
      const text = read("docs/guide/" + screen.file);
      expect(words(text).length, screen.file).toBeLessThan(150);
      expect(text, screen.file).not.toMatch(SHAME);
    }
    const start = read("docs/guide/start-here.md");
    expect(words(start).length).toBeLessThan(150);
    expect(start).not.toMatch(SHAME);
  });

  test("the app shows the same text as the markdown file", () => {
    for (const screen of SCREENS) {
      expect(guideText(screen.id)).toBe(read("docs/guide/" + screen.file));
    }
    expect(guideText("start-here")).toBe(read("docs/guide/start-here.md"));
  });

  test("every guide passes all its words to Read aloud, in order", () => {
    for (const id of [...SCREENS.map(screen => screen.id), "start-here"] as const) {
      const expected = read("docs/guide/" + id + ".md").split("\n")
        .filter(Boolean)
        .map(line => line.replace(/^(?:#+|-|\d+\.) /, ""));
      const spoken = spokenGuide(id);
      expect(spoken).not.toContain("..");
      let offset = 0;
      for (const line of expected) {
        const pos = spoken.indexOf(line, offset);
        expect(pos, line).toBeGreaterThanOrEqual(offset);
        offset = pos + line.length;
      }
    }
    expect(read("apps/web/components/help/StartHere.tsx")).toContain('spokenGuide("start-here")');
  });

  test("each named button stands on its screen", () => {
    for (const screen of SCREENS) {
      const parsed = parseGuide(read("docs/guide/" + screen.file));
      const source = sourceOf(screen.sources);
      for (const step of parsed.parts[1].steps) {
        const named = [...step.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
        expect(named.length, step).toBeGreaterThan(0);
        for (const name of named) {
          if (/^Add to plan \(\d+\)$/.test(name)) expect(source, screen.file + " " + name).toContain("Add to plan (");
          else expect(source, screen.file + " " + name).toContain(name);
        }
      }
    }
  });

  test("start-here lists the six screens in first-day order", () => {
    const start = read("docs/guide/start-here.md");
    const order = ["Today", "Brain dump", "Coach", "Pages", "Calendar", "Habits"];
    let at = 0;
    for (const name of order) {
      const next = start.indexOf(name, at);
      expect(next, name).toBeGreaterThanOrEqual(at);
      at = next + name.length;
    }
  });

  test("owner.md is left for the other builder", () => {
    expect(readdirSync(join(ROOT, "docs/guide")).includes("owner.md")).toBe(false);
  });
});

describe("how this works on the screen", () => {
  test("the six screens draw the small link, and Getting started does not open a guide by itself", () => {
    for (const screen of ["today", "dump", "coach", "notes", "calendar", "habits"] as const) {
      expect(drawTitle(screen)).toContain("How this works");
    }
    expect(drawTitle("empty")).not.toContain("How this works");
    const help = read("apps/web/components/help/HelpLink.tsx");
    expect(help).toContain("ReadAloudButton");
    expect(help).not.toMatch(/useEffect\([^)]*setOpen\(true\)/);
    expect(HELP_SCREENS).toEqual(["today", "dump", "coach", "notes", "calendar", "habits"]);
  });

  test("Getting started shows start-here on top and lists the six pages", () => {
    const html = drawExplore();
    const start = parseGuide(read("docs/guide/start-here.md"));
    expect(html).toContain(start.parts[0]?.body ?? start.title);
    for (const screen of SCREENS) expect(html).toContain(screen.title);
    expect(html.indexOf("Getting started")).toBeGreaterThan(-1);
    expect(html.indexOf("Getting started")).toBeLessThan(html.indexOf("Today"));
  });

  test("the guide body renders the five parts and the same words", () => {
    for (const name of [...SCREENS.map(screen => screen.id), "start-here"] as const) {
      const html = renderToStaticMarkup(createElement(GuideBody, { name }));
      const shown = html.replace(/&quot;/g, '"').replace(/&amp;/g, "&");
      const parsed = parseGuide(guideText(name));
      for (const part of parsed.parts) {
        expect(shown).toContain(part.heading);
        for (const line of [...part.steps, ...part.items]) expect(shown).toContain(line);
        if (!part.steps.length && !part.items.length) expect(shown).toContain(part.body);
      }
    }
  });
});
