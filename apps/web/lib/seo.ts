import type { Metadata } from "next";
import { getLandingCopy } from "./landing-copy";

const name = "Tempo Flow";
const title = getLandingCopy("en").meta.title;
const description =
  "A planner and coach for adults with ADHD, autism or learning disabilities. Get one next step and plan the day around your energy.";

export const launchUrl = "https://tempoflow.dev/";
export const launchLanguages = {
  en: launchUrl,
  he: `${launchUrl}?lang=he`,
  "x-default": launchUrl,
};

export const launchMetadata = {
  metadataBase: new URL(launchUrl),
  title,
  description,
  alternates: { canonical: launchUrl, languages: launchLanguages },
  openGraph: {
    type: "website",
    siteName: name,
    title,
    description,
    url: launchUrl,
    locale: "en_US",
    alternateLocale: "he_IL",
  },
  twitter: { card: "summary", title, description },
} satisfies Metadata;

const publisher = { "@id": `${launchUrl}#organization` };

export const launchJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", ...publisher, name, url: launchUrl },
    {
      "@type": "WebSite",
      "@id": `${launchUrl}#website`,
      name,
      url: launchUrl,
      inLanguage: ["en", "he"],
      publisher,
    },
    {
      "@type": "SoftwareApplication",
      "@id": `${launchUrl}#app`,
      name,
      url: launchUrl,
      description,
      applicationCategory: "ProductivityApplication",
      operatingSystem: "Web",
      publisher,
    },
  ],
};
