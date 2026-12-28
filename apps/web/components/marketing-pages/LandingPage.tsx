import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PrintScene, PublicSite } from "./PublicSite";

export function LandingPage() {
  return (
    <PublicSite home>
      <section className="front-hero print-wrap">
        <div>
          <p className="print-kicker">Free during the beta</p>
          <h1>Less to hold <br /><em>in your head.</em></h1>
          <p>Tempo Flow is a planner and coach for adults with ADHD, autism or learning disabilities.</p>
          <p>Put your tasks in one place. See what needs your attention today and take one small step.</p>
          <div className="print-actions">
            <Link className="print-cta" href="/sign-up">Join the free beta <ArrowRight aria-hidden="true" /></Link>
            <Link href="/sign-in">Sign in</Link>
          </div>
        </div>
        <PrintScene />
      </section>
      <section className="print-wrap print-row">
        <h2>Where do I start?</h2>
        <div><p>Say you need to send an invoice. Add it in Tasks. When you open Today, the first step might be as small as opening your last invoice.</p>
        <Link href="/features">See Today and Tasks in action →</Link></div>
      </section>
      <section id="pricing" className="print-wrap print-row">
        <h2>Free during the beta.</h2>
        <div><p>Sign up with your email. Enter the six-digit code we send you. Amit reviews each account before you can open your planner.</p><Link href="/sign-up">Create an account →</Link></div>
      </section>
    </PublicSite>
  );
}
