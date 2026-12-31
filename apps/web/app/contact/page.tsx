import Link from "next/link";
import { Story, PublicSite, pageMeta } from "@/components/marketing-pages/PublicSite";
import { CONTACT_EMAIL } from "@/lib/contact";

export const metadata = pageMeta("Contact — Tempo Flow", "How to reach Amit with questions, feedback or trouble using Tempo Flow.");

export default function Contact() {
  return (
    <PublicSite>
      <Story label="Contact" title="Write to Amit.">
        <p>Tempo Flow is a planner and coach for adults with ADHD, autism or learning disabilities.</p>
        {CONTACT_EMAIL ? (
          <>
            <p>Have a question or an idea? If something went wrong, tell me which screen you were on and what you expected to happen.</p>
            <p>Please leave out passwords, sign-in codes and personal notes.</p>
            <a className="print-cta" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
          </>
        ) : (
          <>
            <p>Email contact is currently unavailable. You can still explore how Tempo works and where to use it.</p>
            <Link className="print-cta" href="/features">Explore features</Link>
            <Link href="/download">Where to use Tempo →</Link>
          </>
        )}
        <h2 style={{ marginTop: "1em" }}>Need help now?</h2>
        <p>For an emergency, call your local emergency number. In Israel, you can call these numbers.</p>
        <a href="tel:101">101 for an emergency</a>
        <a href="tel:1201">1201 for emotional support</a>
      </Story>
    </PublicSite>
  );
}
