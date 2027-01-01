import { spawnSync } from "bun";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PRESETS } from "@/lib/ai/byok";
import { undoWindow } from "@/lib/insforge/flow/practice";

const web = join(import.meta.dir, "../..");
/** One constant now, as on the live site, so an old build setting can neither hide nor replace it. */
const founder = "amitlevin@amitlevin.tech";
/** What a reader gets. Each page is drawn in its own process, so the backend and the address are always the named ones. */
function draw(page: "privacy" | "terms", backend: "insforge" | "convex", address: string) {
  const rendered = spawnSync(
    [
      process.execPath,
      "-e",
      `
        import {createElement as h} from "react";
        import {renderToStaticMarkup} from "react-dom/server";
        import {LocaleProvider} from "./components/providers/LocaleProvider";
        import Page from "./app/${page}/page";
        process.stdout.write(renderToStaticMarkup(h(LocaleProvider, null, h(Page))));
      `,
    ],
    { cwd: web, env: { ...process.env, NEXT_PUBLIC_CONTACT_EMAIL: address, NEXT_PUBLIC_DATA_BACKEND: backend } }
  );
  expect(rendered.exitCode).toBe(0);
  return rendered.stdout.toString().replaceAll("&#x27;", "'");
}

for (const { page, other, ids } of [
  {
    page: "privacy",
    other: "/terms",
    ids: "who stores never services approval control device children law changes contact",
  },
  {
    page: "terms",
    other: "/privacy",
    ids: "who age beta coach care use content account price limits law changes contact",
  },
] as const) {
  for (const backend of ["insforge", "convex"] as const) {
    test(`${page} on ${backend} keeps its draft notice, its sections and its address`, () => {
      const html = draw(page, backend, founder);
      expect(html).toContain('role="note"');
      expect(html).toContain("Draft — to be reviewed.");
      const targets = ids.split(" ").map((id) => `legal-${id}`);
      const labels = [...html.matchAll(/<section[^>]*aria-labelledby="([^"]+)"/g)];
      expect(labels.map((match) => match[1])).toEqual(targets);
      expect([...html.matchAll(/<h2[^>]*id="([^"]+)"/g)].map((m) => m[1])).toEqual(targets);
      const links = [...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1]);
      expect(links.filter((href) => href.startsWith("/"))).toEqual(["/", other, "/"]);
      expect(html).toContain(`<a href="mailto:${founder}" dir="ltr"`);
      for (const address of ["founder@example.invalid", "", "bad?bcc=other@example.invalid"]) {
        const set = draw(page, backend, address);
        const mails = [...set.matchAll(/<a href="mailto:([^"]*)" dir="ltr"/g)].map((match) => match[1]);
        expect(mails.length).toBeGreaterThan(0);
        expect(new Set(mails)).toEqual(new Set([founder]));
        expect(set).not.toContain("example.invalid");
        expect(set).not.toContain("Email contact is currently unavailable.");
      }
    });

    test(`${page} on ${backend} says what the app does there`, () => {
      const html = draw(page, backend, founder);
      // The minimum age, the law and the date stand on both pages, and nobody is promised an erasure that the backend cannot do.
      expect(html).toContain("Draft of 31 December 2026");
      expect(html).toMatch(/The laws of Israel apply to th(?:ese terms|is page)\. This is part of the draft/);
      expect(html).toContain(
        page === "terms"
          ? "Tempo is made for adults. You must be at least 13 years old to use it."
          : "It is not meant for children under 13, and we do not knowingly collect their data."
      );
      expect(html.includes("we close the account and delete its data")).toBe(backend === "insforge");
      // How people sign in, and who sends that.
      expect(html.includes("six-digit code")).toBe(backend === "insforge");
      expect(/you get a link by email|a link sent to your email/.test(html)).toBe(backend === "convex");
      expect(html).not.toMatch(/Vercel|Deepgram|English words only|crisis words/);
      expect(html).toContain("clear words of danger, in English or in Hebrew");
      expect(html).toContain("The check can miss words.");
      for (const phone of ["101", "1201"]) expect(html).toMatch(new RegExp(`\\b${phone} for (?:an emergency|emotional support)`));
      // The Undo of the pages is the Undo of the app, on the screen and in the database.
      const minutes = [...html.matchAll(/Undo (?:stays available )?for (\d+) minutes/g)].map((m) => Number(m[1]));
      expect(minutes).toEqual([undoWindow / 60_000]);
      for (const [file, found] of [
        ["20261217163000_flow-archive-version.sql", /stamp - tombstone >= (\d+)/],
        ["20261223100000_lead-proposals.sql", /undo_until=stamp\+(\d+)/],
      ] as const)
        expect(Number(found.exec(readFileSync(join(web, "../../insforge/migrations", file), "utf8"))?.[1])).toBe(undoWindow);
      if (page === "terms") {
        expect(html).toContain("Once your account is approved, you can delete it in Settings → Privacy.");
        expect(html).toContain("The only admin account can’t be deleted this way.");
        expect(html).toContain("When it opens to everyone, there are three plans.");
        return;
      }
      expect(html.includes("InsForge stores what is listed above.")).toBe(backend === "insforge");
      expect(html.includes("Convex stores what is listed above.")).toBe(backend === "convex");
      expect(html.includes("Resend sends the sign-in email.")).toBe(backend === "convex");
      expect(html.includes("A key older than 24 hours is erased when the next cleanup runs.")).toBe(backend === "insforge");
      expect(html.includes("your yes is kept under a fingerprint of your email address")).toBe(backend === "insforge");
      expect(html).toContain("Hostinger hosts the website and runs Tempo's server code.");
      expect(html).toContain("Tempo doesn't receive the audio.");
      expect(html).toContain("memories are hidden, not erased.");
      expect(html).toContain("your browser remembers which screen they are on");
      // The brain dump stands in one point, whole. Any other word about it, or the older claim, turns this red.
      const dump = [...html.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((m) => m[1]).filter((li) => /^(?:What you write in )?a brain dump/i.test(li));
      expect(dump).toEqual([
        "What you write in a brain dump is kept as a draft in this browser tab by itself. “Review tasks” makes tasks without AI. “Sort it for me” sends your text to Tempo's server. Tempo sets aside the sentences about medicine that it recognizes and makes cards from them without AI. What is left goes to the AI model to be sorted. That can be all of your text. The cards that come back are kept on Tempo's server with the words they come from, also when you turn them down. One card can hold the whole text. If you tick “Also keep the original as a note” and save your tasks, Tempo keeps an extra note with the whole original. A task, an event or a page is made only when you save it or accept its card.",
      ]);
      expect(html).toContain("DeepInfra receives what is left of it after the sentences about medicine are set aside, possibly all of it, and the titles of your projects.");
      expect(html).not.toContain("whole text to be sorted");
      expect(html).not.toMatch(/brain dump (?:is|isn't) (?:not )?kept as one text/);
      expect(html).toContain("If your browser allows it, it also keeps your answer to the age question until that is saved.");
      expect(html.includes("your browser can remember that for up to 90 days")).toBe(backend === "insforge");
      // Every company and every kind of words that the code can send, with the condition it has there.
      expect(html).toContain(
        "Together is a second company for the AI model. It is used only when it is set up, and when DeepInfra is not set up, is busy or does not answer."
      );
      const own = /you choose where the same text goes[^:]*: ([^.]*(?:Z\.ai)[^.]*)\./.exec(html)?.[1] ?? "";
      const names = PRESETS.filter(({ id }) => id !== "custom").map(({ name }) => name);
      expect(own).toBe(`${names.join(", ")}, or an address that you type in yourself`);
      expect(html).toContain("Whop and Google, only when payment notices are set up");
      expect(html).toContain("your calendar (today, and other days when the coach looks them up)");
      expect(html.match(/your own words and rules/g)).toHaveLength(2);
      for (const part of [
        "what you write that morning", "the skills that fit", "the titles of your projects", "the results so far",
        "messages from before", "the role and instructions of the agent", "the names of the tools it may ask for", "the steps you have done",
      ])
        expect(html).toContain(part);
    });
  }
}
