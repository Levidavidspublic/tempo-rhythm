"use client";
import { answerContent } from "@/components/chat/answer";
import { lazy, Suspense } from "react";
import type { ChatArtifact } from "@/lib/openui/chat-artifact";

/** The words that were saved with the answer. */
function SavedText({ artifact }: { artifact: ChatArtifact }) {
  return (
    <section className="tp-chat-artifact" data-component="ChatArtifact" data-renderer="text">
      <p dir="auto" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
        {answerContent(artifact.fallback)}
      </p>
    </section>
  );
}

// The drawing library is large, and most answers have no card. It comes with the first one that has.
// When it cannot be loaded the words stay.
const Drawn = lazy(() =>
  import("./ChatArtifact").then((m) => ({ default: m.ChatArtifactView })).catch(() => ({ default: SavedText }))
);

export function LazyArtifact({ artifact }: { artifact: ChatArtifact }) {
  return (
    <Suspense fallback={<SavedText artifact={artifact} />}>
      <Drawn artifact={artifact} />
    </Suspense>
  );
}
