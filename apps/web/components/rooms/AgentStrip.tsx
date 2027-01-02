"use client";
// Room screens (contract P14): the agents in a room. Each shows a dot and a word for its status
// (the word carries the meaning; the dot is extra). Stop shows only while that agent works.
import { ItemGroup, Item } from "@/components/ui/item";
import { RoomFace } from "./RoomFace";
import { useId, useState } from "react";
import { Button } from "@/components/flow/ui";
import { AddAgent, AgentEditor } from "./AgentSetup";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { RoomAgent } from "@/lib/server/ops/rooms-db";
import { STATUS_DOT, STATUS_WORD, statusOf } from "./mention";

export function AgentStatusBadge({ status }: { status: RoomAgent["status"] }) {
  const { t } = useLocale();
  const s = statusOf(status);
  return (
    <span
      className="quiet text-sm"
      data-component="AgentStatus"
      data-status={s}
      style={{ display: "inline-flex", alignItems: "center", gap: "var(--tp-space-1, 4px)" }}
    >
      <span className={STATUS_DOT[s]} aria-hidden="true" />
      <span>{t(STATUS_WORD[s])}</span>
    </span>
  );
}

export type AgentStripProps = {
  roomId?: string;
  onSaved?: () => void;
  agents: readonly RoomAgent[];
  /** Handles whose Stop request is on its way (the button waits). */
  stopping?: readonly string[];
  /** Handles whose last Stop request did not go through. Their Stop button stays. */
  stopFailed?: readonly string[];
  onStop: (handle: string) => void;
};

export function AgentStrip({ roomId, agents, stopping = [], stopFailed = [], onStop, onSaved }: AgentStripProps) {
  const { t } = useLocale();
  const id = useId();
  // A new object for each opening. A save that ends late closes only the opening it came from.
  const [editing, setEditing] = useState<{ handle: string } | null>(null);
  return (
    <section aria-labelledby={`${id}-agents`} data-component="AgentStrip" style={{ minWidth: 0 }}>
      <h2 id={`${id}-agents`} className="tp-small" style={{ margin: "0 0 var(--tp-space-2, 8px)" }}>
        {t("rooms.agents")}
      </h2>
      {agents.length === 0 ? (
        <p className="tp-small tp-muted" style={{ margin: 0 }}>
          {t("rooms.noAgents")}
        </p>
      ) : (
        <ItemGroup>
          {agents.map((a) => (
            <Item role="listitem" key={a.handle} data-handle={a.handle} className="room-member">
              <RoomFace handle={a.handle} />
              <span className="room-identity">
                <span className="tp-small" style={{ fontWeight: 600, overflowWrap: "anywhere" }}>
                  {a.display_name}
                </span>
                <span className="quiet text-sm" dir="ltr" style={{ overflowWrap: "anywhere" }}>
                  @{a.handle}
                </span>
                <span className="quiet text-sm">{a.role || "No role yet"}</span>
              </span>
              <AgentStatusBadge status={a.status} />
              {statusOf(a.status) === "working" ? (
                <Button
                  type="button"
                  data-action="stop"
                  aria-label={t("rooms.stopAgent").replace("{handle}", a.handle)}
                  disabled={stopping.includes(a.handle)}
                  onClick={() => onStop(a.handle)}
                >
                  {t("rooms.stop")}
                </Button>
              ) : null}
              {stopFailed.includes(a.handle) && statusOf(a.status) === "working" && (
                <span role="alert" className="text-sm">
                  {t("rooms.stopError").replace("{handle}", a.handle)}
                </span>
              )}
              {onSaved && (
                <Button
                  className="text"
                  aria-expanded={editing?.handle === a.handle}
                  aria-label={`Set up @${a.handle}`}
                  onClick={() => setEditing(editing?.handle === a.handle ? null : { handle: a.handle })}
                >
                  Set up
                </Button>
              )}
              {editing?.handle === a.handle && (
                <AgentEditor
                  roomId={a.room_id}
                  handle={a.handle}
                  onClose={(saved) => {
                    setEditing((open) => (open === editing ? null : open));
                    if (saved) onSaved?.();
                  }}
                />
              )}
            </Item>
          ))}
        </ItemGroup>
      )}
      {roomId && onSaved && (
        <AddAgent
          roomId={roomId}
          handles={agents.map((a) => a.handle)}
          onAdded={(handle) => {
            setEditing((open) => open ?? { handle });
            onSaved();
          }}
        />
      )}
    </section>
  );
}
