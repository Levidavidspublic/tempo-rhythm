"use client";

import { useState } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { useInsforgeSession } from "@/lib/insforge/session";
import { useLiveRows } from "@/lib/insforge/use-live-rows";
import { type EditableBlock, InsforgeBlockControls } from "./InsforgeBlockControls";

type Block = EditableBlock & {
  starts_at_ms: number;
  ends_at_ms: number;
  deleted_at: number | null;
};

export function InsforgePlanTimeline({ localDate }: { localDate: string }) {
  const session = useInsforgeSession();
  const { t } = useLocale();
  if (session.status !== "signedIn") {
    return <output>{t(session.status === "loading" ? "timeline.insforge.loading" : "timeline.signedOut")}</output>;
  }
  return <ScheduledBlocks key={session.uid} uid={session.uid} localDate={localDate} />;
}

function ScheduledBlocks({ uid, localDate }: { uid: string; localDate: string }) {
  const { t, lang } = useLocale();
  const [failure, setFailure] = useState<{ snapshot: Block[] | undefined }>();
  const rows: Block[] | undefined = useLiveRows<Block>({
    table: "time_blocks",
    uid,
    select: "id,title,starts_at_ms,ends_at_ms,start_minute,duration_minutes,kind,status,updated_at,deleted_at",
    filters: [["local_date", localDate]],
    order: { column: "start_minute" },
    onError: () => setFailure({ snapshot: rows }),
  });
  const blocks = rows?.filter((row) => row.deleted_at === null);
  const failed = failure !== undefined && failure.snapshot === rows;
  const clock = new Intl.DateTimeFormat(lang, { hour: "numeric", minute: "2-digit" });
  return (
    <section aria-labelledby="plan-schedule-title">
      <h2 id="plan-schedule-title">{t("timeline.title")}</h2>
      <p>{t("timeline.insforge.calendarPending")}</p>
      <InsforgeBlockControls localDate={localDate} />
      {failed && <output>{t("timeline.insforge.error")}</output>}
      {!blocks && !failed && <output>{t("timeline.insforge.loading")}</output>}
      {blocks?.length === 0 && !failed && (
        <p>{t("timeline.insforge.empty")}</p>
      )}
      {blocks && blocks.length > 0 && (
        <ol>
          {blocks.map((block) => (
            <li key={block.id}>
              <bdi>{clock.format(block.starts_at_ms)} – {clock.format(block.ends_at_ms)}</bdi>{" "}
              <bdi>{block.title}</bdi>{" "}
              {block.status === "done" && t("timeline.status.done")}
              {block.status === "skipped" && t("timeline.status.letGo")}
              <InsforgeBlockControls localDate={localDate} block={block} />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
