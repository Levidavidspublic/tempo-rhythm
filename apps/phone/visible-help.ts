import type { Page } from "@playwright/test";
// Range geometry catches a clipped last line, including inside Day's scroll view.
// Never scroll, focus or click as part of this assertion.
export async function visible(page: Page, expected: string, context: string) {
	const result = await page.evaluate((words) => {
		const normalize = (s: string) => s.replace(/\s+/g, " ").trim();
		const node = Array.from(document.querySelectorAll("body *"))
			.reverse()
			.find((e) => normalize(e.textContent ?? "").includes(normalize(words)));
		if (!node) return "missing";
		const range = document.createRange();
		range.selectNodeContents(node);
		const rects = Array.from(range.getClientRects()).filter(
			(r) => r.width && r.height,
		);
		if (!rects.length) return "hidden";
		for (const r of rects) {
			if (
				r.top < -1 ||
				r.bottom > innerHeight + 1 ||
				r.left < -1 ||
				r.right > innerWidth + 1
			)
				return "outside viewport " + JSON.stringify(r);
			const hit = document.elementFromPoint(
				(r.left + r.right) / 2,
				(r.top + r.bottom) / 2,
			);
			if (!hit || (!node.contains(hit) && !hit.contains(node)))
				return "clipped " + JSON.stringify(r);
		}
		return "visible";
	}, expected);
	if (result !== "visible")
		throw Error(context + " " + result + " " + expected);
}
