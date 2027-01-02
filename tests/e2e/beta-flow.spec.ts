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
  await page.evaluate(() => {
    const original = window.fetch;
    const workspaceReads = { age: 0, gone_ticket: 0, needs_you: 0, seen: 0, settings: 0 };
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    Object.assign(window, { workspaceReads });
    window.fetch = (url, init) => {
      if (init?.method === "POST") {
        if (url === "/api/flow/today" && init.body === JSON.stringify({ op: "work_hours" })) {
          return Promise.resolve(Response.json({}));
        }
        if (url === "/api/flow/reach" && init.body === JSON.stringify({ timeZone, op: "seen" })) {
          workspaceReads.seen++;
          return Promise.resolve(Response.json({ seenTimeZone: timeZone }));
        }
        if (url === "/api/flow/reach" && init.body === JSON.stringify({ op: "settings" })) {
          const morningAt = ++workspaceReads.settings === 1 ? "07:00" : "09:00";
          return Promise.resolve(Response.json({
            settings: { morningAt, eveningAt: "18:00", quietFrom: "22:00", quietTo: "06:00", maxPerDay: 2 },
          }));
        }
        if (url === "/api/flow/access" && init.body === JSON.stringify({ op: "gone_ticket" })) {
          workspaceReads.gone_ticket++;
          return Promise.resolve(Response.json({}));
        }
        if (url === "/api/flow/access" && JSON.parse(String(init.body)).op === "age") {
          workspaceReads.age++;
          return Promise.resolve(Response.json({ ask: false }));
        }
        if (url === "/api/rooms" && init.body === JSON.stringify({ op: "needs_you" })) {
          workspaceReads.needs_you++;
          return Promise.resolve(Response.json({ items: [] }));
        }
      }
      return original(url, init);
    };
  });
  await page.addScriptTag({
    content: "window.process={env:{}};" + bundle,
  });
  const paint = () => page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  );
  const alice = page.getByText("Alice@example.com");
  await alice.waitFor();
  // Both accounts are admins, so track the button's identity across the switch.
  const adminName = "Approvals and agent account";
  const admin = page.getByRole("button", { name: adminName, exact: true });
  expect(await admin.isVisible()).toBe(true);
  const aliceAdmin = await admin.elementHandle();
  const morning = page.getByLabel("Morning plan", { exact: true });
  await expect(morning).toHaveValue("07:00");
  expect((await page.locator("body").innerText()).split("\n")).toContain(adminName);
  // The first notification starts a recheck without confirming a new owner.
  await page.evaluate("void window.switchOwner()");
  expect(await page.evaluate("typeof window.late")).toBe("function");
  await paint();
  expect(await alice.isVisible()).toBe(true);
  expect(await aliceAdmin.isVisible()).toBe(true);
  expect(await page.evaluate("window.workspaceReads")).toEqual({ age: 1, gone_ticket: 1, needs_you: 1, seen: 1, settings: 1 });

  await page.evaluate("void window.switchOwner()");
  const firstBea = await page.waitForFunction((previous) => {
    const text = document.body.innerText;
    return text.includes("Bea@example.com") && { text, aliceConnected: previous.isConnected };
  }, aliceAdmin);
  expect(await firstBea.jsonValue()).toEqual({
    text: expect.not.stringContaining("Alice"),
    aliceConnected: false,
  });
  await page.getByText("Bea@example.com").waitFor();
  expect(await admin.isVisible()).toBe(true);
  const beaAdmin = await admin.elementHandle();
  await page.evaluate("window.late()");
  await expect(morning).toHaveValue("09:00");
  await paint();
  const text = await page.locator("body").innerText();
  expect(text).toContain("Bea@example.com");
  expect(text).not.toMatch(/Alice|Practice|Plan and billing/);
  expect(text.match(/Approvals[^\n]*/g)).toEqual([adminName]);
  expect(await admin.isVisible()).toBe(true);
  expect(await admin.evaluate((button, original) => button === original, beaAdmin)).toBe(true);
  expect(await page.evaluate("window.workspaceReads")).toEqual({ age: 2, gone_ticket: 2, needs_you: 2, seen: 2, settings: 2 });
  expect(errors).toEqual([]);
  expect(requests).toEqual([]);
  console.log("PASS beta-flow.spec.ts: switching accounts discards the previous workspace and ignores late restores");
});

async function heldSave(page: import("@playwright/test").Page) {
  const bundle = execFileSync("bun", ["tests/e2e/beta-flow-bundle.ts"], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  await page.route("**/*", route => route.request().method() === "POST"
    ? route.fulfill({ json: { items: [], settings: {} } })
    : route.fulfill({ contentType: "text/html", body: "<body></body>" }));
  await page.goto("https://beta.example.com/settings");
  await page.addScriptTag({ content: "window.process={env:{}};window.holdSave=true;" + bundle });
  const name = page.getByLabel("Display name");
  await name.fill("Robin");
  await name.blur();
  await page.waitForFunction("!!window.finishSave");
  await name.fill("Robin New");
  return name;
}

test("a save settling behind the access sheet releases the workspace once", async ({ page }) => {
  const name = await heldSave(page);
  await page.evaluate("window.locked=true;window.switchOwner()");
  await expect(name).toHaveCount(0);
  await page.evaluate("window.finishSave()");
  await page.evaluate("window.locked=false;window.switchOwner()");
  await expect(name).toHaveValue("Robin New");
  await expect(page.locator("fieldset[aria-busy]").filter({ has: name })).toHaveAttribute("aria-busy", "false", { timeout: 3000 });
  expect(await page.evaluate("window.writes")).toEqual(["Robin"]);
});

for (const fails of [false, true]) {
  for (const hidden of [true, false]) {
    test(`queued edit when a save ${fails ? "fails" : "succeeds"} ${hidden ? "behind the sheet" : "after return"}`, async ({ page }) => {
      const name = await heldSave(page);
      const busy = page.locator("fieldset[aria-busy]").filter({ has: name });
      await name.press("Tab");
      await page.evaluate("window.locked=true;window.switchOwner()");
      await expect(name).toHaveCount(0);
      const settle = () => page.evaluate(`window.finishSave(${fails})`);
      if (hidden) await settle();
      expect(await page.evaluate("window.writes")).toEqual(["Robin"]);
      await page.evaluate("window.locked=false;window.switchOwner()");
      await expect(name).toHaveValue("Robin New");
      if (!hidden) await settle();
      if (fails) await expect(page.locator("#flow-error")).toContainText("Please retry", { timeout: 3000 });
      await expect(busy).toHaveAttribute("aria-busy", "false");
      const sent = fails ? ["Robin"] : ["Robin", "Robin New"];
      expect(await page.evaluate("window.writes")).toEqual(sent);
      await name.fill("Later");
      await name.press("Tab");
      await expect(busy).toHaveAttribute("aria-busy", "false");
      expect(await page.evaluate("window.writes")).toEqual([...sent, "Later"]);
      await expect(name).toHaveValue("Later");
    });
  }
}
