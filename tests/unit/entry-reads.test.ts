import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { launchChrome } from "./launch-chrome";
import { createTempoBackend, type TempoClient } from "../../packages/utils/src/tempo-backend";

test("opening a day starts both account details together and checks the result", async () => {
  const id = "db8425d7-8fa9-4ff4-89ba-70066e38060e";
  const user = { id, email: "leaf@example.org", emailVerified: true };
  const events: string[] = [];
  const ok = (data: unknown) => ({ data, error: null });
  const client = {
    restoreSession: async () => ok({ user }),
    auth: {
      getCurrentUser: async () => {
        events.push("current");
        return ok({ user });
      },
    },
    database: {
      from: (table: string) => ({
        select: () => ({
          async eq() {
            if (table === "profiles") {
              events.push("profile");
              await new Promise(resolve => setTimeout(resolve, 10));
              events.push("ready");
              return ok([{ user_id: id, name: "Leaf", full_name: null, onboarded_at: 1 }]);
            }
            events.push("account");
            return ok([{
              user_id: id, email: user.email, approval_status: "approved",
              is_active: true, deleted_at: null, role: "user", user_type: "free",
            }]);
          },
        }),
      }),
      async rpc() {
        events.push("premium");
        return ok(false);
      },
    },
  };
  const backend = createTempoBackend(client as unknown as TempoClient);
  expect((await backend.restore()).status).toBe("approved");
  expect(events).toEqual([
    "current", "account", "profile", "premium", "ready", "current", "account", "current",
  ]);
});

test("in a browser the identity checks of several reads do not queue behind each other", async () => {
  const root = join(import.meta.dir, "../..");
  const folder = mkdtempSync(join(tmpdir(), "entry-reads-"));
  let now = 0;
  let most = 0;
  let asked = 0;
  let refuse = 0;
  const user = { id: "db8425d7-8fa9-4ff4-89ba-70066e38060e", email: "leaf@example.org", emailVerified: true };
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(request) {
      if (new URL(request.url).pathname !== "/api/auth/sessions/current")
        return new Response("<!doctype html><body></body>", { headers: { "content-type": "text/html" } });
      const status = ++asked === refuse ? 401 : 200;
      most = Math.max(most, ++now);
      await Bun.sleep(150);
      now--;
      return Response.json({ user }, { status });
    },
  });
  let browser: Awaited<ReturnType<typeof launchChrome>> | undefined;
  try {
    writeFileSync(join(folder, "entry.ts"), `
      import { createTempoBackend } from "${root}/packages/utils/src/tempo-backend";
      import { makeInsforgeDataFetch } from "${root}/apps/web/lib/insforge/client";
      const user = ${JSON.stringify(user)};
      const url = location.origin + "/api/auth/sessions/current";
      // The two ways in which one read asks who is signed in: the shared backend itself, and the SDK through our fetch.
      window.shared = () => createTempoBackend({
        auth: { getCurrentUser: async () => ({ data: { user }, error: null }) },
        database: {},
        getHttpClient: () => ({ baseUrl: location.origin, getHeaders: () => ({ Authorization: "Bearer x" }) }),
      }).current();
      const token = "x." + btoa(JSON.stringify({ exp: Date.now() / 1000 + 3600 })) + ".x";
      const sdk = makeInsforgeDataFetch(async () => ({ data: { user }, error: null }), () => token, fetch.bind(window));
      window.sdk = async () => (await sdk(url)).json();
    `);
    const made = Bun.spawnSync([process.execPath, "build", join(folder, "entry.ts"), "--target", "browser",
      "--define", 'process.env={"NODE_ENV":"production"}', "--tsconfig-override", join(root, "apps/web/tsconfig.json")],
    { cwd: join(root, "apps/web") });
    if (!made.success) throw Error(made.stderr.toString());
    browser = await launchChrome({
      executablePath: [chromium.executablePath(), "/usr/bin/chromium", "/usr/bin/google-chrome"].find(existsSync),
      args: ["--no-sandbox"],
    });
    const page = await browser.newPage();
    // No page.route here: it switches off the browser's own store, and with it the queue.
    await page.goto(server.url.href);
    await page.addScriptTag({ content: made.stdout.toString(), type: "module" });
    await page.waitForFunction(() => "sdk" in window);
    for (const way of ["shared", "sdk"]) {
      most = asked = 0;
      await page.evaluate((name) => Promise.all([1, 2, 3, 4].map(() =>
        (window as unknown as Record<string, () => Promise<unknown>>)[name]())), way);
      // Every read still asks for itself. They only no longer wait for each other.
      expect({ way, asked }).toEqual({ way, asked: 4 });
      expect({ way, most }).toEqual({ way, most: 4 });
    }
    // One refused in the middle fails alone. It never borrows the answer of another.
    asked = 0;
    refuse = 2;
    const ends = await page.evaluate(() => Promise.allSettled([1, 2, 3, 4].map(() =>
      (window as unknown as Record<string, () => Promise<unknown>>).shared())).then((all) => all.map((one) => one.status)));
    expect(ends.sort()).toEqual(["fulfilled", "fulfilled", "fulfilled", "rejected"]);
  } finally {
    await browser?.close();
    server.stop(true);
    rmSync(folder, { recursive: true });
  }
}, 30000);
