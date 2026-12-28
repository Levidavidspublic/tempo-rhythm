import { LocaleProvider } from "@/components/providers/LocaleProvider";
import { spawnSync } from "bun";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { BetaEntry } from "@/lib/insforge/beta-entry";
import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { type Tables, uuid } from "@/lib/insforge/flow/contract";
import { calendar } from "@/lib/insforge/flow/dates";
import { operations } from "@/lib/insforge/flow/operations";
import { practice } from "@/lib/insforge/flow/practice";
import { plannedTasks } from "@/lib/projects/store";
import { Calendar } from "./Calendar";
import { Explore } from "./Explore";
import { elapsed, Life } from "./Life";
import { Pages, Prose } from "./Pages";
import { candidates, crisis, Personal } from "./Personal";
import { destination, resolve, routes, type Screen, screens } from "./routes";
import { Settings } from "./Settings";
import { Tasks } from "./Tasks";
import { Context, type View } from "./ui";

test("English routes resolve including aliases and enforce internal destinations", () => {
  for (const key of screens) {
    const path = routes[key].path.replace(":id", uuid());
    expect(resolve(path)?.screen).toBe(key);
    expect(routes[key].en).not.toMatch(/[א-ת]/);
  }
  expect(resolve(`/p/${uuid()}`)?.screen).toBe("page");
  expect(resolve("/week/2026-W01")?.valid).toBe(true);
  for (const input of [
    "/tasks?q=private",
    "/sign-up",
    "/projects/no",
    "/admin/approvals",
    "//other.example",
    "/week/2023-W53",
  ])
    expect(destination(input)).toBe("/today");
  expect(destination("/admin/approvals", true)).toBe("/admin/approvals");
});
test("crisis stop and deduplication operate locally in both languages", () => {
  expect(crisis("I want to kill myself")).toBe(true);
  expect(crisis("אני רוצה להתאבד")).toBe(true);
  expect(crisis("a bad day")).toBe(false);
  const review = candidates(" first   line \nשלום\n שלום \nＳＡＭＥ", "other", [
    { content: "First line" },
    { content: "same" },
  ]);
  expect(review.map((c) => c.selected)).toEqual([false, true, false, false]);
  expect(review[1].source).toBe("other");
});
test("elapsed time excludes pauses and freezes on stop", () => {
  const timer = { startedAt: 1000, pausedAt: 6000, pausedMs: 3000, taskId: null, label: null };
  expect(elapsed(timer, 20000)).toBe(2000);
  expect(elapsed({ ...timer, pausedAt: null }, 20000)).toBe(16000);
});
const groups: [React.ComponentType, Screen[]][] = [
  [
    Tasks,
    ["tasks", "dump", "today", "energy", "priority", "projects", "checklists", "project", "board"],
  ],
  [Calendar, ["calendar", "plan"]],
  [
    Pages,
    [
      "notes",
      "page",
      "newPage",
      "journal",
      "templates",
      "run",
      "editor",
      "sketch",
      "builder",
      "weekly",
      "daily",
    ],
  ],
  [
    Life,
    [
      "habits",
      "habit",
      "goals",
      "goal",
      "progress",
      "routines",
      "routine",
      "tracking",
      "movement",
      "breathwork",
    ],
  ],
  [Personal, ["coach", "memory", "importMemory", "nags", "history"]],
  [
    Explore,
    [
      "search",
      "empty",
      "marketplace",
      "plugin",
      "modules",
      "preview",
      "study",
      "command",
      "activity",
      "insights",
    ],
  ],
  [
    Settings,
    [
      "preferences",
      "profile",
      "settings",
      "integrations",
      "notifications",
      "founder",
      "trial",
      "billing",
      "privacy",
      "approvals",
    ],
  ],
];
for (const lang of ["en", "he"] as const) {
  test(`render approved empty screens and unavailable details in English with ${lang} saved`, () => {
    const { client, account } = practice();
    const uid = account.user.id;
    for (const [Component, keys] of groups) {
      for (const screen of keys) {
        const rows = Object.fromEntries(
          [...routes[screen].read, "user_preferences"].map((key) => [key, []])
        ) as unknown as Tables;
        const id = routes[screen].path.includes(":id") ? uuid() : "";
        const noop = () => {};
        const view: View = {
          screen,
          uid,
          id,
          account,
          rows,
          client,
          readPlannedTasks: () => plannedTasks(client, uid, true),
          mock: true,
          cal: calendar("Asia/Jerusalem"),
          day: "2026-12-15",
          device: { plainMode: false, reducedMotion: true, largeText: false, readingMode: false },
          prefs: { locale: lang },
          answers: {},
          setFocus: noop,
          memoryReview: [],
          setMemoryReview: noop,
          draft: "",
          connection: null,
          queue: [],
          answer: noop,
          run: noop,
          exit: noop,
          toggle: noop,
          go: noop,
          setDraft: noop,
          refreshAccount: async () => {},
          preferences: async () => {},
          ...operations(client, uid, noop),
        };
        const html = renderToStaticMarkup(
          <Context.Provider value={view}>
            <LocaleProvider><Component /></LocaleProvider>
          </Context.Provider>
        );
        expect(html.length).toBeGreaterThan(10);
        if (screen === "command") expect(html).not.toContain(routes.approvals.en);
        if (screen === "coach") {
          expect(html).toMatch(/Chat is off in practice\.|Live replies are off/);
          expect(html).toContain("Draft an action");
        }
        if (screen === "page") {
          const broken = renderToStaticMarkup(
            <Context.Provider value={view}>
              <Prose body={'```json tempo\n{"private":"never show"}\n```'} />
            </Context.Provider>
          );
          expect(broken).not.toContain("never show");
        }
      }
    }
  });
}

test("public OTP pages render synchronously without loading Flow", () => {
  for (const path of ["/sign-in", "/sign-in/verify"]) {
    expect(
      renderToStaticMarkup(
        <PathnameContext.Provider value={path}>
          <BetaEntry access="signed-out">
            <form>OTP</form>
          </BetaEntry>
        </PathnameContext.Provider>
      )
    ).toBe("<form>OTP</form>");
  }
});

// The shared unit runner also owns other Playwright browsers and module mocks.
// Give these workspace scenarios a separate browser lifecycle.
test("Flow workspace browser regressions", () => {
  const result = spawnSync([process.execPath, "test", import.meta.dir + "/review.browser.ts"]);
  if (!result.success) throw new Error(result.stderr.toString());
}, 120000);
