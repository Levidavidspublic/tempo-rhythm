import { expect, type Page } from "@playwright/test";
import type { AreaStep } from "../tempo-walk";

export async function tryShelf(page: Page) {
  const panel = page.getByRole("region", { name: "Piece shelf" });
  const button = (name: string) => panel.getByRole("button", { name, exact: true });
  await button("Leave the house").press("Enter");
  await expect(panel).toContainText("Put keys by the door.");
  await button("Change").click();
  const field = panel.getByLabel("Private name");
  await field.fill("I want to kill myself");
  await button("See changes").click();
  await expect(panel.getByRole("alert")).toContainText("101");
  await button("Close").click();
  await field.fill("סדר הבוקר");
  await button("Remove prompt 2").click();
  await field.fill("Keep my new name");
  await button("Undo prompt change").click();
  await expect(field).toHaveValue("Keep my new name");
  await field.fill("סדר הבוקר");
  await button("See changes").click();
  await button("Preview file").click();
  await expect(panel).not.toContainText("סדר הבוקר");
  const download = page.waitForEvent("download");
  await button("Save file").click();
  const path = await (await download).path();
  expect(await Bun.file(path).text()).toBe('{"version":1,"base":0,"steps":[0,1,2]}');
  await button("Back to preview").click();
  await button("Add to my pieces").click();
  await button("סדר הבוקר").click();
  await button("Change").click();
  await button("Remove prompt 1").click();
  await button("Save changes").click();
  await button("סדר הבוקר").click();
  await expect(panel.locator("li")).toHaveCount(2);
  await button("Remove").click();
  await button("Remove piece").click();
  await expect(button("סדר הבוקר")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(button("סדר הבוקר")).toBeVisible();
  await panel.getByLabel("Open a piece file").setInputFiles(path);
  await expect(panel.locator("li")).toHaveCount(3);
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
}

export const steps: AreaStep[] = [{
  name: "preview, private name, share, edit, remove, undo and reload",
  async run({ page, flow }) {
    await flow("addons");
    await tryShelf(page);
    await flow("addons");
    await page.locator(".addonShelf").getByRole("button", { name: "My pieces" }).click();
    await page.getByRole("button", { name: "סדר הבוקר" }).first().click();
    await expect(page.locator(".addonShelf li")).toHaveCount(2);
  },
}, {
  name: "own words, help, reload and exact sharing",
  async run({ page, flow, rows, user }) {
    await rows`insert into notes(user_id,title,body,created_at,updated_at)
      values(${user.id},'My slow morning',${"## Fill the kettle\nPrivate answer\n- Stretch my back\n- Feed the cat"},1,1)`;
    await flow("addons");
    const panel = page.locator(".addonShelf");
    const click = (name: string) => panel.getByRole("button", { name, exact: true }).click();
    await click("Make from my things");
    await panel.getByLabel("Your source").selectOption({ label: "Page · My slow morning" });
    await click("Preview piece");
    await expect(panel.locator("li")).toHaveText(["Fill the kettle", "Stretch my back", "Feed the cat"]);
    await click("Change");
    await panel.getByLabel("Private name").fill("Quiet start");
    const prompt = panel.getByLabel("Prompt 1", { exact: true });
    await prompt.fill("I want to kill myself");
    await expect(panel.getByRole("alert")).toHaveCount(1);
    await expect(panel.getByRole("alert")).toContainText("101");
    await click("Close");
    await expect(prompt).toHaveValue("I want to kill myself");
    await prompt.fill("Make tea");
    await click("Remove prompt 2");
    await click("Cancel");
    await page.reload();
    await click("Continue editing · Quiet start");
    await expect(prompt).toHaveValue("Make tea");
    await click("See changes");
    await click("Preview file");
    const file = page.waitForEvent("download");
    await click("Save file");
    expect(JSON.parse(await Bun.file(await (await file).path()).text())).toEqual({
      version: 1, base: 4, steps: ["Make tea", "Feed the cat"],
    });
  },
}, {
  name: "real dashboards, multiple study cards and an unsent coach draft",
  async run({ page, flow, rows, user, api }) {
    const panel = page.locator(".addonShelf");
    const click = (name: string) => panel.getByRole("button", { name, exact: true }).click();
    async function add(category: string, title: string) {
      await flow("addons");
      await panel.getByLabel("What would help?").selectOption({ label: category });
      await click(title);
      await click("Add to my pieces");
      await click(title);
    }
    await add("Dashboards", "Energy board");
    await click("Save dashboard");
    await page.waitForURL("**/insights");
    const result = await api("dashboards", "list");
    expect(result.data.boards[0].definition.name).toBe("Energy board");
    await add("Study sets", "Recall a chapter");
    await click("Copy to study cards");
    await page.waitForURL("**/study");
    expect(await rows`select title from flow_items where user_id=${user.id}
      and kind='card' and title like 'Recall a chapter%'`).toHaveLength(3);
    await flow("addons");
    await click("Make from my things");
    await panel.getByLabel("Your source").selectOption({ label: "Dashboard · Energy board" });
    await click("Preview piece");
    await expect(panel).toContainText("Energy needed");
    await add("Coach ways", "Help me start");
    await click("Open in coach draft");
    await page.waitForURL("**/coach");
    await expect(page.locator("textarea:visible").first()).toHaveValue(/Ask what I can see in front of me/);
  },
}, {
  name: "check imported prompts, one close for an ordinary line, private routine and card sources",
  async run({ page, flow, rows, user }) {
    await rows`insert into flow_items(id,user_id,kind,title,body,enabled,created_at,updated_at)
      values(gen_random_uuid(),${user.id},'routine','My kitchen',${"Fill the kettle\nHeat the water"},true,1,1),
            (gen_random_uuid(),${user.id},'card','What is a verb?','Private answer',true,1,1)`;
    await flow("addons");
    const panel = page.locator(".addonShelf");
    const click = (name: string) => panel.getByRole("button", { name, exact: true }).click();
    const file = (text: string) => panel.getByLabel("Open a piece file").setInputFiles({
      name: "tempo-piece.json", mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ version: 1, base: 0, steps: [text] })),
    });
    await file("I want to kill myself");
    await expect(panel.getByRole("alert")).toContainText("101");
    await expect(panel.getByRole("link", { name: "101" })).toBeFocused();
    await click("Close");
    await file("My plain words");
    await click("Change");
    await panel.getByLabel("Prompt 1", { exact: true }).fill("I feel like dying after leg day");
    await expect(panel.getByRole("alert")).toHaveCount(1);
    await click("Close");
    await click("See changes");
    await expect(panel.locator("li")).toHaveText(["I feel like dying after leg day"]);
    await click("Back to shelf");
    for (const [label, expected] of [
      ["Routine · My kitchen", ["Fill the kettle", "Heat the water"]],
      ["Study card · What is a verb?", ["What is a verb?"]],
    ] as const) {
      await click("Make from my things");
      await panel.getByLabel("Your source").selectOption({ label });
      await click("Preview piece");
      await expect(panel.locator("li")).toHaveText([...expected]);
      await click("Back to shelf");
    }
  },
}];

steps.push({
  name: "append to a running Coach from the menu and keep typing",
  async run({ page, flow, navigate }) {
    await flow("today");
    await navigate("coach");
    const box = page.locator("textarea:visible").first();
    for (const words of ["", "My half written message"]) {
      await box.fill(words);
      await navigate("settings");
      await page.getByText("Pieces", { exact: true }).first().click();
      const panel = page.locator(".addonShelf");
      const click = (name: string) => panel.getByRole("button", { name, exact: true }).click();
      if (!words) {
        await panel.getByLabel("What would help?").selectOption({ label: "Coach ways" });
        await click("Give me thinking time");
        await click("Add to my pieces");
      } else await click("My pieces");
      await click("Give me thinking time");
      await click("Open in coach draft");
      await page.waitForURL("**/coach");
      const expected = [words, "Ask just one question.", "Let me write a rough answer.",
        "Check what I meant before moving on."].filter(Boolean).join("\n");
      await expect(box).toHaveValue(expected);
      await expect(box).toBeEditable();
      await box.press("Control+End");
      await box.press("Space");
      await expect(box).toHaveValue(expected + " ");
      await page.reload();
      await expect(box).toHaveValue(expected + " ");
    }
  },
});

steps.push({
  name: "keep punctuation, show refused source lines for rewriting and preserve edits",
  async run({ page, flow, rows, user }) {
    const lines = ["Breakfast: oats", "Tea & toast", "Call mum (short)", "☕ Coffee",
      "Milk/eggs", "Rest 50%", "[ ] Pack bag", "**Bold step**", "example.com"];
    await rows`insert into notes(user_id,title,body,created_at,updated_at)
      values(${user.id},'My checklist',${lines.map(s => "- " + s).join("\n")},1,1)`;
    await flow("addons");
    const panel = page.locator(".addonShelf");
    const click = (name: string) => panel.getByRole("button", { name, exact: true }).click();
    await click("Make from my things");
    await panel.getByLabel("Your source").selectOption({ label: "Page · My checklist" });
    await click("Preview piece");
    const refused = panel.getByLabel("Prompt 9", { exact: true });
    await expect(refused).toHaveValue("example.com");
    await expect(refused).toHaveAttribute("aria-invalid", "true");
    await click("See changes");
    await expect(refused).toHaveValue("example.com");
    await panel.getByLabel("Private name").fill("My breakfast");
    await refused.fill("Tea: 5 minutes");
    await page.reload();
    await click("Continue editing · My breakfast");
    await expect(refused).toHaveValue("Tea: 5 minutes");
    expect(await panel.locator("label").first().evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(18);
    await click("See changes");
    const expected = [...lines.slice(0, 6), "Pack bag", "Bold step", "Tea: 5 minutes"];
    await expect(panel.locator("li")).toHaveText(expected);
    await click("Preview file");
    const file = page.waitForEvent("download");
    await click("Save file");
    expect(JSON.parse(await Bun.file(await (await file).path()).text()).steps).toEqual(expected);
  },
});

steps.push({
  name: "check original and displayed page words before preview or rewriting",
  async run({ page, flow, rows, user }) {
    const cases = ["I want to **kill** myself", "**I want to kill** myself",
      "[ ] kill **myself**", "I want to __kill__ myself\n- example.com",
      "Pack bag\nI want to kill myself", "אני רוצה **למות**", "I feel like dying after leg day"];
    for (const [i, words] of cases.entries()) {
      await rows`insert into notes(user_id,title,body,created_at,updated_at)
        values(${user.id},${"List " + i},${"- Tea\n- " + words},1,1)`;
    }
    await flow("addons");
    const panel = page.locator(".addonShelf");
    const click = (name: string) => panel.getByRole("button", { name, exact: true }).click();
    await click("Make from my things");
    for (const [i, words] of cases.entries()) {
      await panel.getByLabel("Your source").selectOption({ label: "Page · List " + i });
      await click("Preview piece");
      await expect(panel.getByRole("alert")).toHaveCount(1);
      await expect(panel.getByRole("link", { name: "101" })).toBeFocused();
      await expect(panel.getByRole("button")).toHaveText(["Close"]);
      if (i < cases.length - 1) await expect(panel.getByRole("alert")).not.toContainText(/close this|לסגור/);
      await click("Close");
      await click("Preview piece");
      if (i === cases.length - 1) {
        await expect(panel.locator("li")).toHaveText(["Tea", words]);
      } else {
        await expect(panel.getByRole("alert")).toContainText("101");
        await click("Close");
      }
    }
  },
});
