"use client";
// Room screens (contract P14): the agents in a room. Each shows a dot and a word for its status
// (the word carries the meaning; the dot is extra). Stop shows only while that agent works.
import { useId } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { RoomAgent } from "@/lib/server/ops/rooms-db";
import { STATUS_DOT, STATUS_WORD, statusOf } from "./mention";

export function AgentStatusBadge({ status }: { status: RoomAgent["status"] }) {
  const { t } = useLocale();
  const s = statusOf(status);
  return (
    <span
      className="tp-xs"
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
  agents: readonly RoomAgent[];
  /** Handles whose Stop request is on its way (the button waits). */
  stopping?: readonly string[];
  onStop: (handle: string) => void;
};

export function AgentStrip({ agents, stopping = [], onStop }: AgentStripProps) {
  const { t } = useLocale();
  const id = useId();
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
        <ul
          style={{
            listStyle: "none",
            margin: 0,
            padding: 0,
            display: "flex",
            flexWrap: "wrap",
            gap: "var(--tp-space-2, 8px)",
          }}
        >
          {agents.map((a) => (
            <li
              key={a.handle}
              data-handle={a.handle}
              className="tp-card"
              style={{
                display: "flex",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "var(--tp-space-2, 8px)",
                padding: "var(--tp-space-2, 8px) var(--tp-space-3, 12px)",
                minWidth: 0,
                maxWidth: "100%",
              }}
            >
              <span style={{ display: "grid", gap: 2, minWidth: 0 }}>
                <span className="tp-small" style={{ fontWeight: 600, overflowWrap: "anywhere" }}>
                  {a.display_name}
                </span>
                <span className="tp-xs tp-muted" dir="ltr" style={{ overflowWrap: "anywhere" }}>
                  @{a.handle}
                </span>
              </span>
              <AgentStatusBadge status={a.status} />
              {statusOf(a.status) === "working" ? (
                <button
                  type="button"
                  className="tp-btn tp-btn--sm"
                  data-action="stop"
                  aria-label={t("rooms.stopAgent").replace("{handle}", a.handle)}
                  disabled={stopping.includes(a.handle)}
                  onClick={() => onStop(a.handle)}
                >
                  {t("rooms.stop")}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
