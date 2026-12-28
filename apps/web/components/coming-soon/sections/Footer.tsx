// Ported from the design export (public-coming-soon.html). Markup is the export's, converted to JSX;
// colours are the export's tokens (--tp-*). Change the design in the export first, then here.
import type { ReactNode } from "react";
import { Mark } from "@/components/marketing-pages/Mark";

export function Footer({ children }: { children?: ReactNode }) {
  return (
    <footer
      className="tf-reveal"
      style={{
        maxWidth: "1200px",
        margin: "0 auto",
        padding: "32px 24px 48px",
        display: "flex",
        flexWrap: "wrap",
        gap: "16px 32px",
        alignItems: "center",
        justifyContent: "space-between",
        fontSize: "15px",
        color: "var(--tp-ink-muted)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
        <Mark size={30} label="Tempo Flow" />
        <span>Tempo Flow · Find your rhythm.</span>
      </div>
      <p style={{ margin: "0", maxWidth: "52ch" }}>
        Tempo is a coach, not a therapist. If you're in crisis, contact your local emergency line.
      </p>
      {children}
    </footer>
  );
}
