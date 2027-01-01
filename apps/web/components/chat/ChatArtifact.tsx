"use client";
import { Expandable } from "../flow/glass/CoachTools";
// A saved OpenUI artifact under a chat answer (contract P11). Drawn with the chat library when the
// program reads cleanly; otherwise (or if drawing throws) the fallback text is shown instead.
import { Renderer } from "@openuidev/react-lang";
import { Component, type ReactNode, useMemo, useState } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { ChatArtifact } from "@/lib/openui/chat-artifact";
import { artifactDrawable, chatOpenUiLibrary } from "./openui/ChatOpenUiLibrary";

class DrawBoundary extends Component<
  { onError: () => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function ChatArtifactView({ artifact }: { artifact: ChatArtifact }) {
  const { t } = useLocale();
  const drawable = useMemo(() => artifactDrawable(artifact.program), [artifact.program]);
  const [broken, setBroken] = useState(false);
  const draw = drawable && !broken;
  return (
    <section
      className="tp-chat-artifact"
      data-component="ChatArtifact"
      data-renderer={draw ? "openui" : "fallback"}
      aria-label={t("uc.artifact")}
      style={{ marginTop: "var(--tp-space-2, 8px)", maxWidth: "100%", minWidth: 0 }}
    >
      <Expandable title={t("uc.artifact")}>
      {draw ? (
        <DrawBoundary onError={() => setBroken(true)}>
          <Renderer
            response={artifact.program}
            library={chatOpenUiLibrary}
            onError={(errors) => {
              if (errors.length > 0) setBroken(true);
            }}
          />
        </DrawBoundary>
      ) : (
        <>
          <p className="tp-small tp-muted">{t("uc.artifactFallback")}</p>
          {artifact.fallback ? (
            <p dir="auto" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
              {artifact.fallback}
            </p>
          ) : null}
        </>
      )}
      </Expandable>
    </section>
  );
}
