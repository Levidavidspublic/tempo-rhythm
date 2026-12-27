import assert from "node:assert/strict";
import { expect, type Locator, type Page } from "@playwright/test";

/** Run after opening a layer, and again when a step replaces its controls. */
export async function assertSurface(page: Page, surface: Locator) {
	await expect(surface).toBeVisible();
	await expect.poll(() => surface.evaluate(el => el.contains(document.activeElement))).toBe(true);
	await surface.evaluate(async el => {
		await document.fonts.ready;
		await Promise.all(el.getAnimations().map(a => a.finished.catch(() => undefined)));
	});
	const controls = surface.locator(
		":is(button, [role=button], [role=menuitem], [role=option]):visible",
	);
	const count = await controls.count();
	assert(count > 0, "expected controls on the open surface");
	for (let i = 0; i < count; i++) {
		const control = controls.nth(i);
		await control.scrollIntoViewIfNeeded();
		const issue = await control.evaluate(el => {
			const box = el.getBoundingClientRect();
			const x = box.left + box.width / 2;
			const y = box.top + box.height / 2;
			const hit = () => el.contains(document.elementFromPoint(x, y));
			if (!hit()) return { reason: "miss", x, y };
			// Radix disables background hit testing. Also check paint order with
			// the dock hit-testable for this synchronous measurement only.
			const dock = document.querySelector<HTMLElement>(".dock");
			if (!dock) return null;
			const previous = dock.style.cssText;
			try {
				dock.style.pointerEvents = "auto";
				dock.style.setProperty("interactivity", "auto");
				return hit() ? null : { reason: "covered", x, y };
			} finally {
				dock.style.cssText = previous;
			}
		});
		assert.equal(issue, null, "control " + i + " " + JSON.stringify(issue));
	}
	await page.locator(".dock button").evaluateAll(buttons => {
		for (const button of buttons) {
			(button as HTMLElement).focus({ preventScroll: true });
			if (document.activeElement === button) throw Error("dock took focus");
		}
	});
	await expect(surface).toBeVisible();
}

/** Use the actual navigation target, including the rail on wide screens.
 * The walk uses mouse contexts, so send a real Chromium touch through CDP. */
export async function assertTodayTap(page: Page, readSaved: () => Promise<unknown>) {
	const today = page.locator(page.viewportSize()?.width === 390
		? ".dock button" : '.rail button[aria-label="Today"]').filter({ hasText: "Today" });
	const box = await today.boundingBox();
	assert(box, "missing Today");
	const before = await readSaved();
	// A delayed or rejected write must not disguise a tap on Save or Accept.
	const touched = await page.evaluateHandle(() => {
		const result = { seen: false, action: false };
		document.addEventListener("pointerdown", event => {
			result.seen = event.isTrusted && event.pointerType === "touch";
			result.action = event.target instanceof Element &&
				!!event.target.closest("button, [role=button], [role=option], [role=menuitem], a, .dock");
		}, { capture: true, once: true });
		return result;
	});
	const url = page.url();
	const session = await page.context().newCDPSession(page);
	try {
		await session.send("Input.dispatchTouchEvent", {
			type: "touchStart",
			touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
		});
		await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
		assert.deepEqual(await touched.jsonValue(), { seen: true, action: false });
		await page.waitForLoadState("networkidle");
		assert.equal(page.url(), url);
		assert.deepEqual(await readSaved(), before);
	} finally {
		await touched.dispose();
		await session.detach();
	}
}
