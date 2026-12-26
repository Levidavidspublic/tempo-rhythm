// Ported from the design export (public-coming-soon.html). Markup is the export's, converted to JSX;
// colours are the export's tokens (--tp-*). Change the design in the export first, then here.
import type { ReactNode } from "react";
import { Mark } from "@/components/marketing-pages/Mark";

export function Header({ nav }: { nav: ReactNode }) {
  return (
    <header
      className="tf-navin"
      style={{
        position: "sticky",
        top: "12px",
        zIndex: "20",
        maxWidth: "1200px",
        margin: "12px auto 0",
        padding: "0 24px",
      }}
    >
      <div
        className="tf-glass tf-nav-bar"
        style={{
          background: "var(--tf-glass)",
          WebkitBackdropFilter: "blur(18px) saturate(150%)",
          backdropFilter: "blur(18px) saturate(150%)",
          border: "1px solid var(--tf-rim)",
          boxShadow:
            "inset 0 1px 0 var(--tf-gleam),0 24px 48px -24px var(--tf-cast),0 2px 6px -2px var(--tf-hair)",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <a
          href="#top"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "10px",
            minHeight: "44px",
            textDecoration: "none",
            color: "var(--tp-ink)",
          }}
        >
          <Mark size={30} label="Tempo Flow" />
          <span
            style={{
              fontFamily: "'Newsreader Opsz',Newsreader,serif",
              fontSize: "21px",
              fontWeight: "500",
            }}
          >
            Tempo Flow
          </span>
        </a>
        {nav}
      </div>
    </header>
  );
}
