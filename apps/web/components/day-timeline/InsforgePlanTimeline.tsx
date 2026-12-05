"use client";

import { useState } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { useInsforgeSession } from "@/lib/insforge/session";
import { useLiveRows } from "@/lib/insforge/use-live-rows";

type Block = {
  id: string;
  title: string;
  starts_at_ms: number;
  ends_at_ms: number;
  status: "planned" | "done" | "skipped";
  deleted_at: number | null;
};

export function InsforgePlanTimeline({ localDate }: { localDate: string }) {
  const session = useInsforgeSession();
  const { t } = useLocale();
  if (session.status !== "signedIn") {
    return <p role="status">{t(session.status === "loading" ? "timeline.insforge.loading" : "timeline.signedOut")}</p>;
  }
  return <ScheduledBlocks key={session.uid} uid={session.uid} localDate={localDate} />;
}

function ScheduledBlocks({ uid, localDate }: { uid: string; localDate: string }) {
  const { t, lang } = useLocale();
  const [failed, setFailed] = useState(false);
  const rows = useLiveRows<Block>({
    table: "time_blocks",
    uid,
    select: "id,title,starts_at_ms,ends_at_ms,status,deleted_at",
    filters: [["local_date", localDate]],
    order: { column: "start_minute" },
    onError: () => setFailed(true),
  });
  const blocks = rows?.filter((row) => row.deleted_at === null);
  const clock = new Intl.DateTimeFormat(lang, { hour: "numeric", minute: "2-digit" });
  return (
    <section aria-labelledby="plan-schedule-title">
      <h2 id="plan-schedule-title">{t("timeline.title")}</h2>
      <p>{t("timeline.insforge.readOnly")}</p>
      {!blocks ? (
        <p role="status">{t(failed ? "timeline.insforge.error" : "timeline.insforge.loading")}</p>
      ) : blocks.length === 0 ? (
        <p>{t("timeline.insforge.empty")}</p>
      ) : (
        <ol>
          {blocks.map((block) => (
            <li key={block.id}>
              <bdi>{clock.format(block.starts_at_ms)} – {clock.format(block.ends_at_ms)}</bdi>{" "}
              <bdi>{block.title}</bdi>{" "}
              {block.status === "done" && t("timeline.status.done")}
              {block.status === "skipped" && t("timeline.status.letGo")}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
