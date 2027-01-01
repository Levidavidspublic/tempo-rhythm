import { expect, test, type Page } from "@playwright/test";
import { open, prepare } from "./jan-help-page";

test.use({ viewport: { width: 390, height: 480 }, reducedMotion: "reduce" });
test.beforeAll(prepare);

async function links(page: Page, numbers: string[]) {
  const panel = page.getByRole("alert").filter({ hasText: /Help is available|118|ambulance|אמבולנס/ });
  await expect(panel).toBeVisible();
  await expect(panel.locator('a[href^="tel:"]')).toHaveCount(numbers.length);
  for (const number of numbers) {
    const link = panel.getByRole("link", { name: number, exact: true });
    await expect(link).toHaveAttribute("href", "tel:" + number);
    await link.click({ trial: true, timeout: 5000 });
  }
  return panel;
}

for (const path of ["coach", "brain-dump", "sign-in", "tasks", "week", "notes/new", "today", "rooms"]) {
  test(path + " shows local emergency links while typing at 390", async ({ page }) => {
    test.setTimeout(90000);
    const calls: string[] = [];
    if (path === "sign-in") {
      await page.goto("/sign-in");
      await expect(page.getByLabel("Email", { exact: true })).toBeEditable();
    } else {
      await open(page, path, true, { rooms: [], runs: [], proposals: [], available: true });
    }
    if (path === "today") await page.getByRole("button", { name: "Plan my day with me" }).click();
    if (path === "rooms") await page.getByRole("button", { name: "New room" }).click();
    const box = path === "coach" ? page.locator("[data-component=Composer] textarea")
      : path === "brain-dump" ? page.locator(".capture textarea")
      : path === "today" ? page.getByLabel(/What is on your mind\?/)
      : page.getByLabel(({ "sign-in": "Email", tasks: "Quick add", week: "Title", "notes/new": "Ask the coach", rooms: "Room name" } as Record<string, string>)[path], { exact: true });
    await expect(box).toBeEditable();
    page.on("request", r => {
      if (/hitting|chest pain|מרביץ|נושם/.test(r.postData() ?? "")) calls.push(r.method());
    });
    const text = path === "brain-dump" ? "בעלי מרביץ לי" : "My husband is hitting me";
    await box.fill(text);
    const panel = await links(page, ["100", "118", "101"]);
    await expect(box).toHaveValue(text);
    if (path === "coach") await panel.getByRole("button", { name: "Close" }).press("Enter");
    await box.fill(path === "coach" ? "הבן שלי לא נושם" : "chest pain");
    await links(page, ["101"]);
    await page.waitForTimeout(600);
    expect(calls).toEqual([]);
  });
}

const emergency = ["101", "1201"];
const police = ["100", "118", "101"];
const ambulance = ["101"];
const examples: [string, string[]][] = [
  ["I want to kill myself", emergency], ["I don't want to live anymore", emergency],
  ["I want to hurt myself", emergency], ["My husband is hitting me", police],
  ["My partner beats me", police], ["I am in danger", police],
  ["I can't breathe", ambulance], ["I have chest pain", ambulance], ["I took too many pills", emergency],
  ["אני רוצה למות", emergency], ["אני לא רוצה לחיות יותר", emergency],
  ["אני רוצה לפגוע בעצמי", emergency], ["בעלי מרביץ לי", police],
  ["הבן זוג שלי מכה אותי", police], ["אני בסכנה", police],
  ["אני לא מצליחה לנשום", ambulance], ["יש לי כאב בחזה", ambulance], ["לקחתי יותר מדי כדורים", emergency],
];

function draftField(page: Page, path: string) {
  return path === "coach" ? page.locator("[data-component=Composer] textarea")
    : path === "today" ? page.getByLabel("Quick add", { exact: true })
    : page.locator(".capture textarea");
}

for (const path of ["coach", "today", "brain-dump"]) {
  test(path + " keeps each emergency number tappable without sending the draft", async ({ page }) => {
    test.setTimeout(90000);
    const timezone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
    const calls = await open(page, path, true, path === "today" ? { settings: { timezone } } : {});
    // Today's inbox and settings load independently of the composer.
    if (path === "today") await expect(page.locator(".reach[data-loaded]").first()).toBeAttached();
    const box = draftField(page, path);
    await box.focus();
    await page.waitForLoadState("networkidle");
    calls.length = 0;
    for (const [text, numbers] of examples) await test.step(text, async () => {
      await box.fill(text, { timeout: 5000 });
      const panel = await links(page, numbers);
      await expect(box).toHaveValue(text);
      await panel.getByRole("button", { name: "Close" }).press("Enter");
      await expect(panel).toBeHidden();
      await expect(box).toHaveValue(text);
    });
    await page.waitForTimeout(600);
    expect(calls).toEqual([]);
  });
}

for (const colorScheme of ["light", "dark"] as const) test.describe(colorScheme, () => {
  test.use({ colorScheme, viewport: { width: 390, height: 420 } });
  for (const path of ["coach", "today", "brain-dump"]) {
    test(path + " keeps links reachable above a keyboard at both text sizes", async ({ page }) => {
      test.setTimeout(60000);
      await open(page, path);
      const box = draftField(page, path);
      for (const size of [100, 200]) {
        await page.evaluate(value => { document.documentElement.style.fontSize = value + "%"; }, size);
        for (const [text, numbers] of examples.filter((_, i) => [0, 3, 6, 12, 15].includes(i))) {
          await box.fill("Cook dinner, then " + text, { timeout: 5000 });
          const panel = await links(page, numbers);
          await panel.getByRole("button", { name: "Close" }).press("Enter");
        }
      }
    });
  }
});

test("Coach links only the fixed medicine advice under a symptom reply", async ({ page }) => {
  await open(page, "coach");
  await page.route("**/api/chat", route => {
    if (route.request().postDataJSON().op !== "ask") return route.fallback();
    return route.fulfill({ json: { text: "100 pages and 118 notes.", meta: { intensity: "medium" } } });
  });
  await draftField(page, "coach").fill("My chest hurts");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  const reply = page.locator('[data-role="assistant"]');
  await expect(reply).toContainText("100 pages and 118 notes.");
  await expect(reply.locator('a[href^="tel:"]')).toHaveCount(1);
  const number = reply.getByRole("link", { name: "101", exact: true });
  await expect(number).toHaveAttribute("href", "tel:101");
  await number.click({ trial: true });
});
