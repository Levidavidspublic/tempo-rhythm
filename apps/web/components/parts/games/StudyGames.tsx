"use client";

import { useState } from "react";
import { Help, useHelpGate } from "../../coach-crisis/Help";
import { useFlow } from "../../flow/ui";
import { studyCards } from "../../../lib/parts/games/study";
import Games from "./Games";

export default function StudyGames() {
  const { rows, create, update, remove, go } = useFlow();
  const gate = useHelpGate();
  const [cards] = useState(() => studyCards(rows.flow_items.filter(row => row.kind === "card").map(row => ({
    id: row._id, front: row.title, back: row.body, review: !row.enabled,
  })), {
    add: card => create("flow_items", {
      kind: "card", title: card.front, body: card.back, enabled: false,
    }),
    mark: (id, review) => update("flow_items", id, { enabled: !review }),
    remove: id => remove("flow_items", id),
  }));
  const warnings = cards.items.map(card => gate.read(card.back, [], card.front));
  const warning = warnings.find(w => w && !w.hint) ?? warnings.find(Boolean);
  if (warning) return <Help hint={warning.hint} close={warning.hint ? () => gate.close(warning) : undefined}/>;
  return <Games cards={cards} leave={() => go("study")}/>;
}
