import { afterAll, beforeAll, describe, test } from "bun:test";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import type { Locator, Page } from "@playwright/test";

const web = resolve(import.meta.dir, "../../apps/web");
const requireWeb = createRequire(join(web, "package.json"));
const component = join(web, "app/(tempo)/settings/family/page.tsx");
const globals = join(web, "app/globals.css");
const evidenceDir = process.env.TEMPO_FAMILY_EVIDENCE_DIR;

let fixture: ReturnType<typeof Bun.serve>;

function browserPath(path: string) {
	return JSON.stringify(path.replaceAll("\\", "/"));
}

beforeAll(async () => {
	const bundled = await Bun.build({
		entrypoints: [import.meta.path],
		target: "browser",
		plugins: [
			{
				name: "family-sample-entry",
				setup(builder) {
					builder.onLoad({ filter: /kb-family-sample\.test\.tsx$/ }, () => ({
						contents: [
							`import { createRoot } from ${browserPath(requireWeb.resolve("react-dom/client"))};`,
							`import Family from ${browserPath(component)};`,
							'import { LocaleProvider } from "@/components/providers/LocaleProvider";',
							'createRoot(document.getElementById("root")).render(<LocaleProvider><Family /></LocaleProvider>);',
						].join("\n"),
						loader: "tsx",
						resolveDir: web,
					}));
					builder.onResolve({ filter: /^@\// }, ({ path }) => ({
						path: requireWeb
							.resolve(resolve(web, path.slice(2)))
							.replaceAll("\\", "/"),
					}));
					builder.onResolve(
						{ filter: /^react(?:\/jsx-(?:dev-)?runtime)?$/ },
						({ path }) => ({
							path: requireWeb.resolve(path).replaceAll("\\", "/"),
						}),
					);
				},
			},
		],
	});
	if (!bundled.success) throw new Error(bundled.logs.map(String).join("\n"));
	const js = await bundled.outputs[0].text();
	const postcss = requireWeb("postcss");
	const tailwind = requireWeb("@tailwindcss/postcss");
	const { css } = await postcss([tailwind({ base: web })]).process(
		await Bun.file(globals).text(),
		{
			from: globals,
		},
	);

	fixture = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		fetch(request) {
			const { pathname } = new URL(request.url);
			if (pathname === "/app.js")
				return new Response(js, {
					headers: { "content-type": "text/javascript" },
				});
			if (pathname === "/globals.css")
				return new Response(css, {
					headers: { "content-type": "text/css" },
				});
			if (pathname !== "/") return new Response(null, { status: 404 });
			return new Response(
				'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/globals.css"></head><body><div id="root"></div><script type="module" src="/app.js"></script></body></html>',
				{ headers: { "content-type": "text/html" } },
			);
		},
	});
}, 60_000);

afterAll(() => fixture?.stop(true));

async function exercise(
	page: Page,
	assert: typeof import("node:assert/strict"),
	{
		origin,
		lang,
		width,
		evidenceDir,
	}: { origin: string; lang: "en" | "he"; width: number; evidenceDir?: string },
) {
	const en = {
		heading: "Family",
		email: "Invite by email",
		invite: "Invite",
		removeYoni: "Remove Yoni Ronen",
		remove: "Remove",
		leave: "Leave family",
		undo: "Undo",
		seats: (used: number) => `${used} of 6 seats used`,
	};
	const he = {
		heading: "משפחה",
		email: "הזמנה לפי אימייל",
		invite: "הזמנה",
		removeYoni: "הסרת יוני רונן",
		remove: "הסרה",
		leave: "עזיבת המשפחה",
		undo: "ביטול הפעולה",
		seats: (used: number) => `${used} מתוך 6 מקומות תפוסים`,
	};

	async function verifyFocus(locator: Locator) {
		assert.ok(
			await locator.evaluate((element) => {
				const style = getComputedStyle(element);
				return (
					document.activeElement === element &&
					element.matches(":focus-visible") &&
					style.outlineStyle !== "none" &&
					Number.parseFloat(style.outlineWidth) > 0
				);
			}),
		);
	}

	async function confirmAction(page: Page, dialog: Locator, confirm: Locator) {
		await dialog.waitFor();
		await page.keyboard.press("Tab");
		await verifyFocus(confirm);
		await page.keyboard.press("Enter");
		await dialog.waitFor({ state: "hidden" });
	}

	const copy = lang === "en" ? en : he;
	await page.route("**/*", (route) =>
		route.request().method() === "GET" &&
		new URL(route.request().url()).origin === origin
			? route.continue()
			: route.abort(),
	);
	await page.goto(`${origin}/?lang=${lang}`);
	const heading = page.getByRole("heading", { level: 1, name: copy.heading });
	await heading.waitFor();
	assert.equal(
		await page.locator("html").getAttribute("dir"),
		lang === "he" ? "rtl" : "ltr",
	);
	assert.equal(
		await page.evaluate(() => document.documentElement.scrollWidth),
		width,
	);
	const seats = (used: number) =>
		page.getByText(copy.seats(used), { exact: true });
	const email = page.getByRole("textbox", { name: copy.email, exact: true });
	const invite = page.getByRole("button", { name: copy.invite, exact: true });
	const removeYoni = page.getByRole("button", {
		name: copy.removeYoni,
		exact: true,
	});
	const leave = page.getByRole("button", { name: copy.leave, exact: true });
	const undo = page.getByRole("button", { name: copy.undo, exact: true });
	const dialog = page.getByRole("dialog");
	const alert = page.getByRole("alert");
	await seats(3).waitFor();
	assert.equal(await email.getAttribute("dir"), "ltr");
	for (const control of [email, invite, removeYoni, leave]) {
		const box = await control.boundingBox();
		assert.ok((box?.height ?? 0) >= 44);
		assert.ok((box?.width ?? 0) >= 44);
	}

	if (
		evidenceDir &&
		((lang === "en" && width === 1280) || (lang === "he" && width === 390))
	) {
		await page.screenshot({
			path: `${evidenceDir}/tempo-family-test-${lang}-${width}.png`,
			fullPage: true,
		});
	}

	await page.keyboard.press("Tab");
	await verifyFocus(removeYoni);
	await page.keyboard.press("Tab");
	await page.keyboard.press("Tab");
	await verifyFocus(email);
	await page.keyboard.press("Tab");
	await verifyFocus(invite);
	await email.fill("YONI@example.com");
	await email.press("Enter");
	await alert.waitFor();
	assert.equal(
		await email.getAttribute("aria-describedby"),
		await alert.getAttribute("id"),
	);
	assert.equal(await email.getAttribute("aria-invalid"), "true");

	await removeYoni.press("Enter");
	await dialog.waitFor();
	await page.keyboard.press("Escape");
	await dialog.waitFor({ state: "hidden" });
	await verifyFocus(removeYoni);
	assert.equal(await alert.isVisible(), true);
	assert.equal(await seats(3).isVisible(), true);

	await removeYoni.press("Enter");
	await confirmAction(
		page,
		dialog,
		dialog.getByRole("button", { name: copy.remove, exact: true }),
	);
	await seats(2).waitFor();
	assert.equal(await alert.count(), 0);
	await undo.press("Enter");
	await seats(3).waitFor();
	assert.equal(await removeYoni.isVisible(), true);
	await email.press("Enter");
	await alert.waitFor();

	await removeYoni.press("Enter");
	await confirmAction(
		page,
		dialog,
		dialog.getByRole("button", { name: copy.remove, exact: true }),
	);
	assert.equal(await email.inputValue(), "YONI@example.com");
	await email.press("Enter");
	const invitedYoni = page.getByText("yoni@example.com", { exact: true });
	await invitedYoni.waitFor();
	assert.equal(await alert.count(), 0);
	assert.equal(await email.getAttribute("aria-invalid"), null);
	await undo.press("Enter");
	await invitedYoni.waitFor({ state: "hidden" });
	await seats(2).waitFor();

	for (let count = 1; count <= 4; count++) {
		await email.fill(`${"a".repeat(55)}-${count}@example.com`);
		await email.press("Enter");
		await seats(2 + count).waitFor();
	}
	assert.equal(await email.isDisabled(), true);
	assert.equal(await invite.isDisabled(), true);
	assert.equal(
		await page.evaluate(() => document.documentElement.scrollWidth),
		width,
	);
	await undo.press("Enter");
	await seats(5).waitFor();
	assert.equal(await email.isEnabled(), true);

	await leave.press("Enter");
	await confirmAction(
		page,
		dialog,
		dialog.getByRole("button", { name: copy.leave, exact: true }),
	);
	await email.waitFor({ state: "hidden" });
	await undo.press("Enter");
	await seats(5).waitFor();
	assert.equal(await email.isVisible(), true);
}

describe.serial("Family sample using the mounted React page", () => {
	for (const lang of ["en", "he"] as const) {
		for (const width of [390, 1280]) {
			test(`${lang} at ${width}px supports keyboard, capacity and reversible actions`, async () => {
				const options = {
					origin: `http://127.0.0.1:${fixture.port}`,
					lang,
					width,
					evidenceDir,
				};
				const playwright = createRequire(import.meta.path).resolve(
					"@playwright/test",
				);
				const child = Bun.spawn(
					[
						"node",
						"-e",
						`
          const {chromium} = require(${JSON.stringify(playwright)});
          const assert = require("node:assert/strict");
          const {existsSync} = require("node:fs");
          (async () => {
            // The Ubuntu unit-test job uses runner-installed Chromium or Chrome.
            const executablePath = process.platform === "linux"
              ? [
                  chromium.executablePath(),
                  "/usr/bin/chromium",
                  "/usr/bin/chromium-browser",
                  "/usr/bin/google-chrome",
                  "/usr/bin/google-chrome-stable",
                ].find(existsSync)
              : undefined;
            const browser = await chromium.launch({executablePath, headless:true,args:["--no-sandbox"]});
            try {
              const page = await browser.newPage({viewport:{width:${width},height:900},reducedMotion:"reduce"});
              await (${exercise.toString()})(page, assert, ${JSON.stringify(options)});
            } finally { await browser.close(); }
          })().catch(error => { console.error(error); process.exitCode = 1; });
        `,
					],
					{
						stdout: "ignore",
						stderr: "pipe",
						signal: AbortSignal.timeout(30_000),
					},
				);
				const [exit, stderr] = await Promise.all([
					child.exited,
					new Response(child.stderr).text(),
				]);
				if (exit !== 0)
					throw new Error(`Family browser test exited ${exit}: ${stderr}`);
			}, 35_000);
		}
	}
});
