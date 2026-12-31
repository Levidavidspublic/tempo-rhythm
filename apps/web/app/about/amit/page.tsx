import type { Metadata } from "next";
import { MarketingChrome } from "@/components/marketing-pages/MarketingChrome";
import { aboutAmitWords } from "@/lib/about-amit-words";

const origin = "https://tempoflow.dev";
const picture = "/favicon.ico";

export const metadata: Metadata = {
  title: aboutAmitWords.metaTitle,
  description: aboutAmitWords.metaDescription,
  alternates: { canonical: `${origin}/about/amit` },
  openGraph: {
    title: aboutAmitWords.metaTitle,
    description: aboutAmitWords.metaDescription,
    url: `${origin}/about/amit`,
    images: [{ url: `${origin}${picture}` }],
  },
  twitter: {
    card: "summary",
    title: aboutAmitWords.metaTitle,
    description: aboutAmitWords.metaDescription,
    images: [`${origin}${picture}`],
  },
};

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
      <section className="ab-block">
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
