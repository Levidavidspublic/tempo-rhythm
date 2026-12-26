import "@tempo/ui/theme/tempo-flow-tokens.css";
import "@/components/marketing-pages/front.css";
import "@/components/marketing-pages/night.css";
import type { Metadata } from "next";
import Link from "next/link";
import { Mark } from "@/components/marketing-pages/Mark";
import { Button } from "@/components/ui/button";

/**
 * Public contact page, linked from the landing footer.
 * The old page was a form that only logged to the console and listed a support address on a
 * domain that doesn't resolve. Tempo has no contact backend, so this page sends people to the
 * one address the landing already publishes, as a plain mailto link.
 */

export const metadata: Metadata = {
  title: "Contact — Tempo Flow",
  description: "Write to Amit, who builds Tempo Flow.",
};

const CONTACT_EMAIL = "amit@tempoflow.app";

export default function ContactPage() {
  return (
    // English-only page, like the landing.
    <div className="front" data-tempo-flow="" dir="ltr" lang="en">
      <header className="front-wrap front-head">
        <Link href="/" className="front-brand" aria-label="Tempo Flow home">
          <Mark />
          Tempo Flow
        </Link>
        <Button asChild variant="ghost" size="touch">
          <Link href="/sign-in">Sign in</Link>
        </Button>
      </header>

      <main className="front-wrap front-contact">
        <div className="front-prose">
          <h1>Write to Amit.</h1>
          <p className="front-lede">
            Tempo Flow is a planner and coach for adults with ADHD, autism or learning disabilities.
            It is built by one person. For a question, an idea, or something that broke, email Amit.
          </p>
          <Button asChild size="touch" className="my-6 px-6 py-3">
            <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
          </Button>
        </div>
        <section className="front-sheet front-wait" aria-labelledby="wait-title">
          <h2 id="wait-title">Signed up, and still waiting?</h2>
          <p>
            Amit approves each new account by hand. No email is sent when that happens. Come back and
            sign in with the same email: once you&apos;re in, that opens the app.
          </p>
        </section>
      </main>
      <div className="front-hills" aria-hidden="true" />
    </div>
  );
}
