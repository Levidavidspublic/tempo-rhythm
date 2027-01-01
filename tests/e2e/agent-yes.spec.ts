import { expect, test } from "@playwright/test";
import { mount, prepare } from "./jan-help-page";

test.beforeAll(prepare);
test.use({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });

test("Review the exact words on a phone and send one answer for two taps", async ({ page }) => {
  const answers: Record<string, unknown>[] = [];
  const card = {
    kind: "crew", id: "00000000-0000-4000-8000-000000000022", stamp: "b".repeat(64),
    who: "Sage", what: "Send the brief", target: "Rose", words: "Order roses", detail: "Garden",
    cents: 15, since: new Date().toISOString(), until: new Date(Date.now() + 3600000).toISOString(), limit: 4000,
  };
  const second = { ...card, id: "00000000-0000-4000-8000-000000000033", kind: "room",
    what: "Publish", stamp: "c".repeat(64), words: "Show the flowers" };
  await page.addInitScript(() => {
    Object.defineProperty(window, "process", {
      get: () => ({ env: { NEXT_PUBLIC_TEMPO_PART_AGENT_YES: "1", NEXT_PUBLIC_TEMPO_PART_AGENTROOM: "1" } }), set() {},
    });
  });
  await page.route("**/*", route => {
    const req = route.request();
    if (req.url() === "https://local.invalid/agents")
      return route.fulfill({ contentType: "text/html", body: "<body></body>" });
    if (req.method() !== "POST") return route.abort();
    const data = req.postDataJSON();
    if (req.url().endsWith("/api/flow/agentroom"))
      return route.fulfill({ json: { owner: "00000000-0000-4000-8000-000000000003",
        at: Date.now(), self: false, cards: [], missing: [], more: false } });
    if (data.op === "first_words")
      return route.fulfill({ json: { allowed: true, owner: data.owner, version: data.version } });
    if (data.op === "agent_yes") {
      if (data.decision !== "list") answers.push(data);
      return route.fulfill({ json: { uid: data.uid, access: true, ok: true,
        items: [card, second].filter(item => !answers.some(answer => answer.id === item.id)) } });
    }
    return route.fulfill({ json: { items: [], agents: [], updates: [], settings: { everyMinutes: 30 }, jobs: [], tools: [] } });
  });
  await page.goto("https://local.invalid/agents");
  await mount(page);
  const list = page.getByRole("region", { name: "Agent requests" });
  await expect(list).toContainText("Sage");
  await expect(list).toContainText("Rose");
  await expect(list).toContainText("$0.15");
  await expect(list).toContainText("1 more");
  await expect(list.getByText("Show the flowers")).toBeHidden();
  expect(await list.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  await list.getByRole("button", { name: "Change" }).click();
  const field = list.getByLabel("Change the words");
  await field.fill("I want to kill myself");
  for (const phone of ["101", "1201"])
    await expect(page.locator('a[href="tel:' + phone + '"]:visible').first()).toBeVisible();
  expect(answers).toHaveLength(0);
  await field.fill("Order yellow roses");
  await list.getByRole("button", { name: "Review changes" }).click();
  await expect(list).toContainText("Order yellow roses");
  expect(answers).toHaveLength(0);
  await list.getByRole("button", { name: "Yes" }).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(list).toContainText("Approved once.");
  expect(answers).toHaveLength(1);
  expect(answers[0]).toMatchObject({ decision: "yes", id: card.id, stamp: card.stamp, edit: "Order yellow roses" });
  await expect(list).toContainText("Show the flowers");
  await page.waitForTimeout(500);
  await list.getByRole("button", { name: "No", exact: true }).click();
  await expect(list).toContainText("Nothing needs your approval.");
  expect(answers[1]).toMatchObject({ decision: "no", id: second.id });
});
