import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { headers } from "next/headers";
import Script from "next/script";
import "./globals.css";
import { ComingSoonOnly } from "@/components/coming-soon/ComingSoonOnly";
import { LocaleProvider } from "@/components/providers/LocaleProvider";
import { ApprovalGate } from "@/components/approval/ApprovalGate";
import { InsforgeToday } from "@/components/today/InsforgeToday";
import { AppProviders, BetaEntry } from "@/lib/insforge/beta-entry";
import { InsforgeSessionProvider } from "@/lib/insforge/session";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { DATA_BACKEND } from "@/lib/backend-flag";
import { requestSurface } from "@/lib/surface";
import { themeInitScript } from "@/lib/theme-script";

const newsreader = localFont({
  src: "../fonts/newsreader/Newsreader-latin.woff2",
  weight: "400 700",
  style: "normal",
  variable: "--font-newsreader",
  display: "swap",
  adjustFontFallback: "Times New Roman",
});

const ibmPlexMono = localFont({
  src: [
    {
      path: "../fonts/ibm-plex-mono/IBMPlexMono-latin-400.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../fonts/ibm-plex-mono/IBMPlexMono-latin-500.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "../fonts/ibm-plex-mono/IBMPlexMono-latin-600.woff2",
      weight: "600",
      style: "normal",
    },
  ],
  variable: "--font-ibm-mono",
  display: "swap",
  adjustFontFallback: "Arial",
});

export const metadata: Metadata = {
  title: "Tempo Flow — your brain's operating system",
  description: "An overwhelm-first AI daily planner for ADHD, autistic, and neurodivergent brains.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F3EEE4" },
    { media: "(prefers-color-scheme: dark)", color: "#161412" },
  ],
};

/** Root layout. On the coming-soon surface it renders a bare document with no app providers. */
export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Coming-soon surface (live): one public page. No sign-in, no backend client, no theme script.
  const requestHeaders = await headers();
  const surface = requestSurface(requestHeaders);
  if (surface === "coming-soon" || surface === "launch-only") {
    return (
      <html lang="en" dir="ltr" data-backend={DATA_BACKEND}>
        <body data-tempo-flow="" style={{ margin: 0, background: "var(--tp-ground)" }}>
          {/* App pages need the providers below. Without this guard they throw when the build prerenders them. */}
          <ComingSoonOnly>{children}</ComingSoonOnly>
        </body>
      </html>
    );
  }

  function documentWithProviders(content: React.ReactNode) {
    return (
      <html
        lang="en"
        dir="ltr"
        data-backend={DATA_BACKEND}
        className={`${newsreader.variable} ${ibmPlexMono.variable}`}
        suppressHydrationWarning
      >
        <head>
          <Script
            id="tempo-theme-init"
            strategy="beforeInteractive"
            // biome-ignore lint/security/noDangerouslySetInnerHtml: pre-hydration theme script, locally generated, no user input
            dangerouslySetInnerHTML={{ __html: themeInitScript() }}
          />
        </head>
        <body className="antialiased" suppressHydrationWarning>
          <ThemeProvider>
            <LocaleProvider>{content}</LocaleProvider>
          </ThemeProvider>
        </body>
      </html>
    );
  }

  if (surface === "invite-beta") {
    return documentWithProviders(
      <BetaEntry
        access={requestHeaders.get("x-tempo-beta-access") ?? "signed-out"}
        today={
          <InsforgeSessionProvider>
            <ApprovalGate>
              {/* Today still links to the Convex-only Notes page. Keep it out of beta navigation. */}
              <div className="tp-app__main [&_a[href='/notes']]:hidden">
                <InsforgeToday />
                <a className="tp-btn" href="/sign-in">
                  Account
                </a>
              </div>
            </ApprovalGate>
          </InsforgeSessionProvider>
        }
      >
        {children}
      </BetaEntry>
    );
  }

  // The shared Providers module constructs a Convex client when it is imported.
  const { ConvexAuthNextjsServerProvider } = await import("@convex-dev/auth/nextjs/server");
  return (
    <ConvexAuthNextjsServerProvider>
      {documentWithProviders(<AppProviders>{children}</AppProviders>)}
    </ConvexAuthNextjsServerProvider>
  );
}
