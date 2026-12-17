import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";

// Exercise the mounted workspace, including a late restore for the previous owner.
// The virtual modules keep the fixture out of the Next app and other test processes.
test("switching accounts discards the previous workspace and ignores late restores", async ({ page }) => {
  test.setTimeout(20000);
  const bundle = execFileSync("bun", ["tests/e2e/beta-flow-bundle.ts"], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  page.setDefaultTimeout(5000);
  await page.route("https://beta.example.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<body></body>" })
  );
  await page.goto("https://beta.example.com/settings");
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.addScriptTag({
    content: "window.process={env:{}};" + bundle,
  });
  await page.getByText("Alice@example.com").waitFor();
  await page.evaluate("void window.switchOwner()");
  await page.getByText("Alice@example.com").waitFor({ state: "hidden" });
  await page.evaluate("void window.switchOwner()");
  await page.getByText("Bea@example.com").waitFor();
  await page.evaluate("window.late()");
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  );
  const text = await page.locator("body").innerText();
  expect(text).toContain("Bea@example.com");
  expect(text).not.toMatch(/Alice|Practice|Plan and billing|Approvals/);
  expect(errors).toEqual([]);
  expect(requests).toEqual([]);
  console.log("PASS beta-flow.spec.ts: switching accounts discards the previous workspace and ignores late restores");
});
