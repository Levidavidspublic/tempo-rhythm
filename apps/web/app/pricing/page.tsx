import type { Metadata } from "next";
import { pricingWords } from "@/lib/pricing-words";
import { publicPageMetadata } from "@/lib/public-metadata";
import { PricingDesignPreview } from "./PricingDesignPreview";

export const metadata: Metadata = publicPageMetadata({
  title: pricingWords.metaTitle,
  description: pricingWords.metaDescription,
  path: "/pricing",
});

export default function PricingPage() {
  return <PricingDesignPreview />;
}
