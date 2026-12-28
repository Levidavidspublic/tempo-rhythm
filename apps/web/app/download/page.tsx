import Link from "next/link";
import { Story, PublicSite, pageMeta } from "@/components/marketing-pages/PublicSite";

export const metadata = pageMeta("Download — Tempo Flow", "Use Tempo Flow in a browser on your phone or computer. Check availability for phone, Windows, Mac and Linux.");

export default function Download() {
  return (
    <PublicSite>
      <Story label="Download" title="Open Tempo in your browser.">
        <p>Visit Tempo Flow on your phone or computer and sign in. There’s nothing to install.</p>
        <Link className="print-cta" href="/sign-in">Sign in on the web</Link>
        <Link href="/sign-up">Join the free beta →</Link>
        <dl>{["Phone app", "Windows", "Mac", "Linux"].map(platform =>
          <div key={platform}><dt>{platform}</dt><dd>In testing</dd></div>
        )}</dl>
      </Story>
    </PublicSite>
  );
}
