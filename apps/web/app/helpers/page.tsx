import { pageMeta, PublicSite } from "@/components/marketing-pages/PublicSite";
import { Helpers } from "@/components/parts/welcome/Welcome";

export const metadata = pageMeta(
  "For helpers and researchers — Tempo Flow",
  "What Tempo does, where its limits are and what it keeps."
);

export default function HelpersPage() {
  return (
    <PublicSite>
      <article className="print-wrap" style={{ maxWidth: "44ch", paddingBlock: "3em" }}>
        <Helpers standalone />
      </article>
    </PublicSite>
  );
}
