import { tempoWaveColors, tempoWaveColorsDark } from "@tempo/ui/theme";
import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { headers } from "next/headers";
import Script from "next/script";
import "./globals.css";
import "@/components/flow/glass/glass.css";
import { PageLook } from "@/components/flow/glass/PageLook";
import { frontPages } from "@/lib/front-look";
import { ComingSoonOnly } from "@/components/coming-soon/ComingSoonOnly";
import { LocaleProvider } from "@/components/providers/LocaleProvider";
import { AppProviders, BetaEntry } from "@/lib/insforge/beta-entry";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { DATA_BACKEND } from "@/lib/backend-flag";
import { betaPagesOpen, requestSurface } from "@/lib/surface";
import { themeInitScript } from "@/lib/theme-script";

// Keep appearance in the existing theme bootstrap. Each additional Next
// beforeInteractive script adds a timer turn before React can hydrate.
const initialLook = `try {
  const requested = new URLSearchParams(location.search).get("look");
  const front = new RegExp(${JSON.stringify(frontPages)}).test(location.pathname);
  const saved = requested === "glass" || requested === "paper" ? requested : front ? "paper" : localStorage.getItem("tempo.look");
  document.documentElement.dataset.look = saved === "paper" ? "paper" : "glass";
} catch {}`;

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
    { media: "(prefers-color-scheme: light)", color: tempoWaveColors.ground },
    { media: "(prefers-color-scheme: dark)", color: tempoWaveColorsDark.ground },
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
      <html lang="en" dir="ltr" data-backend={DATA_BACKEND} data-look="paper">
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
        data-look="glass"
        className={`${newsreader.variable} ${ibmPlexMono.variable}`}
        suppressHydrationWarning
      >
        <head>
          <Script
            id="tempo-theme-init"
            strategy="beforeInteractive"
            // biome-ignore lint/security/noDangerouslySetInnerHtml: pre-hydration theme script, locally generated, no user input
            dangerouslySetInnerHTML={{ __html: initialLook + themeInitScript() }}
          />
        </head>
        <body className="antialiased" suppressHydrationWarning>
          <PageLook />
          <ThemeProvider>
            <LocaleProvider>{content}</LocaleProvider>
          </ThemeProvider>
        </body>
      </html>
    );
  }

  if (surface === "invite-beta") {
    return documentWithProviders(
      <BetaEntry access={requestHeaders.get("x-tempo-beta-access") ?? "signed-out"} openPages={betaPagesOpen()}>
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
