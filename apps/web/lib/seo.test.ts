import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import robots from "../app/robots";
import sitemap from "../app/sitemap";
import { ComingSoon } from "../components/coming-soon/ComingSoon";
import { launchJsonLd, launchMetadata } from "./seo";

const canonical = "https://tempoflow.dev/";
const languages = { en: canonical, he: "https://tempoflow.dev/?lang=he", "x-default": canonical };

describe("Tempo Flow launch discovery", () => {
  test("the canonical and both languages agree across metadata, sitemap and llms.txt", async () => {
    expect(launchMetadata.metadataBase.href).toBe(canonical);
    expect(launchMetadata.alternates).toEqual({ canonical, languages });
    expect(sitemap()).toEqual([{ url: canonical, alternates: { languages } }]);
    const text = await readFile(new URL("../public/llms.txt", import.meta.url), "utf8");
    expect(text).toStartWith("# Tempo Flow\n\n> ");
    for (const url of [languages.en, languages.he]) expect(text).toContain(`](${url})`);
  });

  test("social previews share the page title and description", () => {
    const { title, description, openGraph, twitter } = launchMetadata;
    expect(title).toBe("Tempo Flow — a planner that won't shame you");
    expect(description.length).toBeLessThanOrEqual(155);
    expect(openGraph).toMatchObject({
      type: "website",
      siteName: "Tempo Flow",
      title,
      description,
      url: canonical,
      locale: "en_US",
      alternateLocale: "he_IL",
    });
    expect(twitter).toMatchObject({ card: "summary", title, description });
  });

  test("the server renders one h1 and a parseable graph with a common publisher", () => {
    const html = renderToStaticMarkup(createElement(ComingSoon, { trialHref: null }));
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    const scripts = [
      ...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g),
    ];
    expect(scripts).toHaveLength(1);
    const data = JSON.parse(scripts[0][1]);
    expect(data).toEqual(launchJsonLd);
    expect(data["@context"]).toBe("https://schema.org");
    const [organization, website, app] = data["@graph"];
    for (const entity of [organization, website, app]) {
      expect(entity).toMatchObject({ name: "Tempo Flow", url: canonical });
    }
    expect(organization["@type"]).toBe("Organization");
    const publisher = { "@id": organization["@id"] };
    expect(website).toMatchObject({ "@type": "WebSite", publisher, inLanguage: ["en", "he"] });
    expect(app).toMatchObject({
      "@type": "SoftwareApplication",
      publisher,
      description: launchMetadata.description,
      applicationCategory: "ProductivityApplication",
      operatingSystem: "Web",
    });
    expect(app).not.toHaveProperty("offers");
  });

  test("robots allows public crawling and points to the canonical sitemap", () => {
    const { rules, sitemap } = robots();
    expect(sitemap).toBe("https://tempoflow.dev/sitemap.xml");
    expect(rules).toEqual([
      { userAgent: "*", allow: "/" },
      {
        userAgent: [
          "GPTBot",
          "OAI-SearchBot",
          "ChatGPT-User",
          "PerplexityBot",
          "Google-Extended",
          "ClaudeBot",
          "Claude-SearchBot",
        ],
        allow: "/",
      },
    ]);
  });
});
