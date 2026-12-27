import "@tempo/ui/theme/tempo-flow-tokens.css";
import "./coming-soon.css";
import "./export.generated.css";
import "./sections/launch.css";
import "../marketing-pages/night.css";
import "./look.css";
import { headers } from "next/headers";
import { Button } from "@/components/ui/button";
import { requestSurface, type Surface } from "@/lib/surface";
import { ComingSoonEffects } from "./ComingSoonEffects";
import { Closing } from "./sections/Closing";
import { Defs } from "./sections/Defs";
import { Demo } from "./sections/Demo";
import { Fibre } from "./sections/Fibre";
import { Footer } from "./sections/Footer";
import { Header } from "./sections/Header";
import { Hero } from "./sections/Hero";
import { Inside } from "./sections/Inside";
import { Keynote } from "./sections/Keynote";
import { LaunchPage } from "./sections/LaunchPage";
import { Metronome } from "./sections/Metronome";
import { Pledge } from "./sections/Pledge";
import { Problem } from "./sections/Problem";
import { WaitlistForm } from "./WaitlistForm";

const TRIAL_LABEL = "Start your $1 trial";
const TRIAL_TERMS = "$1 today, a 21-day trial, then $10 a month.";

function BetaSignIn({ enabled, byCode = false }: { enabled: boolean; byCode?: boolean }) {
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
    <Button type="button" className="tf-beta" disabled>
      {byCode ? "Beta tester? Sign in with a code by email" : "Beta tester? Sign in"}
    </Button>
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
      <a href="#demo">See it work</a>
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
          boxSizing: "border-box",
          padding: "8px 16px",
          borderRadius: "22px",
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
      <BetaSignIn enabled={beta} byCode /> · No spam, ever.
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
        boxSizing: "border-box",
        padding: "8px 22px",
        borderRadius: "24px",
        border: "1.5px solid var(--tf-on-band)",
        color: "var(--tf-on-band)",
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
        <Inside />
        <Closing trial={closingAction} />
        <Footer>
          {launch && (
            <nav aria-label="Footer">
              {beta ? <a href="/privacy">Privacy</a> : <span>Privacy</span>}
              {beta ? <a href="/terms">Terms</a> : <span>Terms</span>}
              <span>Contact</span>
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
