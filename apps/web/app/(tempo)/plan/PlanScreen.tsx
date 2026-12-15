"use client";

import Link from "next/link";
import { useState } from "react";
import { InsforgePlanTimeline } from "@/components/day-timeline/InsforgePlanTimeline";
import { DATA_BACKEND } from "@/lib/backend-flag";
import { DayTimeline, type DayTimelineBlock } from "@/components/day-timeline/DayTimeline";
import { useLocale } from "@/components/providers/LocaleProvider";
import { TimeBlockDialog } from "@/components/time-block-dialog/TimeBlockDialog";
import { toDateInputValue } from "@/lib/calendar/date-math";
import { useLocalDayBounds } from "@/lib/useLocalDayBounds";

type PlanDialog =
  | { kind: "closed" }
  | { kind: "create"; startMinute: number }
  | { kind: "edit"; block: DayTimelineBlock };

export function PlanScreen() {
  const { t } = useLocale();
  const bounds = useLocalDayBounds();
  const localDate = toDateInputValue(new Date(bounds.startMs));
  const [dialog, setDialog] = useState<PlanDialog>({ kind: "closed" });

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6" data-testid="plan-day">
      <h1 className="tp-sr-only">{t("nav.plan")}</h1>
      <nav aria-label={t("nav.plan")} className="mb-4 flex flex-wrap gap-3">
        <Link className="tp-btn tp-btn--secondary" href="/today">{t("nav.today")}</Link>
        <Link className="tp-btn tp-btn--ghost" href="/calendar">{t("nav.calendar")}</Link>
      </nav>
      {DATA_BACKEND === "insforge" ? (
        <InsforgePlanTimeline key={localDate} localDate={localDate} />
      ) : (
        <>
          <DayTimeline
            localDate={localDate}
            onCreateAt={(startMinute) => setDialog({ kind: "create", startMinute })}
            onSelectBlock={(block) => setDialog({ kind: "edit", block })}
          />
          <TimeBlockDialog
            block={dialog.kind === "edit" ? dialog.block : undefined}
            initialStartMinute={dialog.kind === "create" ? dialog.startMinute : undefined}
            localDate={localDate}
            onOpenChange={(open) => {
              if (!open) setDialog({ kind: "closed" });
            }}
            open={dialog.kind !== "closed"}
          />
        </>
      )}
    </div>
  );
}
