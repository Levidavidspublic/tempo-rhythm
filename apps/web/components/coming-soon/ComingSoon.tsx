import "@tempo/ui/theme/tempo-flow-tokens.css";
import "./coming-soon.css";
import "./export.generated.css";
import "./sections/launch.css";
import { headers } from "next/headers";
import { requestSurface, type Surface } from "@/lib/surface";
import { ComingSoonEffects } from "./ComingSoonEffects";
import { Closing } from "./sections/Closing";
import { Compare } from "./sections/Compare";
import { Defs } from "./sections/Defs";
import { Demo } from "./sections/Demo";
import { Fibre } from "./sections/Fibre";
import { Footer } from "./sections/Footer";
import { Header } from "./sections/Header";
import { Hero } from "./sections/Hero";
import { Keynote } from "./sections/Keynote";
import { LaunchPage } from "./sections/LaunchPage";
import { Metronome } from "./sections/Metronome";
import { Pledge } from "./sections/Pledge";
import { Problem } from "./sections/Problem";
import { WaitlistForm } from "./WaitlistForm";

const TRIAL_LABEL = "Start your $1 trial";
const TRIAL_TERMS = "$1 today, a 21-day trial, then $10 a month.";

const BETA_LINKS = [
  ["#demo", "See it work"],
  ["/about", "About"],
  ["/about/amit", "About me"],
  ["/pricing", "Pricing"],
  ["/contact", "Contact"],
] as const;

function BetaSignIn({ enabled, magicLink = false }: { enabled: boolean; magicLink?: boolean }) {
  if (enabled) {
    return (
      <a
        href="/sign-in"
        className="tf-beta"
        style={{ cursor: "pointer", opacity: 1, display: "inline-flex", alignItems: "center" }}
      >
        Beta tester? Sign in
      </a>
    );
  }
  return (
    <button type="button" className="tf-beta" disabled>
      {magicLink ? "Beta tester? Sign in with a magic link" : "Beta tester? Sign in"}
    </button>
  );
}

export function ComingSoon({ trialHref }: { trialHref: string | null }) {
  if (process.env.TEMPO_SURFACE?.trim() === "self-host") return <RequestLanding trialHref={null} />;
  const surface = requestSurface(new Headers());
  if (surface === "launch-only" || surface === "invite-beta") {
    return <Landing surface={surface} trialHref={null} />;
  }
  return <RequestLanding trialHref={trialHref} />;
}

async function RequestLanding({ trialHref }: { trialHref: string | null }) {
  return <Landing surface={requestSurface(await headers())} trialHref={trialHref} />;
}

function Landing({ surface, trialHref }: { surface: Surface; trialHref: string | null }) {
  const beta = surface === "invite-beta";
  const launch = beta || surface === "launch-only";
  const nav = launch ? (
    <nav aria-label="Main">
      {beta ? (
        <>
          {/* launch.css shows the row of links on wide screens and the menu on narrow ones. */}
          {BETA_LINKS.map(([href, label]) => (
            <a key={href} href={href} className="tf-wide-link">
              {label}
            </a>
          ))}
          <details className="tf-menu">
            <summary>Menu</summary>
            <div className="tf-menu-links">
              {BETA_LINKS.map(([href, label]) => (
                <a key={href} href={href}>
                  {label}
                </a>
              ))}
            </div>
          </details>
        </>
      ) : (
        <a href="#demo">See it work</a>
      )}
      <BetaSignIn enabled={beta} />
    </nav>
  ) : trialHref ? (
    <nav
      aria-label="Main"
      style={{
        display: "flex",
        gap: "18px",
        alignItems: "center",
        flexWrap: "wrap",
        fontSize: "15px",
      }}
    >
      <a
        href={trialHref}
        className="tf-shine"
        style={{
          display: "inline-flex",
          alignItems: "center",
          minHeight: "44px",
          padding: "0 16px",
          borderRadius: "999px",
          background: "var(--tp-ink)",
          color: "var(--tp-ground)",
          textDecoration: "none",
          fontWeight: "600",
        }}
      >
        {TRIAL_LABEL}
      </a>
    </nav>
  ) : null;

  const note = launch ? (
    <>
      <BetaSignIn enabled={beta} magicLink /> · No spam, ever.
    </>
  ) : trialHref ? (
    <>
      Don't want to wait?{" "}
      <a href={trialHref} style={{ color: "var(--tp-accent)", fontWeight: "600" }}>
        {TRIAL_LABEL}
      </a>
      {": "}
      {TRIAL_TERMS} No spam, ever.
    </>
  ) : (
    "No spam, ever."
  );

  const closingAction = launch ? (
    <BetaSignIn enabled={beta} />
  ) : trialHref ? (
    <a
      href={trialHref}
      style={{
        display: "inline-flex",
        alignItems: "center",
        minHeight: "48px",
        padding: "0 22px",
        borderRadius: "999px",
        border: "1.5px solid var(--tp-ground)",
        color: "var(--tp-ground)",
        fontWeight: "600",
        textDecoration: "none",
      }}
    >
      {TRIAL_LABEL}
    </a>
  ) : null;

  const content = (
    <>
      <div
        className="tf-root"
        style={{
          position: "relative",
          background: "var(--tp-ground)",
          color: "var(--tp-ink)",
          fontFamily: "'Source Sans 3',sans-serif",
          minHeight: "100%",
          overflowX: launch ? "clip" : "hidden",
        }}
      >
        <Defs />
        <Fibre />
        <Header nav={nav} />
        <Hero waitlist={<WaitlistForm note={note} />} />
        <Keynote />
        <Problem launchOnly={launch} />
        <Metronome />
        <Demo />
        <Pledge launchOnly={launch} />
        <Compare />
        <Closing trial={closingAction} />
        <Footer>
          {launch && (
            <nav aria-label="Footer">
              {beta ? <a href="/privacy">Privacy</a> : <span>Privacy</span>}
              {beta ? <a href="/terms">Terms</a> : <span>Terms</span>}
              {beta ? <a href="/about">About</a> : null}
              {beta ? <a href="/about/amit">About me</a> : null}
              {beta ? <a href="/pricing">Pricing</a> : null}
              {beta ? <a href="/contact">Contact</a> : <span>Contact</span>}
              {beta ? (
                <a href="https://github.com/Levidavidspublic/tempo-rhythm" target="_blank" rel="noopener noreferrer">
                  Open source on GitHub
                </a>
              ) : null}
            </nav>
          )}
        </Footer>
      </div>
      <ComingSoonEffects />
    </>
  );

  return launch ? (
    <LaunchPage>{content}</LaunchPage>
  ) : (
    <div className="tf-page" data-tempo-flow="">
      {content}
    </div>
  );
}
