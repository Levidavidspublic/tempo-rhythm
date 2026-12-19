// Run with node e2e/task-navigation.mjs [port] against the local Playwright dev server.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, expect } from "@playwright/test";

async function checkActions(page) {
  const actions = page.locator(".tk-row button");
  await expect(actions).toHaveCount(3);
  const main = page.locator(".tp-app__main");
  const coach = page.locator(".tp-coach-fab");
  const [area, button] = await Promise.all([main.boundingBox(), coach.boundingBox()]);
  assert.ok(area && button && (area.y >= button.y + button.height || area.y + area.height <= button.y),
    "Coach must be outside the scrolling content");
  if (page.viewportSize().width === 390) {
    const sizes = await page.locator(".tk-views a, .tk-row__actions button, .tp-tab").evaluateAll(
      (nodes) => nodes.map((node) => parseFloat(getComputedStyle(node).fontSize))
    );
    assert.ok(sizes.every((size) => size >= 16), "Phone task controls need 16px text");
  }
  for (const action of await actions.all()) {
    await action.evaluate((el) => el.scrollIntoView({ block: "end", behavior: "instant" }));
    const hit = await action.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const center = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      const coach = document.querySelector(".tp-coach-fab").getBoundingClientRect();
      const clear = r.bottom <= coach.top || r.top >= coach.bottom ||
        r.right <= coach.left || r.left >= coach.right;
      return { name: el.getAttribute("aria-label"), clear, reachable: el.contains(center) };
    });
    assert.ok(hit.clear && hit.reachable, JSON.stringify(hit));
  }
}

export async function taskNavigation(page, capture) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const tab = page.locator(".tk-views").getByRole("link", { name: "Project", exact: true });
  const add = async (title, project) => {
    await page.getByLabel("Task title", { exact: true }).fill(title);
    await page.getByLabel("Project", { exact: true }).fill(project);
    await button("Add task").click();
    await expect(button("Delete " + title)).toBeVisible();
  };
  await page.goto("/today");
  await expect(tab).toHaveAttribute("href", "/projects");
  await tab.click();
  await expect(page.getByRole("main")).toContainText("No projects yet");
  await expect(page.getByRole("main")).not.toContainText(/home reset/i);
  await page.goBack();
  await add("Pack the blue folder", "Camera");
  await checkActions(page);
  await page.reload();
  await expect(button("Delete Pack the blue folder")).toBeVisible();
  await checkActions(page);
  await expect(tab).toHaveAttribute("href", "/projects/camera");
  await tab.click();
  await expect(page.locator(".tk-row")).toContainText("Pack the blue folder");
  await expect(tab).toHaveAttribute("aria-current", "page");
  await page.goBack();
  await add("Sort the proofs", "Print studio");
  await page.reload();
  await expect(page.locator(".tk-row")).toHaveCount(2);
  await expect(tab).toHaveAttribute("href", "/projects");
  await tab.click();
  for (const [name, path, title] of [
    ["Camera", "camera", "Pack the blue folder"],
    ["Print studio", "print-studio", "Sort the proofs"],
  ]) {
    const link = page.getByRole("main").getByRole("link", { name, exact: true });
    await expect(link).toHaveAttribute("href", "/projects/" + path);
    await link.click();
    await expect(page.locator(".tk-row")).toHaveCount(1);
    await expect(page.locator(".tk-row")).toContainText(title);
    await expect(tab).toHaveAttribute("href", "/projects/" + path);
    await page.goBack();
  }
  await page.goto("/today");
  await button("Delete Sort the proofs").click();
  await page.locator(".tk-row .tp-btn--danger").click();
  await expect(page.locator(".tk-row")).toHaveCount(1);
  await expect(tab).toHaveAttribute("href", "/projects/camera");
  await expect(button("Undo")).toBeVisible();
  await page.locator(".tp-coach-fab").click({ trial: true });
  await checkActions(page);
  if (capture) await capture();
  await add("Loose page", "");
  await expect(tab).toHaveAttribute("href", "/projects");
  await tab.click();
  const choice = page.locator(".tk-screen a.tp-card");
  await expect(choice).toHaveText("Camera");
  await expect(choice).toHaveAttribute("href", "/projects/camera");
  await expect(page.locator(".tk-row")).toHaveCount(0);
  await page.reload();
  await expect(choice).toHaveText("Camera");
  await choice.click();
  await expect(page.locator(".tk-row")).toHaveCount(1);
  await expect(page.locator(".tk-row")).toContainText("Pack the blue folder");
  await page.goBack();
  await expect(choice).toHaveText("Camera");
  await page.goBack();
  await expect(button("Delete Loose page")).toBeVisible();
  const longName = "Studio" + "archive".repeat(12);
  await add("Label prints", longName);
  const chip = page.getByRole("link", { name: longName, exact: true });
  await expect(chip).toHaveAttribute("href", "/projects/" + longName.toLowerCase());
  assert.equal(await page.locator(".tp-app__main").evaluate((el) => el.scrollWidth > el.clientWidth), false);
  await chip.click();
  await expect(page.locator(".tk-row")).toHaveCount(1);
  await expect(page.locator(".tk-row")).toContainText("Label prints");
  await checkActions(page);
  // The initial HTML must prevent submissions until the local store is ready.
  const response = await page.request.get(new URL("/tasks", page.url()).href, { maxRedirects: 0 });
  assert.ok(response.ok());
  const html = await response.text();
  assert.ok(/<input(?=[^>]*aria-label="Task title")(?=[^>]*disabled)[^>]*>/.test(html));
  assert.ok(/<button(?=[^>]*tk-create__add)(?=[^>]*disabled)[^>]*>/.test(html));
  await page.goto("/tasks");
  await expect(button("Add task")).toBeEnabled({ timeout: 20000 });
  await button("Add task").click();
  await expect(page.getByLabel("Task title", { exact: true })).toBeFocused();
  await expect(page.locator("#tk-title-hint")).toBeVisible();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const baseURL = "http://127.0.0.1:" + Number(process.argv[2] ?? 3000);
  const evidence = mkdtempSync(join(tmpdir(), "tempo-navigation-"));
  const browser = await chromium.launch({
    executablePath: existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined,
  });
  try {
    for (const [width, height] of [[1280, 900], [390, 844]]) {
      const page = await browser.newPage({
        baseURL, viewport: { width, height }, hasTouch: width === 390,
        isMobile: width === 390, serviceWorkers: "block", reducedMotion: "reduce",
      });
      await page.route("**/*", (route) =>
        new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort()
      );
      await page.routeWebSocket("**/*", (ws) =>
        ws.url().startsWith(baseURL.replace("http:", "ws:") + "/_next/") ? ws.connectToServer() : ws.close()
      );
      await taskNavigation(page, async () => {
        await page.screenshot({ path: join(evidence, `today-${width}.png`) });
      });
      console.log(width, "project links and task actions passed");
      await page.close();
    }
    console.log("Screenshots saved to", evidence);
  } finally {
    await browser.close();
  }
}
