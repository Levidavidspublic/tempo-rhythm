// Chromium has no RN fontScale. Capture the product's computed sizes before
// changing anything, including inherited sizes on nested links.
export function scaleText() {
	const root = document.querySelector<HTMLElement>("#root");
	if (!root) throw Error("missing phone");
	const saved = new WeakMap<HTMLElement, { size: number; line: number }>();
	Reflect.set(window, "scaleText", (scale: number) => {
		const elements = Array.from(
			root.querySelectorAll<HTMLElement>(
				"[data-testid=help-scroll] *,textarea,button,[role=button] *",
			),
		).filter(
			(n) =>
				n.querySelector(":scope > .fixed-answer") ||
				(n.tagName !== "STYLE" &&
					Array.from(n.childNodes).some(
						(t) => t.nodeType === 3 && t.textContent?.trim(),
					)),
		);
		for (const node of elements) {
			if (saved.has(node)) continue;
			const style = getComputedStyle(node);
			const size = parseFloat(style.fontSize),
				line = parseFloat(style.lineHeight);
			if (node.closest("[data-testid=help-scroll]")) {
				const min = node.closest("a,[role=link]")
					? 20
					: node.textContent === "Help is available"
						? 22
						: 19;
				if (
					size < min ||
					line < 22 ||
					parseFloat(style.letterSpacing) < 0 ||
					style.fontFamily.includes("Condensed")
				)
					throw Error(
						"help type " +
							size +
							" " +
							style.fontFamily +
							" " +
							node.textContent?.slice(0, 18),
					);
			}
			saved.set(node, { size, line });
		}
		for (const node of elements) {
			const metrics = saved.get(node);
			if (!metrics) continue;
			node.style.fontSize = metrics.size * scale + "px";
			if (metrics.line) node.style.lineHeight = metrics.line * scale + "px";
		}
	});
}
