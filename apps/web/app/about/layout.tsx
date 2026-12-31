import type { Metadata } from "next";
import type { ReactNode } from "react";
import { translate } from "@/lib/i18n";

const origin = "https://tempoflow.dev";
const picture = "/favicon.ico";
const title = translate("en", "ab.eyebrow");
const description = translate("en", "ab.lede");

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: `${origin}/about` },
  openGraph: {
    title,
    description,
    url: `${origin}/about`,
    images: [{ url: `${origin}${picture}` }],
  },
  twitter: {
    card: "summary",
    title,
    description,
    images: [`${origin}${picture}`],
  },
};

export default function AboutLayout({ children }: { children: ReactNode }) {
  return children;
}
