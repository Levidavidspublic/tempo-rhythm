import { test, expect } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Listen } from "./Listen";

test("Listen is a named button, text-only has no playback action", () => {
  const props = {
    sentences: ["One step."],
    request: async () => new Response(null, { status: 403 }),
  };
  const html = renderToStaticMarkup(<Listen {...props} />);
  expect(html).toContain('type="button"');
  expect(html).toContain("Listen");
  expect(renderToStaticMarkup(<Listen {...props} textOnly />)).toBe("");
  expect(renderToStaticMarkup(<Listen {...props} sentences={[]} />)).toBe("");
});
