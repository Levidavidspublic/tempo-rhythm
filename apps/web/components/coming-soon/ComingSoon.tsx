import "@tempo/ui/theme/tempo-flow-tokens.css";
import "./coming-soon.css";
import "./export.generated.css";
import "./sections/launch.css";
import { getSurface } from "@/lib/surface";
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

/** The launch page keeps the beta invitation visible without offering authentication or checkout. */
function BetaSignIn({ magicLink = false }: { magicLink?: boolean }) {
  return (
    <button type="button" className="tf-beta" disabled>
      {magicLink ? "Beta tester? Sign in with a magic link" : "Beta tester? Sign in"}
    </button>
  );
}

const languageLink = (
  <a href="/?lang=he" lang="he">
    עברית
  </a>
);

export function ComingSoon({ trialHref: requestedTrialHref }: { trialHref: string | null }) {
  const launchOnly = getSurface() === "launch-only";
  const trialHref = launchOnly ? null : requestedTrialHref;
  const nav = launchOnly ? (
    <nav aria-label="Main">
      <a href="#demo">See it work</a>
      {languageLink}
      <BetaSignIn />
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

  const note = launchOnly ? (
    <>
      <BetaSignIn magicLink /> · No spam, ever.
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

  const closingAction = launchOnly ? (
    <BetaSignIn />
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
          overflowX: launchOnly ? "clip" : "hidden",
        }}
      >
        <Defs />
        <Fibre />
        <Header nav={nav} />
        <Hero waitlist={<WaitlistForm note={note} />} />
        <Keynote />
        <Problem launchOnly={launchOnly} />
        <Metronome />
        <Demo />
        <Pledge launchOnly={launchOnly} />
        <Compare />
        <Closing trial={closingAction} />
        <Footer>
          {launchOnly && (
            <nav aria-label="Footer">
              <span>Privacy</span>
              <span>Terms</span>
              <span>Contact</span>
              {languageLink}
            </nav>
          )}
        </Footer>
      </div>
      <ComingSoonEffects />
    </>
  );

  return launchOnly ? (
    <LaunchPage>{content}</LaunchPage>
  ) : (
    <div className="tf-page" data-tempo-flow="">
      {content}
    </div>
  );
}
