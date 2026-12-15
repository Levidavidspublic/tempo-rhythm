import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { activityText, focusTitle, focusWindow, founderDraft, listings, matchesBody, projectSelection, titles } from "../../apps/mobile/lib/v3/explore";
import { rowDirection, startAlign } from "../../apps/mobile/lib/v3/i18n";

const ROOT = join(import.meta.dir, "../..");
const MOBILE = join(ROOT, "apps/mobile");

/** The 13 v3 mobile screens and where each one lives in the Expo Router tree. */
const SCREENS = [
  ["today", "app/(tempo)/(tabs)/today.tsx"],
  ["capture", "app/(tempo)/capture.tsx"],
  ["coach", "app/(tempo)/(tabs)/coach.tsx"],
  ["voice-call", "app/(tempo)/voice-call.tsx"],
  ["tasks", "app/(tempo)/(tabs)/tasks.tsx"],
  ["notes", "app/(tempo)/(tabs)/notes.tsx"],
  ["journal", "app/(tempo)/journal.tsx"],
  ["habits", "app/(tempo)/habits.tsx"],
  ["calendar", "app/(tempo)/calendar.tsx"],
  ["routines", "app/(tempo)/routines.tsx"],
  ["templates", "app/(tempo)/templates.tsx"],
  ["settings", "app/(tempo)/settings.tsx"],
  ["onboarding", "app/(auth)/onboarding.tsx"],
] as const;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const abs = join(dir, name);
    return statSync(abs).isDirectory() ? files(abs) : /\.(ts|tsx)$/.test(name) ? [abs] : [];
  });
}

describe("v3 mobile screens", () => {
  test.each([...SCREENS])("%s exists, default-exports a screen and names its design file", (id, path) => {
    const source = readFileSync(join(MOBILE, path), "utf8");
    expect(source).toMatch(/export default function \w+/);
    expect(source).toContain(`docs/design/v3/screens/mobile/${id}.html`);
  });

  test("the stack declares the voice call and the page route", () => {
    const layout = readFileSync(join(MOBILE, "app/(tempo)/_layout.tsx"), "utf8");
    expect(layout).toContain('name="voice-call"');
    expect(layout).toContain('name="page/[id]"');
    expect(readFileSync(join(MOBILE, "app/(tempo)/page/[id].tsx"), "utf8")).toMatch(/export default function \w+/);
  });

  test("the tab bar has Today, Tasks, Coach, Notes and More", () => {
    const bar = readFileSync(join(MOBILE, "components/v3/TabBar.tsx"), "utf8");
    for (const key of ["tab.today", "tab.tasks", "tab.coach", "tab.notes", "tab.more"]) expect(bar).toContain(key);
  });
});

describe("v3 mobile code stays on tokens and on its own app", () => {
  const roots = ["app/(tempo)", "components/v3", "lib/v3"].map((r) => join(MOBILE, r));
  const sources = [...roots.flatMap(files), join(MOBILE, "app/(auth)/onboarding.tsx")];

  test("no raw colours outside the token files", () => {
    for (const file of sources) {
      const text = readFileSync(file, "utf8");
      expect([file, text.match(/["'`]#[0-9a-fA-F]{3,8}\b|rgba?\(/g)]).toEqual([file, null]);
    }
  });

  test("nothing imports from apps/web", () => {
    for (const file of sources) {
      expect([file, /from ["'][^"']*apps\/web/.test(readFileSync(file, "utf8"))]).toEqual([file, false]);
    }
  });

  test("pure v3 logic never imports React Native", () => {
    for (const file of files(join(MOBILE, "lib/v3"))) {
      expect([file, /from ["']react-native["']/.test(readFileSync(file, "utf8"))]).toEqual([file, false]);
    }
  });
});

describe("Expo command palette", () => {
  const source = readFileSync(join(MOBILE, "app/(tempo)/explore.tsx"), "utf8");

  test("Today opens the authenticated search route", () => {
    const today = readFileSync(join(MOBILE, "app/(tempo)/(tabs)/today.tsx"), "utf8");
    expect(today).toContain('router.push("/explore")');
    expect(source).toContain("export default function ExploreScreen");
    expect(source).toContain("session.ready");
  });

  test("each command has English and Hebrew labels and a screen", () => {
    const commands = Object.entries(titles);
    expect(commands.length).toBeGreaterThanOrEqual(25);
    for (const [key, labels] of commands) {
      expect(labels).toHaveLength(2);
      const [en, he] = labels;
      expect(en).toMatch(/[a-z]/i);
      expect(he).toMatch(/[א-ת]/);
      expect(source).toContain(`case "${key}":`);
    }
  });

  test("command destinations exist in the Expo stack or tab group", () => {
    const paths = [...source.matchAll(/\["\/(\w+)", "/g)];
    expect(paths.length).toBeGreaterThanOrEqual(10);
    const routes = files(join(MOBILE, "app/(tempo)"));
    for (const [, path] of paths) {
      expect(routes.some((file) => file.endsWith(`/${path}.tsx`))).toBe(true);
    }
  });
});

test("web without a native RTL flag follows the selected language", () => {
  expect(startAlign(false, undefined)).toBe("left");
  expect(startAlign(true, undefined)).toBe("right");
  expect(rowDirection(false, undefined)).toBe("row");
  expect(rowDirection(true, undefined)).toBe("row-reverse");
});

describe("Explore data boundaries", () => {
  test("page search includes displayed fields without exposing private fence metadata", () => {
    const body = [
      "Ink", "```json tempo", '{"type":"task","data":{"title":"גוונים","secret":"internal"}}', "```",
      "```json tempo", '{"type":"template","data":{"name":"Weekly"}}', "```",
    ].join("\n");
    for (const term of ["ink", "גוונים", "weekly"]) expect(matchesBody(body, term)).toBe(true);
    for (const term of ["internal", "secret", "json tempo"]) expect(matchesBody(body, term)).toBe(false);
  });

  test("an ID-backed board survives creation, rename-only edits and explicit unassignment", () => {
    const item = { projectId: "p1", projectName: "Studio" };
    const rows = [item, { projectId: "p1" }];
    expect(projectSelection(rows, undefined, "Studio", "p1").create).toEqual(item);
    expect(projectSelection(rows, undefined, " Studio ", undefined).create).toEqual(item);
    expect(projectSelection(rows, item, undefined, undefined).update).toEqual({});
    expect(projectSelection(rows, rows[1], "", undefined).update).toEqual({
      projectId: null, projectName: null,
    });
    expect(projectSelection([], undefined, "New", undefined).create.projectId).toBeUndefined();
    rows.push({projectName: "Studio", projectId: "p2"});
    expect(projectSelection(rows, undefined, "Studio", undefined).ambiguous).toBe(true);
    expect(projectSelection(rows, undefined, "Studio", "p2").create.projectId).toBe("p2");
  });

  test("Hebrew activity uses record-specific fallbacks and preserves other titles", () => {
    const item = {kind: "task", title: "Focus session", action: "Completed task"};
    expect(activityText(item, "he")).toEqual({action: "המשימה הושלמה", title: item.title});
    expect(activityText({...item,kind:"focus",action:"Focused"}, "he", true).title).toBe("זמן מיקוד");
    expect(activityText({...item,kind:"note",title:"Untitled note"}, "he", true).title).toBe("דף ללא שם");
    expect(activityText({...item,kind:"habit",title:"Habit check-in"}, "he", true).title).toBe("תיעוד הרגל");
    expect(activityText(item,"en")).toEqual({title:item.title,action:item.action});
  });
});

test("ambiguous activity titles stay verbatim without source confirmation", () => {
  for (const [kind,title] of [["note","Untitled note"],["habit","Habit check-in"],["focus","Focus session"]]) {
    const row={kind,title,action:"Updated note"};
    expect(activityText(row,"he").title).toBe(title);
    expect(activityText(row,"he",false).title).toBe(title);
    expect(activityText(row,"he",true).title).not.toBe(title);
  }
});

test("marketplace categories and order are independent of previous selections", () => {
  expect(listings(0, "recent")[0].slug).toBe("reading-log");
  expect(listings(0, "popular")[0].slug).toBe("weekly-reset");
  expect(listings(3, "popular").map(item => item.slug)).toEqual(["reading-log"]);
  expect(listings(2, "recent")).toEqual([]);
});

test("founder drafts keep user text out of recipient and header fields", () => {
  expect(founderDraft(" ", "hello", "Low")).toBeNull();
  expect(founderDraft("subject", " ", "Low")).toBeNull();
  expect(founderDraft("a".repeat(121), "hello", "Low")).toBeNull();
  const draft=new URL(founderDraft("שלום\r\n&cc=test", "Ideas & plans? #1", "Low") ?? "");
  expect(draft.protocol).toBe("mailto:");
  expect(draft.pathname).toBe("amit@tempoflow.app");
  expect([...draft.searchParams.keys()]).toEqual(["subject", "body"]);
  expect(draft.searchParams.get("subject")).toBe("שלום &cc=test");
  expect(draft.searchParams.get("body")).toBe("Ideas & plans? #1\r\n\r\nLow");
});

test("restored focus sessions use start times and retain the original outside the query window", () => {
  const restored = Date.UTC(2026,11,15,13);
  const started = Date.UTC(2026,11,1,8);
  const { startMs, endMs } = focusWindow(restored);
  expect(startMs).toBeLessThanOrEqual(started);
  expect(endMs).toBeGreaterThan(restored);
  expect(endMs-startMs).toBe(93*86400000);
  const row={kind:"focus", title:"Focus session", action:"Focused", id:"focus:abc"};
  expect(focusTitle(row,[{_id:"abc"}])).toEqual({title:"זמן מיקוד"});
  expect(focusTitle(row,[{_id:"abc",label:"Focus session"}])).toEqual({title:row.title});
  const unresolved={title:row.title,caption:"זמן מיקוד"};
  expect(focusTitle(row,[{_id:"other"}])).toEqual(unresolved);
  expect(focusTitle(row,undefined)).toEqual(unresolved);
});
