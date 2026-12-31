import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { expect, type Page, test } from "@playwright/test";

// Mount the real Settings and sign-out path. Only the identity adapter is local.
// A fresh practice session issues a new browser-wide identity on each Settings visit.
const adapter = `
import { practice } from "./practice";
export function browserAdapter() {
  const { account, client, signOut } = practice();
  document.cookie = "practice=" + account.user.id + "; Path=/";
  return {
    subscribe() {},
    async restore() {
      account.profile = await client.updateProfile(account.user.id, { onboardedAt: 1 });
      return { status: "approved", account, client };
    },
    async signOut() {
      signOut();
      document.cookie = "practice=; Max-Age=0; Path=/";
    }
  };
}`;

const settings = `
import { createRoot } from "react-dom/client";
import { LiveFlow } from "./components/flow/Auth";
import { LocaleProvider } from "./components/providers/LocaleProvider";
import { ThemeProvider } from "./components/providers/ThemeProvider";
createRoot(document.getElementById("root")).render(
  <LocaleProvider><ThemeProvider><LiveFlow path="/settings" /></ThemeProvider></LocaleProvider>
);`;

// Playwright runs in Node. Isolate Bun's bundler, switch and in-memory RPC per test.
const fixture = `
import Page from "./app/offline/page";
import { GET, POST } from "./app/offline/worker/route";
import { renderToString } from "react-dom/server";
import { owner } from "./lib/server/ops/connect";
import { flowRoute } from "./lib/server/ops/flow/proposals";


delete process.env.NEXT_PUBLIC_TEMPO_PART_OFFLINE;
const assets = new Map();
async function build(entry, files = {}) {
  const bundle = await Bun.build({
    entrypoints: [entry], files, target: "browser", tsconfig: "./tsconfig.json",
    plugins: [{ name: "practice", setup(builder) {
      builder.onLoad({ filter: /insforge[/]flow[/]adapter[.]ts$/ }, () => ({
        contents: ${JSON.stringify(adapter)}, loader: "ts"
      }));
    }}],
    define: { global: "globalThis", "process.env": "{}", "process.env.NODE_ENV": JSON.stringify("production") }
  });
  if (!bundle.success) throw new AggregateError(bundle.logs);
  for (const file of bundle.outputs) assets.set("/_next/static/" + file.path.split("/").pop(), file);
}
await build("./settings.tsx", {
  "./settings.tsx": ${JSON.stringify(settings)},
});
function html(entry, content = "") {
  return new Response('<!doctype html><meta charset="utf-8"><div id="root">' + content +
    '</div><script type="module" src="/_next/static/' + entry + '.js"></script>',
    { headers: { "content-type": "text/html" } });
}

// Keep one receipt per owner and token. An unexpected new token makes a second
// row even if the task ID repeats, so a map keyed by task ID cannot hide it.
const receipts = new Map();
const attempts = [];
async function db(name, { u, op, a }) {
  if (name !== "flow_offline") throw Error(name);
  if (op === "read") return { owner: u, rows: [...receipts.values()].filter(r => r.owner === u) };
  attempts.push(a);
  receipts.set(u + ":" + a.token, a);
  return { saved: true };
}
const server = Bun.serve({
  hostname: "127.0.0.1", port: 0,
  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === "/enable") {
      process.env.NEXT_PUBLIC_TEMPO_PART_OFFLINE = "1";
      await build("./components/parts/offline/walk.fixture.tsx");
      return new Response(null);
    }
    if (path === "/state") return Response.json({ attempts, rows: [...receipts.values()] });
    if (path === "/settings") return html("settings");
    if (path === "/sign-in") return new Response("Signed out");
    if (path === "/api/flow/coach") return Response.json({ ...await request.json(), allowed: true });
    if (assets.has(path)) return new Response(assets.get(path));
    if (path === "/offline") {
      try {
        return html("walk.fixture", renderToString(await Page()));
      } catch (error) {
        if (error.digest !== "NEXT_HTTP_ERROR_FALLBACK;404") throw error;
      }
    }
    if (path === "/offline/worker") {
      if (request.method === "GET") return GET();
      if (!process.env.NEXT_PUBLIC_TEMPO_PART_OFFLINE) return POST(request);
      const { offline } = await import("./lib/server/ops/parts/offline");
      const id = new Bun.CookieMap(request.headers.get("cookie") ?? "").get("practice");
      return flowRoute(request, offline, db, req => owner(req, false, async () => id ? {
        user: { id, email: "garden@example.invalid", emailVerified: true },
        gate: { user_id: id, is_active: true, deleted_at: null, approval_status: "approved" }
      } : null));
    }
    return new Response(null, { status: 404 });
  }
});
console.log(server.url.href);
`;

const saved = "MarigoldPebble";
const pending = "CloverLantern";

async function checkClear(page: Page, owner: string) {
	const found = await page.evaluate(
		async ({ markers, owner }) => {
			const hits = new Set<string>();
			function inspect(where: string, value: unknown) {
				const text = JSON.stringify(value) ?? "";
				if (markers.some((word) => text.includes(word))) hits.add(where);
			}
			inspect("page", document.documentElement.outerHTML);
			inspect(
				"fields",
				Array.from(
					document.querySelectorAll("textarea,input"),
					(el) => (el as HTMLInputElement).value,
				),
			);
			inspect("local", localStorage);
			inspect("session", sessionStorage);
			if (localStorage.getItem("tempo:offline:v1:" + owner) !== null)
				hits.add("vault");
			if (localStorage.getItem("tempo:offline:active") === owner)
				hits.add("active");

			function read<T>(req: IDBRequest<T>) {
				return new Promise<T>((resolve, reject) => {
					req.onsuccess = () => resolve(req.result);
					req.onerror = () => reject(req.error);
				});
			}
			for (const { name } of await indexedDB.databases()) {
				inspect("IndexedDB", name);
				const db = await read(indexedDB.open(name!));
				try {
					for (const key of db.objectStoreNames) {
						const store = db.transaction(key).objectStore(key);
						inspect("IndexedDB", [
							name,
							key,
							...(await Promise.all([
								read(store.getAllKeys()),
								read(store.getAll()),
							])),
						]);
					}
				} finally {
					db.close();
				}
			}
			for (const name of await caches.keys()) {
				inspect("cache", name);
				const cache = await caches.open(name);
				for (const request of await cache.keys()) {
					const response = (await cache.match(request))!;
					inspect("cache", [
						name,
						request.url,
						[...request.headers],
						[...response.headers],
						await response.text(),
					]);
				}
			}
			return [...hits];
		},
		{ markers: [saved, pending], owner },
	);
	expect(found).toEqual([]);
}

test("offline tasks survive a cold start and retries, then sign-out separates accounts", async ({
	context,
	page: settingsPage,
	request,
}) => {
	test.setTimeout(180_000);
	const server = spawn("bun", ["-e", fixture], {
		cwd: "apps/web",
		stdio: ["ignore", "pipe", "inherit"],
	});
	try {
		const lines = createInterface({ input: server.stdout });
		const { value: root } = await lines[Symbol.asyncIterator]().next();
		expect(root).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
		const address = root + "offline";
		const worker = address + "/worker";
		const state = async () => (await request.get(root + "state")).json();
		expect((await request.get(address)).status()).toBe(404);
		expect((await request.get(worker)).status()).toBe(404);
		expect((await request.post(worker)).status()).toBe(404);
		expect((await request.post(root + "enable")).ok()).toBeTruthy();

		const signOut = settingsPage
			.locator("main fieldset")
			.getByRole("button", { name: "Sign out", exact: true });
		async function signIn() {
			await settingsPage.goto(root + "settings");
			await expect(signOut).toBeVisible();
			const cookie = (await context.cookies(root)).find(
				(c) => c.name === "practice",
			);
			expect(cookie).toBeDefined();
			return cookie!.value;
		}
		const first = await signIn();
		let page = await context.newPage();
		async function open(setup: boolean) {
			const response = await page.goto(address);
			if (!setup) {
				expect(response?.fromServiceWorker()).toBe(true);
				expect(
					await page.evaluate(() =>
						fetch("/state").then(
							() => true,
							() => false,
						),
					),
				).toBe(false);
				// A worker navigation can reset Chromium's online flag despite the failed probe.
				const target = await context.newCDPSession(page);
				await target.send("Network.overrideNetworkState", {
					offline: true,
					latency: 0,
					downloadThroughput: -1,
					uploadThroughput: -1,
				});
				expect(await page.evaluate(() => navigator.onLine)).toBe(false);
			}
			await expect(page.locator("input[type=password]")).toBeVisible();
			await page
				.locator("input[type=password]")
				.fill("a garden beside the sea");
			await page
				.getByRole("button", { name: setup ? "Save on this device" : "Unlock" })
				.click();
			await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
		}
		async function cold() {
			await page.close();
			page = await context.newPage();
			await open(false);
		}
		async function add(title: string) {
			await page.locator("textarea").fill(title);
			await page.getByRole("button", { name: "Add task" }).click();
			await expect(page.getByText("Saved here, will be sent.")).toBeVisible();
			await expect(page.getByText(title, { exact: true })).toBeVisible();
		}

		await open(true);
		await page.waitForFunction(
			async () => !!(await caches.match("/offline")),
			null,
			{ timeout: 15_000 },
		);
		await context.setOffline(true);
		await cold();
		await add(saved);
		await cold();
		await expect(page.getByText(saved, { exact: true })).toBeVisible();
		expect((await state()).attempts).toEqual([]);

		// Consume the successful response before dropping it at the browser boundary.
		await page.evaluate(() => {
			const send = window.fetch;
			window.fetch = async (url, init) => {
				const response = await send(url, init);
				if (
					typeof init?.body === "string" &&
					JSON.parse(init.body).op === "save" &&
					response.ok
				) {
					await response.text();
					window.fetch = send;
					document.body.dataset.lost = "yes";
					throw new TypeError("Lost response");
				}
				return response;
			};
		});
		await context.setOffline(false);
		await expect(page.locator("body")).toHaveAttribute("data-lost", "yes");
		await context.setOffline(true);
		await context.setOffline(false);
		await expect(page.getByText("Up to date.")).toBeVisible();
		const { rows, attempts } = await state();
		expect(rows).toEqual([
			expect.objectContaining({ words: saved, owner: first, kind: "task" }),
		]);
		expect(rows[0].token).toBeTruthy();
		expect(attempts).toEqual([rows[0], rows[0]]);
		await expect(page.getByText(saved, { exact: true })).toHaveCount(1);

		await context.setOffline(true);
		await add(pending);
		async function leave(confirm: boolean) {
			await signOut.click();
			const warning = settingsPage.getByText(
				/removes.*offline copy.*unsynced words.*Cancel/i,
			);
			await expect(warning).toBeVisible();
			if (confirm) {
				const dialog = settingsPage.waitForEvent("dialog", { timeout: 10_000 });
				const click = settingsPage
					.getByRole("button", { name: "Yes, sign out", exact: true })
					.click();
				await (await dialog).accept();
				await click;
			} else
				await settingsPage
					.getByRole("button", { name: "Stay signed in", exact: true })
					.click();
		}
		await leave(false);
		await cold();
		await expect(page.getByText(pending, { exact: true })).toBeVisible();
		await leave(true);
		await expect(page.getByText("Your words are locked.")).toBeVisible();
		await checkClear(page, first);
		await context.setOffline(false);
		expect(
			(await context.cookies(root)).some((c) => c.name === "practice"),
		).toBe(false);
		await settingsPage.goto(root + "sign-in");
		await checkClear(settingsPage, first);
		await page.getByRole("button", { name: "Open again" }).click();
		await expect(page.getByText(/Sign in to Tempo again/)).toBeVisible();

		const sent: string[] = [];
		const requests: string[] = [];
		context.on("request", (r) => {
			requests.push(r.url(), r.postData() ?? "");
			if (r.url() === worker && r.method() === "POST")
				sent.push(r.postData() ?? "");
		});
		const second = await signIn();
		expect(second).not.toBe(first);
		await checkClear(page, first);
		await open(true);
		expect(
			await page.evaluate(() => localStorage.getItem("tempo:offline:active")),
		).toBe(second);
		await checkClear(page, first);
		await expect(page.getByText("Up to date.")).toBeVisible();
		await context.setOffline(true);
		await cold();
		await context.setOffline(false);
		await expect(page.getByText("Up to date.")).toBeVisible();
		await checkClear(page, first);
		await checkClear(settingsPage, first);
		for (const marker of [saved, pending])
			expect(requests.join(" ")).not.toContain(marker);
		expect(sent.length).toBeGreaterThan(0);
		for (const body of sent)
			expect(JSON.parse(body)).toEqual({ op: "read", version: 1 });
		expect(await state()).toEqual({ attempts, rows });
	} finally {
		server.kill();
	}
});
