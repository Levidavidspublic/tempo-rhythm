// Supplement the two-width walk on its disposable server. Never persist codes or browser state.
import { strict as assert } from "node:assert";
import { expect as strict, type Page } from "@playwright/test";
import { resolve } from "node:path";
const expect = strict.configure({ timeout: 20000 });

type Fixture = {
  page: Page;
  beta: string;
  width: number;
  user: { email: string };
  flow(path: string): Promise<void>;
};

export async function walkPhone({ page, beta, width, user, flow }: Fixture,
  pending: string, inbox: (email: string) => string | undefined) {
  const bundle = process.env.PHONE_EXPORT;
  const output = process.env.PHONE_PICTURES;
  assert(bundle && output && new URL(beta).hostname === "localhost");
  const browser = page.context().browser();
  assert(browser);
  const names = ["Read a page", "Water the basil", "Pack a lunch"];
  await flow("tasks");
  for (const title of names) {
    await page.locator("input[name=task]").fill(title);
    await page.getByRole("button", { name: "Add task", exact: true }).click();
    await page.getByRole("button", { name: title, exact: true }).waitFor();
  }
  await flow("today");
  const webChecks = page.locator(".today-task [role=checkbox]");
  await expect(webChecks).toHaveCount(3);
  const titles = await webChecks.evaluateAll(nodes => nodes.map(n => n.getAttribute("aria-label")));
  assert.deepEqual([...titles].sort(), [...names].sort());
  const phone = await browser.newPage({ignoreHTTPSErrors:true, viewport: page.viewportSize()});
  phone.setDefaultTimeout(15000);
  const service = "https://127.0.0.1:" + process.env.TEMPO_WALK_INSFORGE_PORT;
  let taskRequests = 0;
  phone.on("requestfailed", request => console.log("Expo transport failure", new URL(request.url()).pathname, request.failure()?.errorText));
  phone.on("response", response => {
    const url = new URL(response.url());
    if (url.pathname.startsWith("/api/") && !url.pathname.endsWith("/current")) console.log("Expo API", url.pathname, response.status());
  });
  phone.on("pageerror", error => console.log("Expo runtime error", error.name));
  await phone.route("**/*", route => {
    const {origin, pathname} = new URL(route.request().url());
    if (origin === service && pathname.startsWith("/api/")) {
      if (pathname.endsWith("/tasks")) taskRequests++;
      return route.continue();
    }
    if (origin !== service) return route.abort();
    const path = resolve(bundle, "." + (pathname === "/" ? "/index.html" : pathname));
    return path.startsWith(resolve(bundle) + "/") ? route.fulfill({ path }) : route.abort();
  });
  const button = (name: string) => phone.getByRole("button", { name, exact: true });
  const shots = async (label: string) => {
    for (const colorScheme of ["light", "dark"] as const) {
      await phone.emulateMedia({ colorScheme });
      await phone.evaluate(async () => { await document.fonts.ready; await new Promise(requestAnimationFrame); });
      assert(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await phone.screenshot({path: output + "/" + label + "-" + width + "-" + colorScheme + ".png"});
    }
  };
  function codeForRejection(actual:string|undefined) {
    return actual==="111111"?"222222":"111111";
  }
  async function login(email: string) {
    await phone.getByLabel("Email address").fill(email);
    await button("Send code").click();
    const field = phone.getByLabel("Six-digit code");
    await field.waitFor().catch(async error => {
      console.log("Expo code form", await phone.getByRole("alert").count(), "alert(s)", inbox(email) ? "delivered" : "not delivered");
      throw error;
    });
    if (email === pending) {
      await field.fill(codeForRejection(inbox(email)));
      await button("Sign in").click();
      await phone.getByRole("alert").waitFor();
      await expect(phone.getByRole("checkbox")).toHaveCount(0);
    }
    const code = inbox(email);
    assert(code);
    await field.fill(code);
    await button("Sign in").click();
  }
  try {
    // Mount the static bundle beside the local API. All API traffic goes to the fixture.
    await phone.goto(service);
    await button("Send code").waitFor();
    await shots("after");
    await login(pending);
    await phone.getByText("Waiting for approval").waitFor();
    await expect(phone.getByRole("checkbox")).toHaveCount(0);
    assert.equal(taskRequests, 0);
    await shots("waiting");
    await button("Sign out").click();
    await login(user.email);
    const checks = phone.getByRole("checkbox");
    await expect(checks).toHaveCount(3);
    assert.deepEqual(await checks.evaluateAll(nodes => nodes.map(n => n.getAttribute("aria-label"))), titles);
    await shots("today");
    await checks.first().click();
    await expect(checks.first()).toBeChecked();
    await shots("ticked");
    await page.reload();
    assert(titles[0]);
    await expect(page.getByRole("checkbox", { name: titles[0], exact: true })).toBeChecked();
    console.log("Expo and web agree on three rows and saved completion at", width);
  } finally {
    await phone.close();
  }
}
