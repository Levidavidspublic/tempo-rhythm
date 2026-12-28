import Link from "next/link";
import { Story, PublicSite, pageMeta } from "@/components/marketing-pages/PublicSite";

export const metadata = pageMeta("Meet Amit Levin — Tempo Flow", "A note from Amit Levin about why he started building Tempo Flow.");

export default function Amit() {
  return (
    <PublicSite>
      <Story label="A note from the founder" title="Hi, I’m Amit Levin.">
        <p>I live in Israel, and I build Tempo Flow on my own.</p>
        <p>I have ADHD and dyslexia. I talk about both openly.</p>
        <p>Tempo started as a tool for my own brain. I wanted a planner that made it easier to start, especially when even looking at the list felt like a lot.</p>
        <p>I’m glad you’re here.</p>
        <Link className="print-cta" href="/contact">Contact me</Link>
      </Story>
    </PublicSite>
  );
}
