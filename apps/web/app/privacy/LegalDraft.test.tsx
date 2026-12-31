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
    ids: "who stores never services approval control device children law changes contact",
  },
  {
    Page: Terms,
    other: "/privacy",
    ids: "who age beta coach care use content account price limits law changes contact",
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
    // The minimum age, the law and the date stand on both pages, and nobody is promised an erasure that the backend cannot do.
    expect(html).toContain("Draft of 31 December 2026");
    expect(html).toMatch(/The laws of Israel apply to th(?:ese terms|is page)\. This is part of the draft/);
    expect(html).toContain(
      Page === Terms
        ? "Tempo is made for adults. You must be at least 13 years old to use it."
        : "It is not meant for children under 13, and we do not knowingly collect their data."
    );
    expect(html).not.toContain("we close the account and delete its data");
    // What the app really does today: who keeps the data, how people sign in, and which words the check reads.
    expect(html).not.toMatch(/Convex|Vercel|Resend|Deepgram|sign-in link|link sent to|English words only|crisis words/);
    expect(html).toContain("six-digit code");
    expect(html).toContain("clear words of danger, in English or in Hebrew");
    for (const phone of ["101", "1201"]) expect(html).toMatch(new RegExp(`\\b${phone} for (?:an emergency|emotional support)`));
    if (Page === Privacy) {
      expect(html).toContain("InsForge stores what is listed above.");
      expect(html).toContain("Hostinger hosts the website and runs Tempo&#x27;s server code.");
      expect(html).toContain("Tempo doesn&#x27;t receive the audio.");
      expect(html).toContain("memories are hidden, not erased.");
      // Every company and every kind of words that the code can send, with the condition it has there.
      expect(html).toContain(
        "Together is a second company for the AI model. It is used only when it is set up and DeepInfra is busy or does not answer."
      );
      expect(html).toContain("Whop and Google, only when payment notices are set up");
      expect(html).toContain("your calendar (today, and other days when the coach looks them up)");
      expect(html.match(/your own words and rules/g)).toHaveLength(2);
      expect(html).toContain("what you write that morning");
      expect(html).toContain("the skills that fit");
    }
    const links = [...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1]);
    expect(links.filter((href) => href.startsWith("/"))).toEqual(["/", other, "/"]);
    for (const address of ["insforge", "", "founder@example.invalid", "bad?bcc=other@example.invalid"]) {
      // Each subprocess loads the server copy and client renderer with the same build setting.
      const rendered = spawnSync([process.execPath, "-e", `
        import {createElement as h} from "react";
        import {renderToStaticMarkup} from "react-dom/server";
        import {LocaleProvider} from "./components/providers/LocaleProvider";
        import Page from "./app/${Page === Privacy ? "privacy" : "terms"}/page";
        process.stdout.write(renderToStaticMarkup(h(LocaleProvider, null, h(Page))));
      `], { cwd: `${import.meta.dir}/../..`, env: { ...process.env, NEXT_PUBLIC_CONTACT_EMAIL: address,
        ...(address === "insforge" && { NEXT_PUBLIC_DATA_BACKEND: "insforge" }) } });
      expect(rendered.exitCode).toBe(0);
      const content = rendered.stdout.toString();
      expect(content.includes("we close the account and delete its data")).toBe(address === "insforge");
      if (address === "founder@example.invalid") {
        expect(content).toContain('<a href="mailto:founder@example.invalid" dir="ltr"');
      } else {
        expect(content).not.toContain("mailto:");
        expect(content).toContain("Email contact is currently unavailable.");
      }
    }
  });
}
