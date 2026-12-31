import { spawnSync } from "bun";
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
    for (const address of ["", "founder@example.invalid", "bad?bcc=other@example.invalid"]) {
      // Each subprocess loads the server copy and client renderer with the same build setting.
      const rendered = spawnSync([process.execPath, "-e", `
        import {createElement as h} from "react";
        import {renderToStaticMarkup} from "react-dom/server";
        import {LocaleProvider} from "./components/providers/LocaleProvider";
        import Page from "./app/${Page === Privacy ? "privacy" : "terms"}/page";
        process.stdout.write(renderToStaticMarkup(h(LocaleProvider, null, h(Page))));
      `], { cwd: `${import.meta.dir}/../..`, env: { ...process.env, NEXT_PUBLIC_CONTACT_EMAIL: address } });
      expect(rendered.exitCode).toBe(0);
      const content = rendered.stdout.toString();
      // The address is one constant now, so an old build setting can neither hide nor replace it.
      const mails = [...content.matchAll(/<a href="mailto:([^"]*)" dir="ltr"/g)].map((match) => match[1]);
      expect(mails.length).toBeGreaterThan(0);
      expect(new Set(mails)).toEqual(new Set(["amitlevin@amitlevin.tech"]));
      expect(content).not.toContain("example.invalid");
      expect(content).not.toContain("Email contact is currently unavailable.");
    }
  });
}
