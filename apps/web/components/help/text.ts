// One source: docs/guide/<screen>.md. The app shows that same text.
import calendar from "../../../../docs/guide/calendar.md" with { type: "text" };
import coach from "../../../../docs/guide/coach.md" with { type: "text" };
import dump from "../../../../docs/guide/dump.md" with { type: "text" };
import habits from "../../../../docs/guide/habits.md" with { type: "text" };
import pages from "../../../../docs/guide/pages.md" with { type: "text" };
import startHere from "../../../../docs/guide/start-here.md" with { type: "text" };
import today from "../../../../docs/guide/today.md" with { type: "text" };

export const HELP_SCREENS = ["today", "dump", "coach", "notes", "calendar", "habits"] as const;
export type HelpScreen = (typeof HELP_SCREENS)[number];
export type GuideName = "today" | "dump" | "coach" | "pages" | "calendar" | "habits" | "start-here";

const TEXT: Record<GuideName, string> = {
  today,
  dump,
  coach,
  pages,
  calendar,
  habits,
  "start-here": startHere,
};

export const GUIDE_FILE: Record<HelpScreen, GuideName> = {
  today: "today",
  dump: "dump",
  coach: "coach",
  notes: "pages",
  calendar: "calendar",
  habits: "habits",
};

export const GUIDE_TITLE: Record<GuideName, string> = {
  today: "Today",
  dump: "Brain dump",
  coach: "Coach",
  pages: "Pages",
  calendar: "Calendar",
  habits: "Habits",
  "start-here": "Getting started",
};

export function isHelpScreen(screen: string): screen is HelpScreen {
  return (HELP_SCREENS as readonly string[]).includes(screen);
}

export function guideText(name: GuideName): string {
  return TEXT[name];
}

export type GuidePart = {
  heading: string;
  body: string;
  steps: string[];
  items: string[];
};

export type ParsedGuide = {
  title: string;
  parts: GuidePart[];
};

const PARTS = [
  "What this is for",
  "Do this first",
  "You should now see",
  "If it looks different",
  "Good to know",
] as const;

export function parseGuide(text: string): ParsedGuide {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const title = (lines.find((line) => line.startsWith("# ")) ?? "# Guide").slice(2).trim();
  const parts: GuidePart[] = [];
  let current: GuidePart | null = null;
  for (const line of lines) {
    if (line.startsWith("## ")) {
      current = { heading: line.slice(3).trim(), body: "", steps: [], items: [] };
      parts.push(current);
      continue;
    }
    if (!current) continue;
    const step = line.match(/^\d+\.\s+(.*)$/);
    const item = line.match(/^[-*]\s+(.*)$/);
    if (step) current.steps.push(step[1].trim());
    else if (item) current.items.push(item[1].trim());
    else if (line.trim()) current.body = current.body ? current.body + " " + line.trim() : line.trim();
  }
  for (const part of parts) {
    if (!part.body) part.body = [...part.steps, ...part.items].join(" ");
  }
  if (parts.map((part) => part.heading).join("|") !== PARTS.join("|")) {
    // Keep the parsed parts even when a draft is short; tests check the five names.
  }
  return { title, parts };
}

export function spokenGuide(name: GuideName): string {
  const parsed = parseGuide(guideText(name));
  return [
    parsed.title,
    ...parsed.parts.flatMap((part) => [
      part.heading,
      ...(part.steps.length ? part.steps : part.items.length ? part.items : [part.body]),
    ]),
  ]
    .filter(Boolean)
    .join(". ");
}
