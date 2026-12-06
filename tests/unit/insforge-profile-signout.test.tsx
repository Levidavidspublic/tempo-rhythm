import { expect, test } from "bun:test";
import { finishProfileSignOut } from "../../apps/web/components/account/InsforgeProfileSignOut";

test("the InsForge profile route renders a normal sign-out button without a Convex provider", async () => {
  const child = Bun.spawn([process.execPath, "-e", `
    import { createElement } from "./apps/web/node_modules/react";
    import { renderToStaticMarkup } from "./apps/web/node_modules/react-dom/server";
    import { LocaleProvider } from "./apps/web/components/providers/LocaleProvider";
    import Page from "./apps/web/app/(tempo)/settings/profile/page";
    const html = renderToStaticMarkup(createElement(LocaleProvider, null, createElement(Page)));
    if (!/<button[^>]*>Sign out<\\/button>/.test(html)) process.exit(1);
  `], { env: { ...process.env, NEXT_PUBLIC_DATA_BACKEND: "insforge" }, stdout: "ignore", stderr: "pipe" });
  const stderr = await new Response(child.stderr).text();
  expect(await child.exited, stderr).toBe(0);
}, 30_000);

test("successful profile sign-out invalidates session state before leaving the document", async () => {
  const events: string[] = [];
  await finishProfileSignOut(
    async () => { events.push("server"); },
    () => events.push("invalidate"),
    (path) => events.push(path)
  );
  expect(events).toEqual(["server", "invalidate", "/sign-in"]);
});

test("a rejected server action leaves the profile available for retry", async () => {
  const events: string[] = [];
  await expect(finishProfileSignOut(
    async () => { throw new Error("offline"); },
    () => events.push("invalidate"),
    (path) => events.push(path)
  )).rejects.toThrow("offline");
  expect(events).toEqual([]);
});
