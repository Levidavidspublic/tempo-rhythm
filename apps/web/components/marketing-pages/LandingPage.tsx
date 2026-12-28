"use client";

import "@tempo/ui/theme/tempo-flow-tokens.css";
import "./front.css";
import "./night.css";
import {
  ArrowRight,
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
import { Wave } from "./Wave";

/**
 * The landing page's body (apps/web/app/page.tsx), in the approved look.
 * The invitation follows the front drawing. Shared copy and metadata live in lib/landing-copy.ts.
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

function Hills() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 900 226">
      <path fill="var(--tp-water, var(--tp-wave-light))" d="M0 165Q65 159 122 149L174 129 211 122 254 108 272 108 317 77 336 71 377 45 390 48 413 25 430 21 443 7 456 11 507 37 540 48 565 43 620 59 654 54 695 25 780 24 900 106 900 197 0 197Z"/>
      <path fill="var(--tp-wave, var(--tp-wave-wash))" d="M0 181L180 163 226 145 258 145 331 119 345 123 403 91 431 89 458 75 486 80 508 77 538 91 616 103 788 49 900 139V205H0Z"/>
      <path fill="var(--tp-indigo, var(--tp-accent))" d="M0 190L313 167 390 150 453 144 464 135 491 137 594 113 648 115 684 89 728 84 749 66 834 91 900 97V225H0Z"/>
      <path fill="var(--tp-mist, var(--tp-accent-wash))" d="M0 163L295 158 115 169 274 166 75 178H0ZM238 122L436 108 374 116 419 118 226 127ZM503 71L785 62 659 52 799 48 900 47 900 73ZM225 149L614 130 462 144 499 145 378 151ZM135 184L553 170 355 185Z"/>
    </svg>
  );
}

export function LandingPage() {
  const { lang, dir } = useLocale();
  const { nav, hero, features, coach, letter, pricing, footer } = getLandingCopy(lang);

  return (
    <div className="front front-home" data-tempo-flow="" dir={dir} lang={lang}>
      <header className="front-wrap front-head">
        <Link href="/" className="front-brand" aria-label={nav.home}>
          <Mark size={42} />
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
        <section className="front-hero">
          <div className="front-scene" aria-hidden="true">
            <div className="front-hills">
              <Hills />
            </div>
            <Wave className="front-print" />
          </div>
          <div className="front-invitation">
            <p className="front-eyebrow">{pricing.title}</p>
            <h1>
              Less to hold <br />
              <em>in your head.</em>
            </h1>
            <p>Tempo Flow is a planner and coach for adults with ADHD, autism or learning disabilities.</p>
            <p>
              Type everything that’s on your mind. Tempo turns it into tasks, events and notes, and helps you start
              with one small step.
            </p>
            <Button asChild size="touch">
              <Link href="/sign-up">
                {nav.join}
                <ArrowRight size={23} strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </Button>
            <p className="front-aside">No card and no password.</p>
          </div>
        </section>

        <div className="front-wrap front-example">
          <p>Nothing goes on your list until you say yes.</p>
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
        </div>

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
            <p>Use it in the browser on a laptop or a phone.</p>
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
