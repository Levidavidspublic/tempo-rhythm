"use client";

import { useState } from "react";
import { Help, useHelpGate } from "../../coach-crisis/Help";
import { useFlow } from "../../flow/ui";
import { studyCards } from "../../../lib/parts/games/study";
import Games from "./Games";

export default function StudyGames() {
  const { rows, create, update, go, client, uid } = useFlow();
  const gate = useHelpGate();
  const [cards] = useState(() => studyCards(rows.flow_items.filter(row => row.kind === "card").map(row => ({
    id: row._id, front: row.title, back: row.body, review: !row.enabled,
  })), {
    add: card => create("flow_items", {
      kind: "card", title: card.front, body: card.back, enabled: false,
    }),
    mark: (id, review) => update("flow_items", id, { enabled: !review }),
    async remove(id, example) {
      // Another tab may have turned the example into a personal card.
      const current = (await client.list(uid, "flow_items")).find(row => row._id === id);
      if (!current || current.kind !== "card" || current.enabled ||
          current.title !== example.front || current.body !== example.back) {
        throw new Error("Card changed");
      }
      // Straight to the store, without the workspace's own Undo: that one would bring the card back behind this
      // deck's back, and practicing again would then add it twice. "Practice again" is the way back here.
      await client.archive(uid, "flow_items", id, false);
    },
  }));
  // One Help panel covers the current deck. Only dismiss matching ambiguous text.
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const warnings = cards.items.map(card => gate.read(card.back, [], card.front));
  const warning = warnings.find(w => w && !w.hint) ??
    warnings.find(w => w?.hint && !dismissed.has(w.key));
  function closeHints() {
    setDismissed(new Set(warnings.flatMap(w => w?.hint ? [w.key] : [])));
  }
  if (warning) return (
    <Help hint={warning.hint} close={warning.hint ? closeHints : undefined}>
      <button type="button" className="tp-btn" onClick={() => go("study")}>Back to Study</button>
    </Help>
  );
  return <Games cards={cards} leave={() => go("study")}/>;
}
