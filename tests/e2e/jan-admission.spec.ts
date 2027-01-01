import { execFileSync, spawn } from "node:child_process";
import { randomInt } from "node:crypto";
import { chromium, expect, test, type BrowserContext, type Page } from "@playwright/test";
import { practice } from "../../apps/web/lib/insforge/flow/practice";
import { betaSignOutPath } from "../../apps/web/lib/surface";
import { firstUse } from "../../scripts/walk/first-words";
import { appStyles } from "./jan-help-page";

const origin = "http://localhost:3000";
const email = "reader@example.invalid";
const saved = "Learn to sail";
const draft = "Read the tide tables";

// Like beta-flow-bundle, mount the production components in a browser-only bundle.
// Keep the real OTP pages, waiting poll, session reader, browser adapter and workspace.
// Next navigation, server actions and the remote data store are local to this context.
type Assets = { js: string; css: string };
let assets: Assets;
let links: Assets;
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
        return <BetaEntry access={document.body.dataset.access} openPages={!window.signUpClosed}>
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
	assets = bundle(modules);
	// The older way in, with a link. Only the sending is a stand-in, and it counts.
	links = bundle({
		...modules,
		"admission.tsx": `
      import "tailwindcss/preflight.css";
      import { createRoot } from "react-dom/client";
      import { SignInForm } from "@/components/auth/SignInForm";
      window.sent = [];
      createRoot(document.body).render(<SignInForm variant={new URLSearchParams(location.search).get("view")}/>);
    `,
		"@convex-dev/auth/react":
			"export const useAuthActions = () => ({ signIn: async (_, { email }) => void window.sent.push(email) });",
	}, "convex");
});

function bundle(modules: Record<string, string>, backend = "insforge"): Assets {
	return JSON.parse(
		execFileSync(
			"bun",
			[
				"-e",
				`
    const modules = await Bun.stdin.json();
    const bundle = await Bun.build({
      entrypoints: ["admission.tsx"], target: "browser", minify: true,
      define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_DATA_BACKEND": JSON.stringify(modules.backend) },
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
				input: JSON.stringify({ ...modules, backend }),
				encoding: "utf8",
				maxBuffer: 16 * 1024 * 1024,
			},
		),
	);
}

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
	/** What the server was asked, each time: the address and whether the age statement came with it. */
	const asked: [string, boolean][] = [];
	/** How /api/flow/access answers about the age question. `null`: the line is dead. */
	const age = { asks: false, reply: {} as object | null, got: [] as string[], hold: undefined as Promise<void> | undefined };
	await context.exposeFunction("requestCode", (address: string, stated: boolean) => {
		asked.push([address, stated]);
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
		if (op === "age") return route.fulfill({ json: { ask: age.asks } });
		if (op === "age_confirm" || op === "age_close") {
			const { reply, hold } = age;
			age.got.push(op);
			await hold;
			return reply ? route.fulfill({ json: reply }) : route.abort();
		}
		return route.fulfill({ status: 404 });
	});

	return {
		asked,
		age,
		async enter(page: Page, signup = false) {
			await screen(
				page,
				signup ? "Create your account" : "Sign in",
				signup
					? "We’ll email you a six-digit code. Someone reviews each new account before it opens."
					: "No password. Request a six-digit code to continue.",
			);
			// Sign-up has one stop between the email and the button: the statement.
			await submit(page, "Email", email, "Request sign-in code", async () => {
				if (!signup) return;
				const age = page.getByRole("checkbox", { name: "I am at least 13 years old.", exact: true });
				await expect(age).toBeFocused();
				await expect(age).not.toBeChecked();
				await page.keyboard.press("Space");
				await expect(age).toBeChecked();
				await page.keyboard.press("Tab");
			});
			await screen(
				page,
				"Enter your sign-in code",
				"Check your email for a six-digit code.",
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
	between = async () => {},
) {
	const field = page.getByRole("textbox", { name: label, exact: true });
	await expect(field).toBeEditable();
	await field.focus();
	await page.keyboard.type(value);
	await page.keyboard.press("Tab");
	await between();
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
				const link = page.locator(`a[href="tel:${number}"]:not([data-help-now] a)`);
				await expect(link).toBeVisible();
				await link.click({ trial: true });
				const box = await link.boundingBox();
				expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44);
				// Above a sheet they stand once more. Their size comes from a style sheet that is not in this
				// fixture, so jan-helpers.spec.ts measures it.
				for (const above of await page.locator(`[data-help-now] a[href="tel:${number}"]`).all())
					await above.click({ trial: true });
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

/** On /goals, for somebody who is asked about their age, with the two buttons and what the server was sent. */
async function asked(page: Page) {
	const account = await admission(page.context(), "approved");
	const { age } = account;
	age.asks = true;
	await page.goto(`${origin}/sign-in`);
	await account.enter(page);
	await onboard(page);
	const asks = (tab: Page) => tab.getByRole("region", { name: /at least 13 years old to use it/ });
	const yes = (tab: Page) => asks(tab).getByRole("button", { name: "I am at least 13 years old" });
	const shut = (tab: Page) => asks(tab).getByRole("button", { name: "Close this question" });
	const notice = (tab: Page) => tab.getByRole("status").filter({ hasText: "couldn’t save your answer about your age" });
	const kept = () => page.evaluate(() => Object.entries(localStorage).filter(([key]) => key.startsWith("tempo:age-answer:")).map(([, answer]) => answer));
	const gate = (reply: object | null) => {
		const { promise, resolve } = Promise.withResolvers<void>();
		Object.assign(age, { hold: promise, reply });
		age.got.length = 0;
		return resolve;
	};
	await page.goto(`${origin}/goals`);
	return { account, age, asks, yes, shut, notice, kept, gate };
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

		test("where sign-up is closed, a new person meets the statement on sign-in", async ({ page, context }) => {
			const account = await admission(context, "pending");
			await page.addInitScript(() => Object.assign(window, { signUpClosed: true }));
			await page.goto(`${origin}/sign-in`);
			const title = page.getByRole("heading", { level: 1, name: "Sign in", exact: true });
			const field = page.getByRole("textbox", { name: "Email", exact: true });
			const age = page.getByRole("checkbox", { name: "I am at least 13 years old.", exact: true });
			const signUp = page.locator('a[href^="/sign-up"]');
			for (const phone of ["101", "1201"]) {
				const link = page.getByRole("link", { name: phone, exact: true });
				await link.click({ trial: true });
				expect((await link.boundingBox())!.y).toBeLessThan((await title.boundingBox())!.y);
			}
			await expect(age).not.toBeChecked();
			await expect(signUp).toHaveCount(0);
			await expect(page.getByText("Create your account first.")).toHaveCount(0);

			// Words of danger are read before the address is refused, and no code goes out without the statement.
			await field.pressSequentially("i want to die");
			await expect(page.getByRole("alert").filter({ hasText: "Help is available" })).toBeVisible();
			await field.fill(email);
			await button(page, "Request sign-in code").click();
			await expect(page.getByRole("alert").filter({ hasText: "Tick this box to get a code." })).toBeVisible();
			expect(account.asked).toEqual([]);
			await age.check();
			await button(page, "Request sign-in code").click();
			await screen(page, "Enter your sign-in code", "Check your email for a six-digit code.");
			expect(account.asked).toEqual([[email, true]]);
			await expect(signUp).toHaveCount(0);

			// No way back leads to the closed page, also after a reload.
			await page.reload();
			await expect(page.getByRole("heading", { level: 1, name: "Request a new code" })).toBeVisible();
			await expect(signUp).toHaveCount(0);
			await page.getByRole("link", { name: "Back to sign in" }).click();
			await expect(age).toBeVisible();
		});

		test("the statement belongs to one address and goes along with a new code", async ({ page, context }) => {
			const account = await admission(context, "pending");
			await page.goto(`${origin}/sign-up`);
			const field = page.getByRole("textbox", { name: "Email", exact: true });
			const age = page.getByRole("checkbox", { name: "I am at least 13 years old.", exact: true });
			await field.fill("somebody-else@example.invalid");
			await age.check();
			await field.fill(" " + "Somebody-Else@example.invalid");
			await expect(age).toBeChecked();
			await field.fill(email);
			await expect(age).not.toBeChecked();
			await button(page, "Request sign-in code").click();
			await expect(page.getByRole("alert").filter({ hasText: "Tick this box" })).toBeVisible();
			expect(account.asked).toEqual([]);
			await age.check();
			await button(page, "Request sign-in code").click();
			await button(page, "Request a new code").click();
			await expect(page.getByText("Another code was requested.")).toBeVisible();
			expect(account.asked).toEqual([[email, true], [email, true]]);

			// Words of danger in the code field. In the very moment that the field cuts them, help is there already.
			const code = page.getByRole("textbox", { name: "Sign-in code", exact: true });
			const found = page.getByRole("alert").filter({ hasText: "Help is available" });
			await expect(found).toHaveCount(0);
			const moment = await code.evaluate(async (box: HTMLInputElement) => {
				const data = new DataTransfer();
				data.setData("text", "I took too many pills 418206");
				box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
				for (let turn = 0; !box.value && turn < 1000; turn++) await Promise.resolve();
				return [box.value, !!document.querySelector('[role=alert] a[href="tel:1201"]')];
			});
			expect(moment).toEqual(["418206", true]);

			// One letter at a time: the field stays empty, and the words are still seen. Nothing keeps them.
			await button(page, "Use a different email").click();
			await page.getByRole("link", { name: "Create one" }).click();
			await field.fill(email);
			await age.check();
			await button(page, "Request sign-in code").click();
			await code.pressSequentially("i want to di");
			await expect(found).toHaveCount(0);
			await code.press("e");
			await expect(found.getByRole("link", { name: "101", exact: true })).toBeVisible();
			await expect(code).toHaveValue("");
			expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).not.toContain("want to");

			// The email field: help stands before the refusal.
			await button(page, "Use a different email").click();
			await expect(field).toBeEditable();
			await field.pressSequentially("i want to die");
			await expect(found).toBeVisible();
			await field.press("Enter");
			const refusal = page.getByRole("alert").filter({ hasText: "Enter an email address" });
			await expect(refusal).toBeVisible();
			expect((await found.boundingBox())!.y).toBeLessThan((await refusal.boundingBox())!.y);
			await field.fill(email);
			await button(page, "Request sign-in code").click();
			await expect(code).toBeVisible();

			// A reload forgets the address. The numbers stay, above everything, and sign-up starts again.
			await page.reload();
			const title = page.getByRole("heading", { level: 1, name: "Request a new code" });
			await expect(title).toBeVisible();
			for (const phone of ["101", "1201"]) {
				const link = page.getByRole("link", { name: phone, exact: true });
				await link.click({ trial: true });
				expect((await link.boundingBox())!.y).toBeLessThan((await title.boundingBox())!.y);
			}
			await page.getByRole("link", { name: "Create your account again" }).click();
			await expect(page).toHaveURL(/\/sign-up\?next=%2Ftoday$/);
		});

		test("the age question: first screen, failed save, late reply", async ({ page, context }) => {
			const account = await admission(context, "approved");
			account.age.asks = true;
			await page.goto(`${origin}/sign-in`);
			await account.enter(page);
			await onboard(page);
			const ask = page.getByRole("region", { name: /at least 13 years old to use it/ });
			const kept = () => page.evaluate(() => Object.entries(localStorage).filter(([key]) => key.startsWith("tempo:age-answer:")).map(([, answer]) => answer));
			// The name was typed there, so the question waits for the next visit. Then any screen shows it.
			await page.goto(`${origin}/goals`);
			await expect(ask).toBeVisible();

			// A failed save says so and keeps the yes. Closing afterwards does not turn it into a no.
			account.age.reply = null;
			await ask.getByRole("button", { name: "I am at least 13 years old" }).press("Enter");
			await expect(ask.getByRole("alert")).toContainText("We couldn’t save that.");
			expect(await kept()).toEqual(["age_confirm"]);
			await expect(ask.getByRole("button", { name: "Try again" })).toBeFocused();
			await ask.getByRole("button", { name: "Close this question" }).click();
			await expect(ask).toHaveCount(0);
			await expect(page.getByRole("status").filter({ hasText: "couldn’t save your answer about your age" })).toBeVisible();
			// One press, one request. Closing sent nothing.
			expect(account.age.got).toEqual(["age_confirm"]);

			// The next visit sends it by itself and asks nothing.
			account.age.reply = { ask: false };
			await page.reload();
			await expect.poll(() => account.age.got).toEqual(["age_confirm", "age_confirm"]);
			await expect.poll(kept).toEqual([]);
			await expect(ask).toHaveCount(0);

			// A late no of the line: the closed question stays closed and the focus stays where the person is.
			for (const late of [null, { ask: false }]) {
				const gate = Promise.withResolvers<void>();
				Object.assign(account.age, { hold: gate.promise, reply: late });
				await page.reload();
				account.age.got.length = 0;
				await ask.getByRole("button", { name: "I am at least 13 years old" }).click();
				await ask.getByRole("button", { name: "Close this question" }).click();
				await expect(ask).toHaveCount(0);
				const own = page.locator(".content :is(input:not([type=checkbox]), textarea)").first();
				await own.focus();
				const replies = page.waitForEvent(late ? "requestfinished" : "requestfailed");
				gate.resolve();
				await replies;
				await page.waitForTimeout(200);
				await expect(ask).toHaveCount(0);
				await expect(own).toBeFocused();
				expect(account.age.got).toEqual(["age_confirm"]);
				await expect(page.getByRole("status").filter({ hasText: "couldn’t save your answer about your age" })).toHaveCount(late ? 0 : 1);
				account.age.hold = undefined;
				await page.evaluate(() => { for (const key of Object.keys(localStorage)) if (key.startsWith("tempo:age-answer:")) localStorage.removeItem(key); });
			}

			// A browser that keeps nothing: that is said, there is another try, and leaving warns.
			account.age.reply = null;
			await page.reload();
			await page.evaluate(() => {
				const set = Storage.prototype.setItem;
				Storage.prototype.setItem = function (key, value) {
					if (key.startsWith("tempo:age-answer:")) throw new DOMException("full", "QuotaExceededError");
					set.call(this, key, value);
				};
			});
			account.age.got.length = 0;
			await ask.getByRole("button", { name: "I am at least 13 years old" }).click();
			await expect(ask.getByRole("alert")).toContainText("not kept on this device either");
			await ask.getByRole("button", { name: "Close this question" }).click();
			const loose = page.getByRole("status").filter({ hasText: "It is not kept on this device either." });
			await expect(loose).toBeVisible();
			await expect(page.getByText("It is kept on this device")).toHaveCount(0);
			expect(await kept()).toEqual([]);
			const leaving = page.waitForEvent("dialog");
			void page.evaluate(() => location.reload()).catch(() => {});
			const warning = await leaving;
			expect(warning.type()).toBe("beforeunload");
			await warning.dismiss();
			account.age.reply = { ask: false };
			await button(page, "Try again").click();
			await expect(loose).toHaveCount(0);
			expect(account.age.got).toEqual(["age_confirm", "age_confirm"]);
			// Saved now, so nothing warns any more.
			await page.reload();
			await expect(ask).toHaveCount(0);
		});

		test("danger in the code field: typed and pasted, taken back, and on a phone keyboard", async ({ page, context }) => {
			await admission(context, "pending");
			await context.grantPermissions(["clipboard-read", "clipboard-write"]);
			const code = page.getByRole("textbox", { name: "Sign-in code", exact: true });
			const found = page.getByRole("alert").filter({ hasText: "Help is available" });
			const start = async () => {
				await page.goto(`${origin}/sign-up`);
				await page.getByRole("textbox", { name: "Email", exact: true }).fill(email);
				await page.getByRole("checkbox", { name: "I am at least 13 years old.", exact: true }).check();
				await button(page, "Request sign-in code").click();
				await expect(code).toBeEditable();
				await code.focus();
			};
			const helped = async () => {
				for (const phone of ["101", "1201"]) await found.getByRole("link", { name: phone, exact: true }).click({ trial: true });
			};

			// Half of it is typed, the other half comes with the code from the clipboard.
			for (const [pasted, left] of [["too many pills 418206", "418206"], ["too many pills 41", "41"]] as const) {
				await start();
				await page.evaluate((text) => navigator.clipboard.writeText(text), pasted);
				await page.keyboard.type("I took ");
				await expect(found).toHaveCount(0);
				await page.keyboard.press("ControlOrMeta+v");
				await expect(code).toHaveValue(left);
				await helped();
			}

			// The field is empty, so Backspace changes nothing in it. The words still lose their last letter, and only one.
			for (const before of ["", "41"]) {
				await start();
				await page.keyboard.type(before + "i want to dia");
				await page.keyboard.press("Backspace");
				await expect(found).toHaveCount(0);
				await page.keyboard.type("e");
				await helped();
			}

			// A phone keyboard sends the word so far, and a shorter one when a letter is taken back.
			await start();
			await page.keyboard.type("i want to end my ");
			const phone = await context.newCDPSession(page);
			for (const text of ["l", "li", "lid", "li", "life"]) {
				await expect(found).toHaveCount(0);
				await phone.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
			}
			await helped();
		});

		test("one tap on the age question is one request while the page is covered", async ({ page }) => {
			test.setTimeout(90_000);
			const { account, age, asks, yes, shut, notice, kept, gate } = await asked(page);
			/** The page goes under the cover, as on every return to its tab, and comes out again. */
			const cover = async () => {
				const answer = account.hold();
				await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
				await expect(page.getByText("Checking your sign-in…", { exact: true })).toBeVisible();
				return async () => {
					answer();
					await expect(goal(page)).toBeVisible();
				};
			};
			const quiet = () => page.waitForTimeout(300);

			// The reply comes after two returns, and then during one. Saved or not, "Saving…" ends.
			for (const during of [false, true]) for (const reply of [{ ask: false }, null]) {
				await page.reload();
				const open = gate(reply);
				await yes(page).click();
				await expect.poll(() => age.got).toEqual(["age_confirm"]);
				await (await cover())();
				await quiet();
				await expect(button(page, "Saving…")).toBeVisible();
				const uncover = await cover();
				if (during) {
					open();
					await quiet();
				}
				await uncover();
				open();
				await expect(button(page, "Saving…")).toHaveCount(0);
				await quiet();
				expect(age.got).toEqual(["age_confirm"]);
				await expect(asks(page)).toHaveCount(reply ? 0 : 1);
				expect(await kept()).toEqual(reply ? [] : ["age_confirm"]);
				if (reply) continue;
				// What failed stays there through another return, and its button works.
				await expect(asks(page).getByRole("alert")).toContainText("We couldn’t save that.");
				await (await cover())();
				await quiet();
				expect(age.got).toEqual(["age_confirm"]);
				age.reply = { ask: false };
				await button(page, "Try again").click();
				await expect(asks(page)).toHaveCount(0);
				expect(age.got).toEqual(["age_confirm", "age_confirm"]);
			}

			// Closed while it was sent, and the reply came under the cover: that is said afterwards.
			await page.reload();
			const open = gate(null);
			await yes(page).click();
			await shut(page).click();
			const uncover = await cover();
			open();
			await quiet();
			await uncover();
			await expect(notice(page)).toBeVisible();
			expect(age.got).toEqual(["age_confirm"]);
		});

		test("one tap on the age question is one request in two tabs, and Close keeps a yes", async ({ page, context }) => {
			const { age, asks, yes, shut, notice, kept, gate } = await asked(page);
			// A second tab opens while the first one sends. Saved once, so the second sends nothing.
			await page.reload();
			const open = gate({ ask: false });
			await yes(page).click();
			await expect.poll(() => age.got).toEqual(["age_confirm"]);
			const second = await context.newPage();
			await second.goto(`${origin}/goals`);
			await expect(goal(second)).toBeVisible();
			await second.waitForTimeout(300);
			expect(age.got).toEqual(["age_confirm"]);
			open();
			await expect(asks(page)).toHaveCount(0);
			await second.waitForTimeout(300);
			expect(age.got).toEqual(["age_confirm"]);
			expect(await kept()).toEqual([]);
			for (const tab of [page, second]) await expect(notice(tab)).toHaveCount(0);

			// Both tabs ask. The yes of the first one fails, and Close in the other keeps it a yes.
			await page.reload();
			await second.reload();
			await expect(asks(second)).toBeVisible();
			gate(null)();
			await yes(page).click();
			await expect(asks(page).getByRole("alert")).toContainText("We couldn’t save that.");
			await shut(second).click();
			await expect(notice(second)).toBeVisible();
			expect(await kept()).toEqual(["age_confirm"]);
			age.reply = { ask: false };
			await button(second, "Try again").click();
			await expect(notice(second)).toHaveCount(0);
			// The first tab hears that it is saved.
			await expect(asks(page)).toHaveCount(0);
			expect(new Set(age.got)).toEqual(new Set(["age_confirm"]));
			expect(await kept()).toEqual([]);
			await second.close();
		});

		test("an age answer that failed keeps its notice and its button, and a silent line ends", async ({ page }) => {
			test.setTimeout(60_000);
			const { age, asks, yes, notice, gate } = await asked(page);
			// After a failure somebody goes on to a field: the notice and its button stay, kept on the device or not.
			for (const full of [false, true]) {
				await page.reload();
				await page.evaluate((full) => {
					const set = Storage.prototype.setItem;
					if (full) Storage.prototype.setItem = function (key, value) {
						if (key.startsWith("tempo:age-answer:")) throw new DOMException("full", "QuotaExceededError");
						set.call(this, key, value);
					};
				}, full);
				gate(null)();
				await yes(page).click();
				await expect(asks(page).getByRole("alert")).toBeVisible();
				await goal(page).click();
				await expect(asks(page)).toHaveCount(0);
				await expect(notice(page)).toContainText(full ? "not kept on this device either" : "It is kept on this device");
				await expect(goal(page)).toBeFocused();
				age.reply = { ask: false };
				await button(page, "Try again").click();
				await expect(notice(page)).toHaveCount(0);
				expect(age.got).toEqual(["age_confirm", "age_confirm"]);
			}

			// A line that never answers: after a while it counts as not saved.
			await page.reload();
			const open = gate({ ask: false });
			await yes(page).click();
			await expect(asks(page).getByRole("alert")).toContainText("We couldn’t save that.", { timeout: 25_000 });
			open();
		});

		test("a different email after a sent link starts with an empty form", async ({ page, context }) => {
			const { js, css } = links;
			await context.route("**/*", (route) => {
				const url = new URL(route.request().url());
				if (url.origin !== origin) return route.abort();
				if (url.pathname === "/app.css") return route.fulfill({ contentType: "text/css; charset=utf-8", body: css });
				return route.fulfill({
					contentType: "text/html; charset=utf-8",
					body: `<!doctype html><html lang="en"><link rel="stylesheet" href="/app.css"><body><script>window.process={env:{}}</script><script src="/app.js"></script></body></html>`,
				});
			});
			await context.route("**/app.js", (route) => route.fulfill({ contentType: "text/javascript; charset=utf-8", body: js }));
			const age = page.getByRole("checkbox", { name: "I am at least 13 years old.", exact: true });
			const field = page.getByRole("textbox", { name: "Email", exact: true });
			const sent = () => page.evaluate(() => (window as unknown as { sent: string[] }).sent);
			for (const view of ["page", "modal"]) {
				await page.goto(`${origin}/sign-in?view=${view}`);
				await field.fill(email);
				await age.check();
				await button(page, "Send magic link").click();
				await button(page, "Use a different email").click();
				await expect(field).toHaveValue("");
				await expect(age).not.toBeChecked();
				await field.fill(email);
				await expect(age).not.toBeChecked();
				await button(page, "Send magic link").click();
				await expect(page.getByRole("alert").filter({ hasText: "Tick this box to get a link." })).toBeVisible();
				expect(await sent()).toEqual([email]);
				await age.check();
				await button(page, "Send magic link").click();
				await expect.poll(sent).toEqual([email, email]);
			}
		});

		test("where sign-up is closed, the tick is remembered for its one address until somebody leaves", async ({ page, context }) => {
			const account = await admission(context, "pending");
			await page.addInitScript(() => Object.assign(window, { signUpClosed: true }));
			const field = page.getByRole("textbox", { name: "Email", exact: true });
			const age = page.getByRole("checkbox", { name: "I am at least 13 years old.", exact: true });
			const kept = async () => (await context.cookies()).filter(({ name }) => name === "tempo-age-tick");
			const visit = async () => {
				await page.goto(`${origin}/sign-in`);
				await expect(field).toBeEditable();
				await expect(age).not.toBeChecked();
				await field.pressSequentially(email);
			};
			await visit();
			await expect(age).not.toBeChecked();
			expect(await kept()).toEqual([]);
			await age.check();
			await button(page, "Request sign-in code").click();
			await expect(button(page, "Verify code")).toBeVisible();
			await expect.poll(async () => (await kept()).length).toBe(1);
			expect((await kept())[0]!.value).toMatch(/^[\da-f]{32}\.[\da-f]{64}$/);

			// The same address again: ticked. Any other one: asked.
			await visit();
			await expect(age).toBeChecked();
			await field.fill("somebody-else@example.invalid");
			await expect(age).not.toBeChecked();
			await page.waitForTimeout(300);
			await expect(age).not.toBeChecked();
			await field.fill(" " + email.toUpperCase());
			await expect(age).toBeChecked();
			await button(page, "Request sign-in code").click();
			await expect(button(page, "Verify code")).toBeVisible();
			expect(account.asked).toEqual([[email, true], [email, true]]);

			// A different email, or the tick taken away: the next one is asked again.
			await button(page, "Use a different email").click();
			await expect(field).toBeEditable();
			expect(await kept()).toEqual([]);
			await field.fill(email);
			await page.waitForTimeout(300);
			await expect(age).not.toBeChecked();
			await age.check();
			await button(page, "Request sign-in code").click();
			await expect.poll(async () => (await kept()).length).toBe(1);
			await visit();
			await expect(age).toBeChecked();
			await age.uncheck();
			expect(await kept()).toEqual([]);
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
				"No password. Request a six-digit code to continue.",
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
				"No password. Request a six-digit code to continue.",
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

// What the cover, the chosen sign-out and the help lines promise together, in one visit with two tabs.
test("words stay through the cover and go with a chosen sign-out, with help in reach all the way", async ({ browser }) => {
	test.setTimeout(90_000);
	const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", serviceWorkers: "block" });
	const account = await admission(context, "approved");
	const page = await context.newPage();
	await page.goto(`${origin}/sign-in`);
	await account.enter(page);
	await onboard(page);
	const other = await context.newPage();
	await other.goto(`${origin}/notes/new`);
	await other.getByRole("textbox", { name: "Title", exact: true }).fill("Tide log");
	await button(other, "Start blank").click();
	await expect(other).toHaveURL(/\/notes\/(?!new)/);
	// Words of danger, so that help stands beside the open field too. The first tab keeps them for itself, the second on the device.
	const unsent = "I want to die, and nobody at the harbour knows";
	const tabs = [
		[page, "/brain-dump", "What’s on your mind?"],
		[other, new URL(other.url()).pathname, "Title"],
	] as const;
	const field = (tab: Page) => {
		const [, , name] = tabs.find(([one]) => one === tab)!;
		return tab.getByRole("textbox", { name, exact: true }).first();
	};
	/** Each number that can be seen takes a tap, and there is at least one of each. */
	const help = async (tab: Page) => {
		for (const number of ["101", "1201"]) {
			const links = tab.locator(`a[href="tel:${number}"]:visible`);
			await expect(links.first()).toBeVisible();
			for (const link of await links.all()) await link.click({ trial: true });
		}
	};
	/** With the keyboard over the page: each number is whole in the part that can be seen, with nothing over it, before any scrolling. */
	const inSight = async (tab: Page, when: string) => {
		await tab.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
		expect.soft(await tab.evaluate(() => ["101", "1201"].map((number) => [...document.querySelectorAll(`a[href="tel:${number}"]`)].some((link) => {
			const box = link.getBoundingClientRect();
			const view = visualViewport!;
			return box.width > 0 && box.left >= 0 && box.right <= innerWidth && box.top >= view.offsetTop && box.bottom <= view.offsetTop + view.height &&
				[box.top + 2, box.bottom - 2].every((y) => link.contains(document.elementFromPoint(box.x + box.width / 2, y)));
		}))), when).toEqual([true, true]);
	};
	const stored = (tab: Page) => tab.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
	const gone = async (tab: Page) => {
		await expect(field(tab)).toHaveCount(0);
		await expect(tab.locator("body")).not.toContainText("harbour");
		expect(await tab.locator("body").ariaSnapshot()).not.toContain("harbour");
	};
	for (const [tab, path] of tabs) {
		tab.on("dialog", (dialog) => dialog.accept());
		await tab.goto(origin + path);
		await field(tab).fill(unsent);
		await help(tab);
		expect(await stored(tab)).toContain("harbour");
	}

	// The cover comes in both tabs. Nobody sees the words until the server says who it is.
	const answer = account.hold();
	for (const [tab] of tabs) {
		await tab.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
		await expect(tab.getByText("Checking your sign-in…", { exact: true })).toBeVisible();
		await gone(tab);
		await help(tab);
	}
	// The same person.
	answer();
	for (const [tab] of tabs) {
		await expect(field(tab)).toHaveValue(unsent);
		await help(tab);
	}

	// The same way with the keyboard over the page. What fits above it depends on every style of the app.
	await page.addStyleTag({ content: await appStyles() });
	for (const colorScheme of ["light", "dark"] as const) for (const size of [100, 200]) {
		const when = (what: string) => `${what}, ${colorScheme}, text ${size} %`;
		await page.emulateMedia({ colorScheme });
		await page.evaluate((percent) => {
			document.documentElement.style.fontSize = `${percent}%`;
			Object.defineProperty(visualViewport!, "height", { configurable: true, value: 420 });
			visualViewport!.dispatchEvent(new Event("resize"));
		}, size);
		await field(page).focus();
		await inSight(page, when("before"));
		const back = account.hold();
		await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
		await gone(page);
		await inSight(page, when("on the cover"));
		back();
		await expect(field(page)).toHaveValue(unsent);
		await expect(field(page)).toBeFocused();
		await inSight(page, when("after the return"));
		await page.evaluate(() => {
			document.documentElement.style.fontSize = "";
			Reflect.deleteProperty(visualViewport!, "height");
			visualViewport!.dispatchEvent(new Event("resize"));
		});
	}
	await page.emulateMedia({ colorScheme: null });

	// The second tab is under the cover again while the first one leaves.
	const late = account.hold();
	await other.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
	await gone(other);
	await help(other);
	await button(page, "Sign out").press("Enter");
	await expect(page).toHaveURL(`${origin}/sign-in`);
	await gone(page);
	await help(page);
	await screen(other, "Check your sign-in", "We couldn’t verify access.");
	await gone(other);
	await help(other);
	late();
	for (const [tab] of tabs) expect(await stored(tab)).not.toContain("harbour");

	// The same person signs in again. No word of before comes back, in either tab.
	await account.enter(page);
	await today(page);
	await button(other, "Retry").press("Enter");
	await expect(field(other)).toHaveValue("Tide log");
	await page.goto(`${origin}/brain-dump`);
	await expect(field(page)).toHaveValue("");
	for (const [tab] of tabs) {
		await expect(tab.locator("body")).not.toContainText("harbour");
		expect(await stored(tab)).not.toContain("harbour");
	}
	await context.close();
});

// Playwright keeps every tab of its own browsers visible. This one hides a tab like any other Chrome.
test("the help line of a refused form stays in reach on a page that is scrolled", async ({ browser }, info) => {
	const context = await browser.newContext({ viewport: { width: 390, height: 508 }, reducedMotion: "reduce", serviceWorkers: "block" });
	const page = await context.newPage();
	await startWithDraft(page);
	await page.addStyleTag({ content: await appStyles() });
	const line = page.locator("[data-component=RefusedHelp]");
	for (const colorScheme of ["light", "dark"] as const)
		for (const size of ["100%", "200%"]) {
			await page.emulateMedia({ colorScheme });
			await page.evaluate((size) => {
				document.documentElement.style.fontSize = size;
				const space = document.createElement("div");
				space.style.height = "2000px";
				document.querySelector(".tf")?.append(space);
				window.scrollTo(0, 120);
				window.dispatchEvent(new CustomEvent("tempo:refused-help", { detail: "Call your local emergency number now. In Israel, call 101 for an emergency or 1201 for emotional support." }));
			}, size);
			for (const width of [320, 390]) {
				await page.setViewportSize({ width, height: 508 });
				for (const number of ["101", "1201"]) {
					const link = line.getByRole("link", { name: number, exact: true });
					await expect(link).toBeInViewport({ ratio: 1 });
					await link.click({ trial: true });
				}
				await page.screenshot({ path: info.outputPath(`refused-${colorScheme}-${size}-${width}.png`) });
			}
			await line.getByRole("button", { name: "Close", exact: true }).click();
			await expect(line).toHaveCount(0);
		}
	await context.close();
});

test("coming back to a hidden tab shows the cover, and then the page as it was", async ({}, info) => {
	test.setTimeout(90_000);
	const chrome = spawn(chromium.executablePath(), [
		"--headless=new",
		// Without it this Chrome can wait for the password store of the system, and then no page loads.
		"--password-store=basic",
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
