"use client";

import "@tempo/ui/theme/tempo-flow-tokens.css";
import "./front.css";
import "./night.css";
import {
  BellRing,
  Compass,
  Inbox,
  ListTree,
  type LucideIcon,
  Repeat,
  Square,
  SquareCheck,
  Sun,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/marketing/ThemeToggle";
import { useLocale } from "@/components/providers/LocaleProvider";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { getLandingCopy, type SampleLine } from "@/lib/landing-copy";
import { Mark } from "./Mark";

/**
 * The landing page's body (apps/web/app/page.tsx), in the approved look.
 * English text and metadata come from lib/landing-copy.ts.
 */

const CONTACT_EMAIL = "amit@tempoflow.app";

/** The hero's example week: filled days had the habit done. */
const EXAMPLE_WEEK = [
  { day: "mon", done: true },
  { day: "tue", done: false },
  { day: "wed", done: true },
  { day: "thu", done: true },
  { day: "fri", done: false },
  { day: "sat", done: false },
  { day: "sun", done: false },
] as const;

function Does({ icon: Icon, title, body, children }: { icon: LucideIcon; title: string; body: string; children?: ReactNode }) {
  return (
    <li>
      <Icon size={24} strokeWidth={1.6} aria-hidden="true" />
      <h3>{title}</h3>
      <p>{body}</p>
      {children}
    </li>
  );
}

function Sample({ kind, text, done }: SampleLine) {
  if (kind === "title") return <h3>{text}</h3>;
  if (kind === "heading") return <h4>{text}</h4>;
  if (kind === "note") return <p>{text}</p>;
  const Box = done ? SquareCheck : Square;
  return (
    <p className="front-task" data-done={done}>
      <Box size={22} strokeWidth={1.6} aria-hidden="true" />
      <span>{text}</span>
    </p>
  );
}

export function LandingPage() {
  const { lang, dir } = useLocale();
  const { nav, hero, features, coach, letter, pricing, footer } = getLandingCopy(lang);

  return (
    <div className="front" data-tempo-flow="" dir={dir} lang={lang}>
      <header className="front-wrap front-head">
        <Link href="/" className="front-brand" aria-label={nav.home}>
          <Mark />
          Tempo Flow
        </Link>
        <nav className="front-links" aria-label={nav.label}>
          <Button asChild variant="ghost" size="touch">
            <a href="#features">{nav.features}</a>
          </Button>
          <Button asChild variant="ghost" size="touch">
            <a href="#coach">{nav.coach}</a>
          </Button>
          <Button asChild variant="ghost" size="touch">
            <a href="#letter">{nav.letter}</a>
          </Button>
          <Button asChild variant="ghost" size="touch">
            <a href="#pricing">{nav.pricing}</a>
          </Button>
        </nav>
        <ThemeToggle />
        <Button asChild variant="ghost" size="touch">
          <Link href="/sign-in">{nav.signIn}</Link>
        </Button>
      </header>

      <main>
        <section className="front-wrap front-hero">
          <div>
            <p className="front-quiet">{hero.badge}</p>
            <h1>
              {hero.titleStart}
              <em>{hero.titleEmphasis}</em>
              {hero.titleEnd}
            </h1>
            <p className="front-lede">{hero.lede}</p>
            <div className="front-try">
              <Button asChild size="touch" className="px-6 py-3">
                <Link href="/sign-up">{nav.join}</Link>
              </Button>
              <p className="front-quiet">{hero.note}</p>
            </div>
          </div>
          <div className="front-desk">
            <div className="front-sheet">
              <p className="front-quiet">{hero.dumpLabel}</p>
              <p className="front-typed">{hero.dump}</p>
              <p className="front-quiet pb-2">{features.brainDump.orderLabel}</p>
              <ul className="front-rows">
                {features.brainDump.order.map((item) => (
                  <li key={item.text}>
                    <span>{item.text}</span>
                    <span className="front-quiet">{item.tag}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="front-notes">
              <div className="front-note">
                <p className="front-quiet">{hero.coachLabel}</p>
                <p>{hero.coachBody}</p>
              </div>
              <div className="front-note">
                <p className="front-quiet">{hero.weekLabel}</p>
                <div className="front-days" aria-hidden="true">
                  {EXAMPLE_WEEK.map(({ day, done }) => (
                    <i key={day} data-done={done} />
                  ))}
                </div>
                <p>{hero.weekBody}</p>
              </div>
            </div>
          </div>
        </section>

        <div className="front-hills" aria-hidden="true" />

        <section id="features" className="front-wrap front-section">
          <h2>{features.title}</h2>
          <p className="front-lede">{features.lede}</p>
          <ul className="front-do">
            <Does icon={Inbox} title={features.brainDump.title} body={features.brainDump.body} />
            <Does icon={ListTree} title={features.order.title} body={features.order.body} />
            <Does icon={Sun} title={features.today.title} body={features.today.body} />
            <Does icon={BellRing} title={features.coach.title} body={features.coach.body}>
              <p>
                <span className="front-quiet">{features.coach.exampleLabel}</span>
                <span className="front-quote block">{features.coach.example}</span>
              </p>
            </Does>
            <Does icon={Repeat} title={features.routines.title} body={features.routines.body} />
            <Does icon={Compass} title={features.find.title} body={features.find.body}>
              <p>
                <Kbd className="h-auto min-h-7 px-2 py-0.5 text-small leading-normal">{features.find.keys}</Kbd>{" "}
                <Kbd className="h-auto min-h-7 px-2 py-0.5 text-small leading-normal">{features.find.macKeys}</Kbd>
              </p>
            </Does>
          </ul>
          <div className="front-sheet front-page">
            <div>
              <h2>{features.page.title}</h2>
              <p>{features.page.body}</p>
            </div>
            <figure>
              <figcaption className="front-quiet pb-2">{features.page.sampleLabel}</figcaption>
              {features.page.sample.map((line) => (
                <Sample key={line.text} {...line} />
              ))}
            </figure>
          </div>
        </section>

        <section id="coach" className="front-wrap front-section front-coach">
          <div>
            <h2>{coach.title}</h2>
            <p className="front-lede">{coach.lede}</p>
            <ul className="front-points">
              {coach.points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </div>
          {coach.examples.map((example) => (
            <figure key={example.caption}>
              <div className="front-says">
                <p>{example.line}</p>
              </div>
              <figcaption className="front-quiet mt-3">{example.caption}</figcaption>
            </figure>
          ))}
        </section>

        <section id="letter" className="front-wrap front-section">
          <article className="front-sheet front-letter">
            <div>
              <h2>
                <span className="front-quiet block pb-2 font-sans">{letter.from}</span>
                {letter.title}
              </h2>
              {letter.paragraphs.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
              <p className="front-signed">{letter.signature}</p>
            </div>
          </article>
        </section>

        <section id="pricing" className="front-wrap front-section front-join">
          <div>
            <h2>{pricing.title}</h2>
            <p className="front-lede">{pricing.lede}</p>
            <Button asChild size="touch" className="mt-6 px-6 py-3">
              <Link href="/sign-up">{pricing.cta}</Link>
            </Button>
          </div>
          <ol className="front-steps">
            {pricing.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </section>
      </main>

      <footer className="front-wrap">
        <div className="front-foot">
          <nav aria-label={footer.label}>
            <Button asChild variant="ghost" size="touch">
              <a href="#pricing">{footer.pricing}</a>
            </Button>
            <Button asChild variant="ghost" size="touch">
              <Link href="/privacy">{footer.privacy}</Link>
            </Button>
            <Button asChild variant="ghost" size="touch">
              <Link href="/terms">{footer.terms}</Link>
            </Button>
            <Button asChild variant="ghost" size="touch">
              <Link href="/contact">{footer.contact}</Link>
            </Button>
            <Button asChild variant="ghost" size="touch">
              <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
            </Button>
          </nav>
          <p className="front-quiet">
            {footer.tagline} {footer.license}
          </p>
        </div>
      </footer>
    </div>
  );
}
