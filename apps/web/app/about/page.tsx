import { MarketingChrome } from "@/components/marketing-pages/MarketingChrome";
import { aboutWords } from "@/lib/about-words";

export default function Page() {
  return (
    <MarketingChrome
      current="about"
      mainClassName="ab-main"
      offline={{
        title: aboutWords.offlineTitle,
        body: aboutWords.offlineBody,
        className: "ab-offline",
      }}
    >
      <section className="ab-block" aria-labelledby="ab-title">
        <h1 className="tp-sr-only" id="ab-title">
          {aboutWords.heading}
        </h1>
        <div className="ab-prose">
          <p>{aboutWords.p1}</p>
          <p>{aboutWords.p2}</p>
        </div>
      </section>
    </MarketingChrome>
  );
}
