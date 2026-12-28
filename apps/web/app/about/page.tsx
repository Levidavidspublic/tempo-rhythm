import Link from "next/link";
import { Story, PublicSite, pageMeta } from "@/components/marketing-pages/PublicSite";

export const metadata = pageMeta("About Tempo Flow", "Why Tempo Flow puts a small first step at the center of your day.");

export default function About() {
  return (
    <PublicSite>
      <Story label="About Tempo Flow" title="A planner for hard starts.">
        <p>Tempo Flow is a planner and coach for adults with ADHD, autism or learning disabilities.</p>
        <p>Sometimes you know exactly what needs doing. Getting started is the hard part. That’s why Today puts one task up front, with a small step you can take right away.</p>
        <p>The rest of your list stays in Tasks. You can come back to it when you’re ready.</p>
        <Link className="print-cta" href="/features">Explore the features</Link>
        <Link href="/about/amit">Meet Amit, the person behind Tempo →</Link>
      </Story>
    </PublicSite>
  );
}
