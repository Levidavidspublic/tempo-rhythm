import "@tempo/ui/theme/tempo-flow-tokens.css";
import "./night.css";
import "./site.css";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/marketing/ThemeToggle";
import { Mark } from "./Mark";
import { Wave } from "./Wave";

const origin = "https://tempoflow.dev";
export function pageMeta(title: string, description: string): Metadata {
  return {
    title, description,
    openGraph: { title, description, images: [{ url: origin + "/tempo-share.png", width: 1200, height: 630, alt: "Tempo Flow — Less to hold in your head." }] },
  };
}

function Navigation({ home }: { home: boolean }) {
  return <>
    <Link href="/features">Features</Link>
    <Link href="/about">About</Link>
    <Link href="/about/amit">Meet Amit</Link>
    <Link href={home ? "#pricing" : "/#pricing"}>Pricing</Link>
    <Link href="/download">Download</Link>
    <Link href="/contact">Contact</Link>
  </>;
}

export function PublicSite({ children, home = false }: { children: ReactNode; home?: boolean }) {
  return (
    <div className="front print-site" data-tempo-flow="" dir="ltr" lang="en">
      <header className="print-wrap">
        <Link className="print-logo" aria-label="Tempo Flow home" href="/"><Mark size={38} /><span>Tempo Flow</span></Link>
        <nav aria-label="Main"><Navigation home={home} /></nav>
        <ThemeToggle />
        <details>
          <summary>Menu</summary>
          <nav aria-label="Mobile"><Navigation home={home} /></nav>
        </details>
        <Link className="print-login" href="/sign-in">Sign in</Link>
      </header>
      <main>{children}</main>
      <footer className="print-wrap">
        <nav aria-label="Footer"><Navigation home={home} />
          <Link href="/helpers">For helpers and researchers</Link>
          <Link href="/changelog">What’s new</Link>
          <Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link>
        </nav>
      </footer>
    </div>
  );
}

export function PrintScene() {
  return (
    <div className="print-art" aria-hidden="true">
      <div className="print-sun" />
      <svg viewBox="0 0 180 80" className="print-birds" fill="none" stroke="var(--tp-accent)" strokeWidth="3" strokeLinecap="round">
        <path d="M8 39q15-1 22 9 6-14 22-18M75 10q11 1 17 9 5-9 16-11M112 58q9-2 15 4 3-10 14-13" />
      </svg>
      <div className="front-hills" />
      <Wave className="front-print" />
      <div className="print-mascot" />
    </div>
  );
}

export function Story({ children, title, label }: { children: ReactNode; title: string; label: string }) {
  return <section className="print-wrap print-story">
    <div><p className="print-kicker">{label}</p><h1>{title}</h1>{children}</div>
    <PrintScene />
  </section>;
}
