import type { Metadata } from "next";
import { pricingWords } from "@/lib/pricing-words";
import { PricingDesignPreview } from "./PricingDesignPreview";

const origin = "https://tempoflow.dev";
const picture = "/favicon.ico";

export const metadata: Metadata = {
  title: pricingWords.metaTitle,
  description: pricingWords.metaDescription,
  alternates: { canonical: `${origin}/pricing` },
  openGraph: {
    title: pricingWords.metaTitle,
    description: pricingWords.metaDescription,
    url: `${origin}/pricing`,
    images: [{ url: `${origin}${picture}` }],
  },
  twitter: {
    card: "summary",
    title: pricingWords.metaTitle,
    description: pricingWords.metaDescription,
    images: [`${origin}${picture}`],
  },
};

export default function PricingPage() {
  return <PricingDesignPreview />;
}
