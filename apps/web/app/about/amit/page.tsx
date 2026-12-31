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
      current="about"
      mainClassName="ab-main"
      offline={{
        title: aboutAmitWords.title,
        body: aboutAmitWords.gladYouAreHere,
        className: "ab-offline",
      }}
    >
      <section className="tp-hero" data-component="Hero" aria-labelledby="amit-title">
        <span className="tp-eyebrow">{aboutAmitWords.label}</span>
        <h1 className="tp-hero__title" id="amit-title">
          {aboutAmitWords.title}
        </h1>
      </section>
      <section className="ab-block">
        <div className="ab-prose">
          <p>{aboutAmitWords.liveInIsrael}</p>
          <p>{aboutAmitWords.adhdDyslexia}</p>
          <p>{aboutAmitWords.startedForOwnBrain}</p>
          <p>{aboutAmitWords.gladYouAreHere}</p>
        </div>
      </section>
    </MarketingChrome>
  );
}
