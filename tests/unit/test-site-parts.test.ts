import { expect, test } from "bun:test";
import robots from "../../apps/web/app/robots";
import { parts } from "../../apps/web/lib/parts/switchboard/catalog";
import { dictationFlag, dictationWanted, productionBackend, testBackend, testSiteParts } from "../../apps/web/lib/parts/test-site";
import { betaPagesOpen } from "../../apps/web/lib/surface";
import { buildPartSettings } from "../../apps/web/next.config";
import { productionBackend as released } from "../../scripts/factory/hostinger-release.mjs";

const live = "https://2idj6qn3.eu-central.insforge.app";
const trial = "https://trial.eu-central.insforge.app";
const beta = {
  TEMPO_SURFACE: "invite-beta",
  NEXT_PUBLIC_DATA_BACKEND: "insforge",
  BETA_ALLOWLIST_EMAILS: "tester@example.org",
  TEMPO_BUILD_TEST_SITE: "1",
};
const expected = `ADDONS ANSWERS BOARD CALM EXPLAINERS FOCUS GAMES GOALBOARD HELP_VOICE JOURNAL
LECTURE LOCAL LOOKS MODES OFFLINE PLAY REPEAT ROADMAP ROOMS SCREEN SEARCH SKILLS START STYLE
TUTOR WELCOME WORKSHOP FEEDBACK MAP CALENDARS MEDTIMES REMINDERS OWNER SWITCHBOARD PHONEAPP
HOBBY LINKS AGENTROOM SENDTASK WORKFLOWS AGENT_WHEN AGENT_IF AGENT_NEXT AGENT_GIVE AGENT_YES AGENT_BOX NEWLOOK DICTATION LIVEVOICE`
  .split(/\s+/).map(name => "NEXT_PUBLIC_TEMPO_PART_" + name);

function checkBuild(address: string | undefined, backend: string, open: boolean) {
  const built: Record<string, string> = buildPartSettings({ ...beta, NEXT_PUBLIC_INSFORGE_URL: address }, backend);
  const on = open ? expected : [];
  expect(built.TEMPO_BUILD_TEST_SITE).toBe(open ? "1" : "0");
  expect(built.TEMPO_BUILD_PARTS).toBe(parts.filter(p => on.includes(p.flag)).map(p => p.flag).join(","));
  for (const { flag } of parts) expect(built[flag]).toBe(on.includes(flag) ? "1" : "0");

  const before = process.env.TEMPO_BUILD_TEST_SITE;
  try {
    process.env.TEMPO_BUILD_TEST_SITE = built.TEMPO_BUILD_TEST_SITE;
    expect(betaPagesOpen(beta)).toBe(open);
    if (open) expect(robots()).toEqual({ rules: { userAgent: "*", disallow: "/" } });
  } finally {
    if (before === undefined) delete process.env.TEMPO_BUILD_TEST_SITE;
    else process.env.TEMPO_BUILD_TEST_SITE = before;
  }
}

test("live, missing and unconfigured backends leave the beta closed", () => {
  checkBuild(live, trial, false);
  checkBuild(live, live, false);
  checkBuild(undefined, trial, false);
  checkBuild(trial, "", false);
  checkBuild("", "", false);
});

test("similar addresses cannot select the test site", () => {
  for (const address of [trial.toUpperCase(), trial + "/app", trial + ".example.org",
    trial + "?test", trial + ":443", trial.replace("https:", "http:")]) {
    checkBuild(address, trial, false);
  }
});

test("only the listed switches open on the test site", () => {
  expect([...testSiteParts].sort()).toEqual([...expected].sort());
  for (const name of ["ACCOUNTS", "CONTROLS", "ROUTER", "PLANS", "WAYS", "MESSAGES", "AGENTTALK", "AGENT_CONNECT", "AGENT_KNOWS"]) {
    expect(testSiteParts).not.toContain("NEXT_PUBLIC_TEMPO_PART_" + name);
  }
  checkBuild(trial, trial, true);
  checkBuild("  " + trial + "/  ", trial, true);
});

test("a host zero closes one test part and a manual one still works on live", () => {
  const flag = "NEXT_PUBLIC_TEMPO_PART_BOARD";
  const closed = buildPartSettings({ NEXT_PUBLIC_INSFORGE_URL: trial, [flag]: "0" }, trial);
  expect(closed).toMatchObject({ [flag]: "0" });
  expect(closed.TEMPO_BUILD_PARTS.split(",").sort()).toEqual(expected.filter(name => name !== flag).sort());
  // A space behind the zero is still a zero.
  expect(buildPartSettings({ NEXT_PUBLIC_INSFORGE_URL: trial, [flag]: " 0 " }, trial)).toMatchObject({ [flag]: "0" });
  const manual = buildPartSettings({ NEXT_PUBLIC_INSFORGE_URL: live, [flag]: "1" }, trial);
  expect(manual).toMatchObject({ [flag]: "1", TEMPO_BUILD_PARTS: flag, TEMPO_BUILD_TEST_SITE: "0" });
});

test("speaking is on with an exact 1 only, or unset on the test site, for the page and for the download", () => {
  const flag = dictationFlag;
  for (const address of [trial, live]) for (const value of [undefined, "1", "0", " 1", "1 ", " 0 ", "", "true", "yes", "01", "on"]) {
    const env = { NEXT_PUBLIC_INSFORGE_URL: address, ...(value === undefined ? {} : { [flag]: value }) };
    const on = value === "1" || (value === undefined && address === trial);
    const built: Record<string, string> = buildPartSettings(env, trial);
    expect([address, value, built[flag]]).toEqual([address, value, on ? "1" : "0"]);
    expect(built.TEMPO_BUILD_PARTS.split(",").includes(flag)).toBe(on);
    expect(dictationWanted(env, address === trial)).toBe(on);
  }
});

test("the pinned addresses: the test database opens the list, the released one opens nothing", () => {
  expect(productionBackend).toBe(released);
  checkBuild(testBackend, testBackend, true);
  checkBuild(released, testBackend, false);
});
