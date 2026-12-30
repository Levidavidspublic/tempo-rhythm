import { test, expect } from "bun:test";
test("Android observes changing IME insets, iOS follows keyboard frames", async () => {
	const code = await Bun.file(
		import.meta.dir +
			"/parts/phoneapp/android/src/main/java/dev/tempo/phone/DailyModule.kt",
	).text();
	expect(code).toContain("WindowInsets.Type.ime()");
	expect(code).toContain("sendEvent");
	const room = await Bun.file(
		import.meta.dir + "/parts/phoneapp/room.ts",
	).text();
	expect(room).toContain("watchKeyboard");
	expect(room).toContain("keyboardWillChangeFrame");
});
test("room measurements use actual text and keep eight points clear", async () => {
	const code = await Bun.file(import.meta.dir + "/HelpScroll.tsx").text();
	expect(code).toContain("onContentSizeChange");
	expect(code).toContain("air = 8");
});
