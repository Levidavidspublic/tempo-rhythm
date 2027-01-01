"use client";
// Source chips under an answer (contract P09). Only sources the answer cites are shown.
// Layout follows the chat references in the universal chat spec; the look is Tempo's own classes.
import { Row, Rows } from "../look";
import { useNewLook } from "../look/mark";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { SourceChip, SourceItemKind } from "@/lib/sources/search";

const KIND_KEY: Record<
  SourceItemKind,
  "uc.sourceFile" | "uc.sourceLink" | "uc.sourceChat" | "uc.sourceKnowledge"
> = {
  file: "uc.sourceFile",
  link: "uc.sourceLink",
  chat: "uc.sourceChat",
  knowledge: "uc.sourceKnowledge",
};

export function SourceChips({ sources }: { sources: readonly SourceChip[] }) {
  const { t } = useLocale();
  const fresh = useNewLook();
  if (sources.length === 0) return null;
  if (fresh) {
    const unique = new Map(sources.map(source => [source.kind + ":" + source.id, source]));
    return <Rows data-component="SourceChips" aria-label={t("uc.sources")}>
      {[...unique.values()].map(source => <Row key={source.ref} data-kind={source.kind} data-ref={source.ref}
        title={source.name || t("uc.sourceNoName")} note={t(KIND_KEY[source.kind])} />)}
    </Rows>;
  }
  return (
    <ul
      className="tp-source-chips"
      data-component="SourceChips"
      aria-label={t("uc.sources")}
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: "var(--tp-space-2, 8px)",
        listStyle: "none",
        margin: "var(--tp-space-2, 8px) 0 0",
        padding: 0,
      }}
    >
      {sources.map((source) => (
        <li
          key={source.ref}
          className="tp-chip"
          data-kind={source.kind}
          data-ref={source.ref}
          style={{ maxWidth: "100%", minWidth: 0, whiteSpace: "normal" }}
        >
          <span className="tp-muted">{source.ref.slice(1)} · </span>
          <span dir="auto" style={{ overflowWrap: "anywhere" }}>
            {source.name || t("uc.sourceNoName")}
          </span>
          <span className="tp-muted"> · {t(KIND_KEY[source.kind])}</span>
        </li>
      ))}
    </ul>
  );
}
