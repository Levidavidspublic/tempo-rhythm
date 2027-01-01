import { spawnSync } from "bun";
import { describe, expect, mock, test } from "bun:test";
import { NextRequest } from "next/server";
import { betaProxy } from "../proxy";
import { aboutAmitWords } from "./about-amit-words";
import { aboutWords } from "./about-words";
import { CONTACT_EMAIL } from "./contact";
import { frontWords } from "./front-words";
import { pricingWords } from "./pricing-words";

const origin = "https://tempoflow.dev";

function request(path: string, method = "GET", headers?: Record<string, string>) {
  return new NextRequest(origin + path, { method, headers });
}

describe("public visitor pages", () => {
  test("the four exact addresses answer signed out on GET and HEAD and read no session", async () => {
    const read = mock(async () => null);
    for (const path of ["/about", "/about/amit", "/pricing", "/contact"]) {
      for (const method of ["GET", "HEAD"]) {
        const response = await betaProxy(request(path, method), read);
        expect(response.headers.get("x-middleware-next")).toBe("1");
        expect(response.status).toBe(200);
      }
    }
    expect(read).not.toHaveBeenCalled();
  });

  test("closed addresses and methods stay closed", async () => {
    const read = mock(async () => null);
    const closed = [
      "/checkout",
      "/success",
      "/billing",
      "/premium",
      "/upgrade",
      "/plans",
      "/subscription",
      "/settings/billing",
      "/api/checkout",
      "/pricing/",
      "/pricing/x",
      "/PRICING",
      "//pricing",
      "/pricing%2F",
      "/pricing;x",
      "/about/amit/x",
      "/about/other",
      "/about/",
      "/contact/",
      "/contact/x",
      "/CONTACT",
      "//contact",
      "/contact%2F",
      "/contact;x",
      "/features",
      "/features/",
      "/features/x",
      "/FEATURES",
      "//features",
      "/features%2F",
      "/features;x",
    ];
    for (const path of closed) {
      for (const method of ["GET", "HEAD", "POST"]) {
        const response = await betaProxy(request(path, method), read);
        expect(response.headers.get("x-middleware-next")).not.toBe("1");
        expect(response.ok).toBe(false);
      }
    }
    expect((await betaProxy(request("/pricing", "POST"), read)).status).toBe(404);
    expect((await betaProxy(request("/contact", "POST"), read)).ok).toBe(false);
    expect((await betaProxy(request("/pricing", "GET", { "next-action": "x" }), read)).status).toBe(404);
    expect((await betaProxy(request("/contact", "GET", { "next-action": "x" }), read)).status).toBe(404);
    expect((await betaProxy(request("/pricing", "GET", { "x-nextjs-data": "1" }), read)).status).toBe(404);
    expect((await betaProxy(request("/contact", "GET", { "x-nextjs-data": "1" }), read)).status).toBe(404);
    const query = await betaProxy(request("/pricing?next=/checkout"), read);
    expect(query.headers.get("x-middleware-next")).toBe("1");
    const contactQuery = await betaProxy(request("/contact?next=/checkout"), read);
    expect(contactQuery.headers.get("x-middleware-next")).toBe("1");
  });

  test("the closed addresses are closed in a configured beta too", async () => {
    const beta = {
      TEMPO_SURFACE: "invite-beta",
      NEXT_PUBLIC_DATA_BACKEND: "insforge",
      BETA_ALLOWLIST_EMAILS: "tester@example.com",
      TEMPO_BETA_OPEN_PAGES: undefined,
    };
    const before = Object.keys(beta).map((name) => [name, process.env[name]] as const);
    try {
      for (const [name, value] of Object.entries(beta)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
      for (const path of ["/features", "/download", "/helpers", "/changelog", "/coming-soon", "/sign-up", "/sitemap.xml", "/checkout", "/plans"])
        for (const method of ["GET", "HEAD", "POST"])
          expect((await betaProxy(request(path, method), async () => null)).ok, `${method} ${path}`).toBe(false);
    } finally {
      for (const [name, value] of before) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  });

  test("the word files keep the owner text letter for letter", () => {
    expect(frontWords.description).toBe(
      "An executive function aid for adults with ADHD, autism or learning disabilities. Most AI agents do the job for you. Tempo helps you do it."
    );
    expect(aboutWords.p1).toBe(
      "Tempo Flow is an AI agent designed from the ground up as an executive function aid. It supports day-to-day life: working out where to start, choosing one small step, and coming back after a hard day."
    );
    expect(aboutWords.p2).toBe(
      "Tempo suggests and you decide. Over time, it will do more on your behalf, when you ask it to. It's a coach, not a treatment."
    );
    expect(aboutAmitWords.p1).toBe(
      "Hi, I'm Amit Levin. I live in Israel and build Tempo Flow on my own. I have ADHD and severe dyslexia, and I talk about both openly."
    );
    expect(aboutAmitWords.p2Before + aboutAmitWords.paper + aboutAmitWords.p2After).toBe(
      "I'm a member of a research group at Beit Issie Shapiro. I co-authored its 2025 paper on stress in adults with complex learning disabilities."
    );
    expect(aboutAmitWords.p3).toBe(
      "Tempo started as a tool for my own brain. I knew what to do. Starting was the hard part."
    );
    expect(aboutAmitWords.paperHref).toBe(
      "https://en-kb.beitissie.org.il/item/emotional-reactivity-to-stressors-among-adults-with-complex-learning-disabilities/"
    );
    expect(pricingWords.heroClear).toBe("Clear prices.");
    expect(pricingWords.heroLede).toBe(
      "Tempo Flow is in private beta. Approved testers use it for free. When it opens to everyone, there are three plans."
    );
    expect(pricingWords.offerTesters).toBe("Approved testers");
    expect(pricingWords.offerTestersBody).toBe("Free during the beta. No card needed.");
    expect(pricingWords.offerBasic).toBe("Basic, $20 a month");
    expect(pricingWords.offerBasicBody).toBe("The planner and coach, with AI included.");
    expect(pricingWords.offerPro).toBe("Pro, $50 a month");
    expect(pricingWords.offerProBody).toBe(
      "Everything in Basic. You can also connect your own AI agents and let them work with your plan."
    );
    expect(pricingWords.offerMax).toBe("Max, $100 a month");
    expect(pricingWords.offerMaxBody).toBe(
      "Everything in Pro, and the bigger features we build next. Coming later."
    );
    expect(pricingWords.waitlistBefore + pricingWords.waitlistLink + pricingWords.waitlistAfter).toBe(
      "You can't pay yet. Join the waitlist and we'll send one email when your spot opens."
    );
    expect(CONTACT_EMAIL).toBe("amitlevin@amitlevin.tech");
  });

  test("rendered pages keep the owner text letter for letter", () => {
    const pages = [
      ["about/page", [
        "Tempo Flow is an AI agent designed from the ground up as an executive function aid. It supports day-to-day life: working out where to start, choosing one small step, and coming back after a hard day.",
        "Tempo suggests and you decide. Over time, it will do more on your behalf, when you ask it to. It's a coach, not a treatment.",
      ]],
      ["about/amit/page", [
        "Hi, I'm Amit Levin. I live in Israel and build Tempo Flow on my own. I have ADHD and severe dyslexia, and I talk about both openly.",
        "I'm a member of a research group at Beit Issie Shapiro. I co-authored its ",
        "2025 paper",
        " on stress in adults with complex learning disabilities.",
        "Tempo started as a tool for my own brain. I knew what to do. Starting was the hard part.",
        "https://en-kb.beitissie.org.il/item/emotional-reactivity-to-stressors-among-adults-with-complex-learning-disabilities/",
      ]],
      ["pricing/page", [
        "Clear prices.",
        "Tempo Flow is in private beta. Approved testers use it for free. When it opens to everyone, there are three plans.",
        "Approved testers",
        "Free during the beta. No card needed.",
        "Basic, $20 a month",
        "The planner and coach, with AI included.",
        "Pro, $50 a month",
        "Everything in Basic. You can also connect your own AI agents and let them work with your plan.",
        "Max, $100 a month",
        "Everything in Pro, and the bigger features we build next. Coming later.",
        "You can't pay yet. ",
        "Join the waitlist",
        " and we'll send one email when your spot opens.",
        "Who can sign in?",
        "Do I need to install an app?",
        "Is Tempo therapy?",
      ]],
      ["contact/page", [
        "Tempo Flow is built by one person. For a question, an idea, or something that broke, email Amit.",
        "Signed up and still waiting for approval? Amit approves each new account by hand. Once you're in, signing in with the same email opens the app.",
        "mailto:amitlevin@amitlevin.tech",
        ">amitlevin@amitlevin.tech</a>",
        ">Need help now?</h2>",
        ">For an emergency, call your local emergency number. In Israel, you can call these numbers.</p>",
        ">101 for an emergency</a>",
        ">1201 for emotional support</a>",
      ]],
    ] as const;
    for (const [page, strings] of pages) {
      const rendered = spawnSync([process.execPath, "-e", `
        import {createElement as h} from "react";
        import {renderToStaticMarkup} from "react-dom/server";
        import {LocaleProvider} from "./components/providers/LocaleProvider";
        import Page from "./app/${page}";
        process.stdout.write(renderToStaticMarkup(h(LocaleProvider, null, h(Page))));
      `], { cwd: `${import.meta.dir}/..` });
      expect(rendered.exitCode).toBe(0);
      const html = rendered.stdout.toString().replaceAll("&#x27;", "'").replaceAll("&amp;", "&");
      for (const text of strings) expect(html).toContain(text);
      expect(html).not.toContain("Is there a trial timer?");
      expect(html).not.toContain("tempoflow.app");
      if (page === "pricing/page") {
        expect(html).not.toContain("Ultra");
        expect(html).not.toContain("$200");
        expect(html).not.toMatch(/phone calls/i);
        expect(html).not.toContain("two plans");
        expect(html).not.toContain("$20 plan");
        const plans = html.indexOf('aria-label="Plans"');
        const testers = html.indexOf("Approved testers", plans);
        const basic = html.indexOf("Basic, $20 a month", plans);
        const pro = html.indexOf("Pro, $50 a month", plans);
        const max = html.indexOf("Max, $100 a month", plans);
        expect(plans).toBeGreaterThan(-1);
        expect(testers).toBeGreaterThan(plans);
        expect(basic).toBeGreaterThan(testers);
        expect(pro).toBeGreaterThan(basic);
        expect(max).toBeGreaterThan(pro);
        expect(html).toContain("Coming later");

        // Each plan carries its own text, word for word.
        const section = html.slice(plans, html.indexOf("</section>", plans));
        const cards = [...section.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/g)].map(([, card]) => [
          card?.match(/<h2>(.*?)<\/h2>/)?.[1],
          card?.match(/<p>(.*?)<\/p>/)?.[1],
        ]);
        expect(cards).toEqual([
          ["Approved testers", "Free during the beta. No card needed."],
          ["Basic, $20 a month", "The planner and coach, with AI included."],
          [
            "Pro, $50 a month",
            "Everything in Basic. You can also connect your own AI agents and let them work with your plan.",
          ],
          ["Max, $100 a month", "Everything in Pro, and the bigger features we build next. Coming later."],
        ]);

        // The plans lead to the waitlist only, and nothing on the page leads to a payment.
        const hrefs = (part: string) => [...part.matchAll(/href="([^"]*)"/g)].map((match) => match[1]);
        expect(hrefs(section)).toEqual(["/"]);
        expect(html.match(/<a href="\/">Join the waitlist<\/a>/g)).toHaveLength(2);
        expect(new Set(hrefs(html))).toEqual(
          new Set([
            "#main",
            "#pricing-questions",
            "/",
            "/about",
            "/about/amit",
            "/contact",
            "/pricing",
            "/privacy",
            "/sign-in",
            "/terms",
            "https://github.com/Levidavidspublic/tempo-rhythm",
          ])
        );

        // The hero comes first, with the owner's heading and text.
        const headings = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)].map((match) => match[1]?.trim());
        expect(headings).toEqual(["Clear prices."]);
        const hero = html.slice(html.indexOf("<h1"), plans);
        expect(hero).toContain(
          ">Tempo Flow is in private beta. Approved testers use it for free. When it opens to everyone, there are three plans.</p>"
        );
        expect(html.slice(0, html.indexOf("<h1"))).not.toContain("<article");

        // The header and the footer both mark Pricing as the present page.
        for (const part of ["header", "footer"]) {
          const start = html.indexOf(`<${part}`);
          const chrome = html.slice(start, html.indexOf(`</${part}>`, start));
          const marked = [...chrome.matchAll(/<a\b[^>]*aria-current="page"[^>]*>/g)].map(([tag]) => tag);
          expect(marked).toHaveLength(1);
          expect(marked[0]).toContain('href="/pricing"');
        }
      }
    }
  });
});
