import type { Metadata } from "next";
import { MarketingChrome } from "@/components/marketing-pages/MarketingChrome";
import { aboutAmitWords } from "@/lib/about-amit-words";
import { publicPageMetadata } from "@/lib/public-metadata";

export const metadata: Metadata = publicPageMetadata({
  title: aboutAmitWords.metaTitle,
  description: aboutAmitWords.metaDescription,
  path: "/about/amit",
});

export default function AmitPage() {
  return (
    <MarketingChrome
      current="about-amit"
      mainClassName="ab-main"
      offline={{
        title: aboutAmitWords.offlineTitle,
        body: aboutAmitWords.offlineBody,
        className: "ab-offline",
      }}
    >
      <section className="ab-block" aria-labelledby="ab-title">
        <h1 className="tp-sr-only" id="ab-title">
          {aboutAmitWords.heading}
        </h1>
        <div className="ab-prose">
          <p>{aboutAmitWords.p1}</p>
          <p>
            {aboutAmitWords.p2Before}
            <a href={aboutAmitWords.paperHref} target="_blank" rel="noopener noreferrer">
              {aboutAmitWords.paper}
            </a>
            {aboutAmitWords.p2After}
          </p>
          <p>{aboutAmitWords.p3}</p>
        </div>
      </section>
    </MarketingChrome>
  );
}
