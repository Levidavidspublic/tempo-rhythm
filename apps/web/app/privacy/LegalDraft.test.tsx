import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { LocaleProvider } from "@/components/providers/LocaleProvider";
import Terms from "../terms/page";
import Privacy from "./page";

for (const { Page, other, ids } of [
  {
    Page: Privacy,
    other: "/terms",
    ids: "who stores never services approval control device children changes contact",
  },
  {
    Page: Terms,
    other: "/privacy",
    ids: "who beta coach care use content account price limits changes contact",
  },
]) {
  test(`${Page.name} keeps its draft notice, named sections and navigation`, () => {
    const html = renderToStaticMarkup(
      <LocaleProvider>
        <Page />
      </LocaleProvider>
    );
    expect(html).toContain('role="note"');
    expect(html).toContain("Draft — to be reviewed.");
    const targets = ids.split(" ").map((id) => `legal-${id}`);
    const labels = [...html.matchAll(/<section[^>]*aria-labelledby="([^"]+)"/g)];
    expect(labels.map((match) => match[1])).toEqual(targets);
    expect([...html.matchAll(/<h2[^>]*id="([^"]+)"/g)].map((m) => m[1])).toEqual(targets);
    const links = [...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1]);
    expect(links.filter((href) => href.startsWith("/"))).toEqual(["/", other, "/"]);
    expect(html).toMatch(/<a href="mailto:[^"]+" dir="ltr"/);
  });
}
