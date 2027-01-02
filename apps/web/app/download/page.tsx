import Link from "next/link";
import { Story, PublicSite, pageMeta } from "@/components/marketing-pages/PublicSite";

export const metadata = pageMeta("Download — Tempo Flow", "Use Tempo Flow in a browser on your phone or computer. Check availability for phone, Windows, Mac and Linux.");

function downloadUrl(value: string | undefined, testFlight = false) {
  if (!value || !URL.canParse(value)) return null;
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.pathname === "/") return null;
  if (testFlight && (url.hostname !== "testflight.apple.com" || !/^\/join\/[^/]+$/.test(url.pathname))) return null;
  return url.href;
}

const downloads = [
  ["Android", downloadUrl(process.env.NEXT_PUBLIC_ANDROID_APK_URL), "Download APK"],
  ["iPhone", downloadUrl(process.env.NEXT_PUBLIC_TESTFLIGHT_URL, true), "Open TestFlight"],
  ["Windows", downloadUrl(process.env.NEXT_PUBLIC_WINDOWS_DOWNLOAD_URL), "Download"],
  ["Mac", downloadUrl(process.env.NEXT_PUBLIC_MAC_DOWNLOAD_URL), "Download"],
  ["Linux", downloadUrl(process.env.NEXT_PUBLIC_LINUX_DOWNLOAD_URL), "Download"],
] as const;

export default function Download() {
  return (
    <PublicSite>
      <Story label="Download" title="Open Tempo in your browser.">
        <p>Visit Tempo Flow on your phone or computer and sign in. There’s nothing to install.</p>
        <Link className="print-cta" href="/sign-in">Sign in on the web</Link>
        <Link href="/sign-up">Join the free beta →</Link>
        <dl>
          {downloads.map(([platform, href, label]) => (
            <div key={platform}>
              <dt>{platform}</dt>
              <dd>
                {platform === "iPhone" && <span>TestFlight by invitation for now</span>}
                {href ? (
                  <a href={href} aria-label={`${label} for ${platform}`}>{label}</a>
                ) : platform !== "iPhone" && "In testing"}
              </dd>
            </div>
          ))}
        </dl>
      </Story>
    </PublicSite>
  );
}
