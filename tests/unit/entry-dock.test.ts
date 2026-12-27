import { expect, test } from "bun:test";
import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { EntryFrame } from "../../apps/web/components/auth/EntryFrame";
import { Dock } from "../../apps/web/components/flow/Zen";
import { routes, screens } from "../../apps/web/components/flow/routes";

function places(markup: string) {
  const menu = markup.match(/<nav\b[^>]*>(.*?)<\/nav>/s)?.[1] ?? "";
  return Array.from(menu.matchAll(/<(?:button|span)\b([^>]*)>(.*?)<\/(?:button|span)>/gs),
    ([, attrs, body]) => ({
      label: body.replace(/<[^>]+>/g, ""),
      icon: body.match(/lucide-[\w-]+/)?.[0],
      current: attrs.includes('aria-current="page"'),
      selected: attrs.includes('data-selected="true"'),
    }));
}

test("the opening frame follows the main dock without offering controls", () => {
  for (const screen of screens) {
    const path = routes[screen].path.replace(":id",
      screen === "weekly" ? "2026-12-28" : "00000000-0000-4000-8000-000000000001");
    const dock = renderToStaticMarkup(createElement(Dock, { screen, go: () => {} }));
    const frame = renderToStaticMarkup(createElement(EntryFrame, { path }));
    expect(frame).not.toMatch(/<(button|a |input)|tabindex/i);
    const expected = places(dock);
    expect(expected).toHaveLength(5);
    expect(places(frame)).toEqual(expected);
  }
});
