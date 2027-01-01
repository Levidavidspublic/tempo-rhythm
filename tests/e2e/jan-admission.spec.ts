import { execFileSync, spawn } from "node:child_process";
import { randomInt } from "node:crypto";
import { chromium, expect, test, type BrowserContext, type Page } from "@playwright/test";
import { practice } from "../../apps/web/lib/insforge/flow/practice";
import { betaSignOutPath } from "../../apps/web/lib/surface";
import { firstUse } from "../../scripts/walk/first-words";

const origin = "http://localhost:3000";
const email = "reader@example.invalid";
const saved = "Learn to sail";
const draft = "Read the tide tables";

// Like beta-flow-bundle, mount the production components in a browser-only bundle.
// Keep the real OTP pages, waiting poll, session reader, browser adapter and workspace.
// Next navigation, server actions and the remote data store are local to this context.
let assets: { js: string; css: string };
test.beforeAll(() => {
	const modules = {
		"admission.tsx": `
      import "tailwindcss/preflight.css";
      import { createRoot } from "react-dom/client";
      import { usePathname } from "next/navigation";
      import { BetaEntry } from "@/lib/insforge/beta-entry";
      import { LocaleProvider } from "@/components/providers/LocaleProvider";
      import { ThemeProvider } from "@/components/providers/ThemeProvider";
      import SignUp from "@/app/sign-up/page";
      import SignIn from "@/app/sign-in/page";
      import Verify from "@/app/sign-in/verify/page";
      function Entry() {
        const path = usePathname();
        return <BetaEntry access={document.body.dataset.access}>
          {path === "/sign-up" && <SignUp/>}
          {path === "/sign-in/verify" && <Verify/>}
          {path === "/sign-in" && <SignIn/>}
        </BetaEntry>;
      }
      createRoot(document.body).render(<ThemeProvider><LocaleProvider><Entry/></LocaleProvider></ThemeProvider>);
    `,
		"next/navigation": `
      import { useSyncExternalStore } from "react";
      // Next also notifies usePathname when onboarding replaces the current URL.
      for (const method of ["replaceState", "pushState"]) {
        const original = history[method].bind(history);
        history[method] = (...args) => { original(...args); dispatchEvent(new Event("routechange")); };
      }
      const subscribe = fn => {
        addEventListener("routechange", fn);
        addEventListener("popstate", fn);
        return () => { removeEventListener("routechange", fn); removeEventListener("popstate", fn); };
      };
      export const usePathname = () => useSyncExternalStore(subscribe, () => location.pathname);
      export const useSearchParams = () => new URLSearchParams(location.search);
      export const useRouter = () => ({
        push(path) { history.pushState(null, "", path); },
        replace: path => location.replace(path),
      });
      export const redirect = path => location.replace(path);
      export const unstable_isUnrecognizedActionError = () => false;
    `,
		"convex/react":
			"export const useConvexAuth = () => ({isAuthenticated:false,isLoading:false});",
		"@convex-dev/auth/react": "export const useAuthActions = () => ({});",
		"@/components/providers/providers":
			"export const Providers = ({children}) => children;",
		"@/app/sign-in/insforge-actions": `
      export const requestInsforgeOtp = window.requestCode;
      export const verifyInsforgeOtp = window.verifyCode;
      export const signOutInsforge = window.restart;
      export const signInAgent = () => { throw Error("Unexpected agent sign-in"); };
    `,
		"@insforge/sdk/ssr": `
      export const createServerClient = () => ({setAccessToken() {}});
      export const getAccessTokenCookieName = () => "unused";
    `,
		"@tempo/utils/src/tempo-backend": `
      export { reconciliationIds } from "../../packages/utils/src/tempo-backend";
      export function createTempoBackend() {
        const client = { list: window.list, create: window.create, updateProfile: window.updateProfile };
        return { account: window.account, current: window.current,
          async restore() { return { status: "approved", account: await window.account(), client }; }
        };
      }
    `,
	};
	assets = JSON.parse(
		execFileSync(
			"bun",
			[
				"-e",
				`
    const modules = await Bun.stdin.json();
    const bundle = await Bun.build({
      entrypoints: ["admission.tsx"], target: "browser", minify: true,
      define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_DATA_BACKEND": '"insforge"' },
      plugins: [{ name: "admission", setup(build) {
        build.onResolve({filter: /.*/}, ({path}) => {
          if (Object.hasOwn(modules, path)) return {path, namespace: "fixture"};
        });
        build.onLoad({filter: /.*/, namespace: "fixture"}, ({path}) => ({
          contents: modules[path], resolveDir: process.cwd(), loader: "tsx",
        }));
      }}],
    });
    const read = ext => bundle.outputs.find(file => file.path.endsWith(ext)).text();
    process.stdout.write(JSON.stringify({js: await read(".js"), css: await read(".css")}));
  `,
			],
			{
				cwd: "apps/web",
				input: JSON.stringify(modules),
				encoding: "utf8",
				maxBuffer: 16 * 1024 * 1024,
			},
		),
	);
});

async function admission(
	context: BrowserContext,
	initial: "pending" | "approved",
) {
	context.on("weberror", (error) => {
		throw error.error();
	});
	const { client, account } = practice();
	const user = { ...account.user, email };
	let decision: "pending" | "approved" | "revoked" = initial;
	let now = Date.now();
	let expires = 0;
	let offline = false;
	let held: Promise<void> | undefined;
	const names: string[] = [];
	let writing: Promise<void> | undefined;
	let accepted = false;
	let code = "";
	const access = () => (now < expires ? decision : "signed-out");
	await context.exposeFunction("requestCode", (address: string) => {
		expect(address).toBe(email);
		code = String(randomInt(1_000_000)).padStart(6, "0");
		return { status: "requested" };
	});
	await context.exposeFunction(
		"verifyCode",
		(address: string, digits: string) => {
			if (address !== email || !code || digits !== code)
				return { status: "invalid-code" };
			code = "";
			expires = now + 60 * 60 * 1000;
			return { status: "verified" };
		},
	);
	await context.exposeFunction("restart", () => {
		expires = 0;
	});
	for (const method of [
		"list",
		"create",
		"updateProfile",
		"account",
		"current",
	] as const) {
		await context.exposeFunction(method, async (...args: unknown[]) => {
			expect(access()).toBe("approved");
			if (method === "updateProfile") {
				names.push((args[1] as { name: string }).name);
				await writing;
			}
			return Reflect.apply(client[method], client, args);
		});
	}

	// Send the bundle once per tab instead of on every navigation.
	await context.addInitScript({
		content: `window.mountAdmission = () => {\n${assets.js}\n};`,
	});
	await context.route("**/*", async (route) => {
		const request = route.request();
		const url = new URL(request.url());
		if (url.origin !== origin) return route.abort();
		const path = url.pathname;
		if (path === "/app.css")
			return route.fulfill({
				contentType: "text/css; charset=utf-8",
				body: assets.css,
			});
		if (request.isNavigationRequest()) {
			const state = access();
			if (path === "/today" && state !== "approved")
				return route.fulfill({
					contentType: "text/html",
					body: '<script>location.replace("/sign-in?next=%2Ftoday")</script>',
				});
			return route.fulfill({
				contentType: "text/html; charset=utf-8",
				body: `<!doctype html><html lang="en">
        <link rel="stylesheet" href="/app.css"><body data-access="${state}">
        <script>window.process={env:{NEXT_PUBLIC_INSFORGE_URL:location.origin,NEXT_PUBLIC_INSFORGE_ANON_KEY:"fixture"}}</script>
        <script>window.mountAdmission()</script></body></html>`,
			});
		}
		if (request.method() !== "POST") return route.abort();
		if (path === "/api/auth/insforge/refresh") await held;
		if (path === "/api/auth/insforge/refresh" && offline) return route.abort();
		if (path === "/api/auth/insforge/refresh")
			return access() === "approved"
				? route.fulfill({ json: { user } })
				: route.fulfill({ status: 401, json: { user: null } });
		if (path === betaSignOutPath) {
			expires = 0;
			return route.fulfill({ status: 204 });
		}
		const { op, owner, version, timeZone } = request.postDataJSON();
		if (path === "/api/flow/access" && op === "me")
			return route.fulfill({
				json: { state: access() === "approved" ? "in" : "waiting" },
			});
		if (
			path === "/api/flow/coach" &&
			["first_words", "accept_first_words"].includes(op)
		) {
			if (op === "accept_first_words") accepted = true;
			return route.fulfill({ json: { owner, version, allowed: accepted } });
		}
		if (op === "needs_you") return route.fulfill({ json: { items: [] } });
		if (op === "seen")
			return route.fulfill({ json: { seenTimeZone: timeZone } });
		if (op === "gone_ticket") return route.fulfill({ json: {} });
		return route.fulfill({ status: 404 });
	});

	return {
		async enter(page: Page, signup = false) {
			await screen(
				page,
				signup ? "Create your account" : "Sign in",
				signup
					? "We’ll email you a six-digit code. Someone reviews each new account before it opens."
					: "We’ll email you a six-digit code. No password needed.",
			);
			await submit(page, "Email", email, "Request sign-in code");
			await screen(
				page,
				"Enter your sign-in code",
				"Check your email. Type or paste the six-digit code here.",
			);
			expect(code).toHaveLength(6);
			await submit(page, "Sign-in code", code, "Verify code");
		},
		decide(status: "approved" | "revoked") {
			decision = status;
		},
		offline(on: boolean) {
			offline = on;
		},
		/** Nobody hears who is signed in until the returned function is called. */
		hold() {
			let answer = () => {};
			held = new Promise((done) => {
				answer = done;
			});
			return answer;
		},
		names,
		/** A change of the name reaches the server and is not answered until the returned function is called. */
		slowName() {
			let answer = () => {};
			writing = new Promise((done) => {
				answer = done;
			});
			return answer;
		},
		async sleepPastExpiry(page: Page) {
			now += 2 * 60 * 60 * 1000;
			await page.clock.setFixedTime(new Date(now));
		},
	};
}

const button = (page: Page, name: string) =>
	page.getByRole("button", { name, exact: true });
const goal = (page: Page) =>
	page.getByRole("textbox", { name: "Goal", exact: true });

async function submit(
	page: Page,
	label: string,
	value: string,
	action: string,
) {
	const field = page.getByRole("textbox", { name: label, exact: true });
	await expect(field).toBeEditable();
	await field.focus();
	await page.keyboard.type(value);
	await page.keyboard.press("Tab");
	await expect(button(page, action)).toBeFocused();
	await page.keyboard.press("Enter");
}

async function screen(page: Page, heading: string, guidance: string) {
	await expect(
		page.getByRole("heading", { level: 1, name: heading, exact: true }),
	).toBeVisible();
	await expect(page.getByText(guidance, { exact: true })).toBeVisible();
	expect(await page.locator("body").ariaSnapshot()).toContain(guidance);
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	).toBe(true);
}

async function waiting(page: Page) {
	await expect(page.getByTestId("approval-waiting")).toBeVisible();
	await screen(
		page,
		"Waiting for approval",
		"Your email is verified. You’re not on the list yet. Someone reviews each new account.",
	);
	await expect(
		page.getByRole("heading", { name: "What happens next" }),
	).toBeVisible();
	const next =
		"Keep this page open. Tempo opens automatically once you’re approved.";
	await expect(page.getByText(next, { exact: true })).toBeVisible();
	expect(await page.getByTestId("approval-waiting").ariaSnapshot()).toContain(
		next,
	);
	await expect(
		page.getByRole("link", { name: "Check approval" }),
	).toHaveAttribute("href", "/today");
	await expect(page.locator(".tf")).toHaveCount(0);
}

async function onboard(page: Page) {
	await expect(
		page.getByRole("heading", { name: "Before you use AI" }),
	).toBeVisible();
	await firstUse(page);
	await screen(
		page,
		"Make Tempo yours",
		"You’re in. Choose a first name or a nickname.",
	);
	await submit(page, "What should we call you?", "River", "Start my day");
	await today(page);
}

async function today(page: Page) {
	await expect(page).toHaveURL(`${origin}/today`);
	await expect(
		page.locator("[data-screen=today] .content > fieldset[aria-busy=false]"),
	).toBeVisible();
	await expect(
		page.getByRole("heading", { name: "Today", level: 1 }),
	).toBeVisible();
	await expect(page.getByTestId("approval-waiting")).toHaveCount(0);
}

async function closed(page: Page) {
	await expect(page.locator(".tf")).toHaveCount(0);
	await expect(goal(page)).toHaveCount(0);
	for (const words of [saved, draft]) {
		await expect(page.locator("body")).not.toContainText(words);
		expect(await page.locator("body").ariaSnapshot()).not.toContain(words);
	}
}

async function ended(page: Page) {
	await screen(
		page,
		"Sign in again",
		"Your session ended, so sign in with the same account to return to this page.",
	);
	await expect(page.getByRole("alert")).toContainText("Your session ended");
	await expect(button(page, "Check again")).toBeEnabled();
	await closed(page);
}

/** Both help sentences stand there, and both numbers can be tapped. */
async function phones(page: Page, path: (name: string) => string) {
	await expect(page.locator("body")).toContainText(
		"In Israel, call 101 for an emergency or 1201 for emotional support.",
	);
	await expect(page.locator("body")).toContainText(
		"If you are in danger or thinking of hurting yourself, contact your local emergency number now. Reach out to someone you trust.",
	);
	for (const colorScheme of ["light", "dark"] as const) {
		await page.emulateMedia({ colorScheme });
		for (const size of [100, 200]) {
			await page.evaluate((percent) => {
				document.documentElement.style.fontSize = `${percent}%`;
			}, size);
			for (const number of ["101", "1201"]) {
				const link = page.locator(`a[href="tel:${number}"]`);
				await expect(link).toBeVisible();
				await link.click({ trial: true });
				const box = await link.boundingBox();
				expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44);
			}
			expect(
				await page.evaluate(
					() => document.documentElement.scrollWidth <= innerWidth,
				),
			).toBe(true);
			await page.screenshot({ path: path(`${colorScheme}-${size}`), fullPage: true });
		}
	}
	await page.emulateMedia({ colorScheme: null });
	await page.evaluate(() => {
		document.documentElement.style.fontSize = "";
	});
}

const savedGoal = (page: Page) =>
	page.getByRole("button", { name: new RegExp(saved) });

async function startWithDraft(page: Page) {
	const account = await admission(page.context(), "approved");
	await page.goto(`${origin}/sign-in`);
	await account.enter(page);
	await onboard(page);
	await page.goto(`${origin}/goals`);
	await submit(page, "Goal", saved, "Add goal");
	await expect(savedGoal(page)).toBeVisible();
	await expect(goal(page)).toHaveValue("");
	await goal(page).focus();
	await page.keyboard.type(draft);
	await expect(goal(page)).toHaveValue(draft);
	return account;
}

for (const width of [390, 1280]) {
	test.describe(`admission at ${width}px`, () => {
		test.use({
			viewport: { width, height: 844 },
			contextOptions: { reducedMotion: "reduce", serviceWorkers: "block" },
		});

		test("a repeat signup waits until approval, then opens automatically", async ({
			page,
			context,
		}) => {
			const account = await admission(context, "pending");
			await page.goto(`${origin}/sign-up`);
			await account.enter(page, true);
			await waiting(page);
			await button(page, "Use a different email").press("Enter");
			await page.getByRole("link", { name: "Create one" }).press("Enter");
			await account.enter(page, true);
			await waiting(page);
			account.decide("approved");
			await page.evaluate(() =>
				document.dispatchEvent(new Event("visibilitychange")),
			);
			await onboard(page);
		});

		test("a declined request explains how to start again", async ({
			page,
			context,
		}) => {
			const account = await admission(context, "pending");
			await page.goto(`${origin}/sign-up`);
			await account.enter(page, true);
			await waiting(page);
			account.decide("revoked");
			await page.getByRole("link", { name: "Check approval" }).press("Enter");
			await screen(
				page,
				"Tempo isn’t open for this account",
				"Access is paused. You can sign in with another email.",
			);
			await expect(page.getByTestId("approval-waiting")).toHaveCount(0);
			await closed(page);
			await button(page, "Use a different email").press("Enter");
			await screen(
				page,
				"Sign in",
				"We’ll email you a six-digit code. No password needed.",
			);
		});

		test("wake after expiry and return to the same goal and draft", async ({
			page,
			context,
		}) => {
			const account = await startWithDraft(page);

			// pageshow stands in for a waking computer. The fixture decides when the session expires.
			await account.sleepPastExpiry(page);
			const refresh = page.waitForResponse("**/api/auth/insforge/refresh");
			await page.evaluate(() =>
				window.dispatchEvent(
					new PageTransitionEvent("pageshow", { persisted: true }),
				),
			);
			expect((await refresh).status()).toBe(401);
			await ended(page);
			const opened = context.waitForEvent("page");
			await page
				.getByRole("link", { name: "Sign in in a new tab" })
				.press("Enter");
			const other = await opened;
			await account.enter(other);
			await today(other);
			await button(page, "Check again").press("Enter");
			await expect(page).toHaveURL(`${origin}/goals`);
			await expect(
				page.getByRole("heading", { name: "Goals", level: 1 }),
			).toBeVisible();
			await expect(savedGoal(page)).toBeVisible();
			await expect(goal(page)).toHaveValue(draft);
			expect(await page.locator("body").ariaSnapshot()).toContain(draft);
		});

		test("a save that waits is sent only after the cover has gone", async ({ page, context }) => {
			const account = await admission(context, "approved");
			await page.goto(`${origin}/sign-in`);
			await account.enter(page);
			await onboard(page);
			await page.goto(`${origin}/settings/preferences`);
			const name = page.getByRole("textbox", { name: "Display name", exact: true });
			await expect(name).toHaveValue("River");
			const before = account.names.length;
			const saved = account.slowName();
			for (const next of ["Stone", "Brook"]) {
				await name.fill(next);
				await name.blur();
			}
			await expect.poll(() => account.names.slice(before)).toEqual(["Stone"]);
			const answer = account.hold();
			await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
			await expect(page.getByText("Checking your sign-in…", { exact: true })).toBeVisible();
			saved();
			// Long enough for the first save to end.
			await page.waitForTimeout(1000);
			expect(account.names.slice(before)).toEqual(["Stone"]);
			answer();
			await expect.poll(() => account.names.slice(before)).toEqual(["Stone", "Brook"]);
			await expect(name).toHaveValue("Brook");
		});

		test("an ended session closes every tab, with help in reach", async ({
			page,
			context,
		}, info) => {
			const account = await startWithDraft(page);
			const other = await context.newPage();
			await other.setViewportSize({ width, height: 508 });
			await other.goto(`${origin}/goals`);
			await expect(savedGoal(other)).toBeVisible();
			await account.sleepPastExpiry(page);
			await page.evaluate(() => window.dispatchEvent(new Event("focus")));
			await ended(page);
			// The other tab gets no event of its own.
			await ended(other);
			await phones(other, (name) => info.outputPath(`ended-${width}-${name}.png`));
		});

		test("a reload without a connection keeps help in reach and the draft", async ({
			page,
		}, info) => {
			const account = await startWithDraft(page);
			account.offline(true);
			await page.reload();
			await expect(page.getByText("Connecting again...", { exact: true })).toBeVisible();
			await closed(page);
			await page.setViewportSize({ width, height: 508 });
			await phones(page, (name) => info.outputPath(`offline-${width}-${name}.png`));
			account.offline(false);
			await expect(goal(page)).toHaveValue(draft, { timeout: 25000 });
		});

		test("sign-out clears the draft in the original tab and Back stays private", async ({
			page,
			context,
		}, info) => {
			const account = await startWithDraft(page);
			const other = await context.newPage();
			await other.goto(`${origin}/goals`);
			await expect(savedGoal(other)).toBeVisible();
			await other.goto(`${origin}/today`);
			await today(other);
			const signedOut = other.waitForResponse(
				(response) =>
					new URL(response.url()).pathname === betaSignOutPath &&
					response.request().method() === "POST",
			);
			await button(other, "Sign out").press("Enter");
			expect((await signedOut).status()).toBe(204);
			await expect(other).toHaveURL(`${origin}/sign-in`);
			await screen(
				other,
				"Sign in",
				"We’ll email you a six-digit code. No password needed.",
			);
			await closed(other);
			await screen(page, "Check your sign-in", "We couldn’t verify access.");
			await expect(page.getByRole("alert")).toHaveText(
				"We couldn’t verify access.",
			);
			await expect(
				page.getByRole("link", { name: "Sign in", exact: true }),
			).toHaveAttribute("href", "/sign-in");
			await closed(page);
			await phones(page, (name) => info.outputPath(`check-${width}-${name}.png`));

			// Re-open the previous document, with the session reader responsible for its contents.
			await other.addInitScript(() => {
				const observer = new MutationObserver(() => {
					if (document.querySelector(".tf[data-screen]"))
						document.documentElement.dataset.workspaceSeen = "yes";
				});
				observer.observe(document, { subtree: true, childList: true });
			});
			await other.goBack();
			await expect(other).toHaveURL(`${origin}/goals`);
			await ended(other);
			await expect(other.locator("html")).not.toHaveAttribute(
				"data-workspace-seen",
				"yes",
			);
			await page
				.getByRole("link", { name: "Sign in", exact: true })
				.press("Enter");
			await account.enter(page);
			await today(page);
			// Only the original tab held the unfinished goal.
			await page.goto(`${origin}/goals`);
			await expect(savedGoal(page)).toBeVisible();
			await expect(goal(page)).toHaveValue("");

			await button(other, "Check again").press("Enter");
			await expect(other).toHaveURL(`${origin}/goals`);
			await expect(savedGoal(other)).toBeVisible();
			await expect(goal(other)).toHaveValue("");
			await expect(other.locator("html")).toHaveAttribute(
				"data-workspace-seen",
				"yes",
			);
		});
	});
}

// Playwright keeps every tab of its own browsers visible. This one hides a tab like any other Chrome.
test("coming back to a hidden tab shows the cover, and then the page as it was", async ({}, info) => {
	test.setTimeout(90_000);
	const chrome = spawn(chromium.executablePath(), [
		"--headless=new",
		"--no-sandbox",
		"--remote-debugging-port=0",
		`--user-data-dir=${info.outputPath("profile")}`,
		"about:blank",
	]);
	try {
		const address = await new Promise<string>((found, lost) => {
			let text = "";
			chrome.once("exit", () => lost(Error(text)));
			chrome.stderr.on("data", (part) => {
				text += part;
				const match = /listening on (ws:\S+)/.exec(text);
				if (match?.[1]) found(match[1]);
			});
		});
		const browser = await chromium.connectOverCDP(address, { noDefaults: true });
		const context = browser.contexts()[0]!;
		const page = await context.newPage();
		await page.setViewportSize({ width: 390, height: 508 });
		await page.emulateMedia({ reducedMotion: "reduce" });
		const account = await startWithDraft(page);
		const other = await context.newPage();
		await page.bringToFront();
		const seen = () => page.evaluate(() => document.visibilityState);
		for (const [path, label] of [
			["/goals", "Goal"],
			["/brain-dump", "What’s on your mind?"],
			["/notes/new", "Title"],
		] as const) {
			await page.goto(origin + path);
			const field = page.getByRole("textbox", { name: label, exact: true }).first();
			await expect(field).toBeEditable();
			await field.fill(draft);
			await field.evaluate((node: HTMLInputElement) => {
				const space = document.createElement("div");
				space.style.height = "2000px";
				document.querySelector(".tf")?.append(space);
				window.scrollTo(0, 120);
				node.focus({ preventScroll: true });
				node.setSelectionRange(2, 6);
				// Runs after the app has heard it, in the same turn.
				document.addEventListener("visibilitychange", () => {
					document.documentElement.dataset.left = document.visibilityState === "visible"
						? String(document.querySelectorAll(".tf, input, textarea").length) : "";
				});
			});
			const place = () => field.evaluate((node: HTMLInputElement) => [
				node.value, node === document.activeElement, node.selectionStart, node.selectionEnd, Math.round(scrollY),
			]);
			await page.waitForTimeout(300);
			const before = await place();
			expect(before).toEqual([draft, true, 2, 6, 120]);

			await other.bringToFront();
			await expect.poll(seen).toBe("hidden");
			const answer = account.hold();
			await page.bringToFront();
			await expect.poll(seen).toBe("visible");
			await expect(page.locator("html")).toHaveAttribute("data-left", "0");
			await expect(page.getByText("Checking your sign-in…", { exact: true })).toBeVisible();
			await closed(page);
			// Closing the tab would lose the words, so it still asks.
			expect(await page.evaluate(() => window.dispatchEvent(new Event("beforeunload", { cancelable: true })))).toBe(false);
			await expect(button(page, "Retry")).toBeVisible();
			const stops = new Set<string>();
			for (let n = 0; n < 8; n++) {
				await page.keyboard.press("Tab");
				stops.add(await page.evaluate(() => document.activeElement?.textContent ?? ""));
			}
			for (const stop of stops) expect(["Tempo Flow", "101", "1201", "Retry", await page.locator("body").textContent()]).toContain(stop);
			// The cover is the same one over every page.
			for (const width of path === "/goals" ? [320, 390] : []) {
				await page.setViewportSize({ width, height: 508 });
				await phones(page, (name) => info.outputPath(`cover-${width}-${name}.png`));
			}
			answer();
			await expect(field).toBeVisible();
			await expect.poll(place).toEqual(before);
		}
		await browser.close();
	} finally {
		chrome.kill();
	}
});
