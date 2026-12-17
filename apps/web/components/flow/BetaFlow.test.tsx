import { build } from "bun";
import { expect, test } from "bun:test";
import { chromium } from "@playwright/test";

// Exercise the mounted workspace, including a late restore for the previous owner.
// The virtual modules keep the fixture out of the Next app and other test processes.
test("switching accounts discards the previous workspace and ignores late restores", async () => {
  const result = await build({
    entrypoints: [import.meta.path],
    target: "browser",
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [
      {
        name: "beta-session",
        setup(build) {
          build.onLoad({ filter: /BetaFlow\.test\.tsx$/ }, () => ({
            loader: "tsx",
            contents: `
            import {createRoot} from "react-dom/client";
            import {LiveFlow} from "./Auth";
            import {LocaleProvider} from "../providers/LocaleProvider";
            import {ThemeProvider} from "../providers/ThemeProvider";
            createRoot(document.body).render(
              <ThemeProvider><LocaleProvider><LiveFlow path="/settings" /></LocaleProvider></ThemeProvider>
            );
          `,
          }));
          build.onLoad({ filter: /flow\/adapter\.ts$/ }, () => ({
            loader: "ts",
            contents: `
            import { practice } from "./practice";
            function session(name) {
              const {client, account} = practice();
              account.profile = {name, onboardedAt: 1};
              account.user.email = name + "@example.com";
              account.access.isAdmin = true;
              return {status:"approved", client, account};
            }
            export function browserAdapter() {
              const a = session("Alice"), b = session("Bea");
              let calls = 0;
              return {
                subscribe(fn) { window.switchOwner = fn; },
                async restore() {
                  if (++calls === 1) return a;
                  if (calls === 2) return new Promise(resolve => window.late = () => resolve(a));
                  return b;
                }
              };
            }
          `,
          }));
          build.onLoad({ filter: /\.css$/ }, () => ({ loader: "js", contents: "" }));
        },
      },
    ],
  });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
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
      content: "window.process={env:{}};" + (await result.outputs[0].text()),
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
  } finally {
    await browser.close();
  }
}, 20000);
