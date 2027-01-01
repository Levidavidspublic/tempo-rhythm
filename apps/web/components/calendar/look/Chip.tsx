import { BriefcaseBusiness, Check, GraduationCap, HeartPulse, House, ListChecks, Lock, SkipForward } from "lucide-react";
import type { Item } from "@/lib/calendar/schedule";
import { type Kind, kindWords } from "@/lib/calendar/kinds";
import { splitPlace } from "@/lib/calendar/sentence";

export const signs = { work: BriefcaseBusiness, health: HeartPulse, home: House, learn: GraduationCap };
/** The sign beside a colour, so that nobody has to tell colours apart. */
export function KindSign({ kind, item }: { kind?: Kind; item?: Item }) {
  const Sign = item?.id.startsWith("feed:") ? Lock : item?.status === "done" ? Check : item?.status === "skipped" ? SkipForward : kind ? signs[kind] : item?.localDate ? ListChecks : undefined;
  return Sign ? <Sign className="cal-sign" aria-hidden="true" size={15} /> : null;
}
/** One event in one line: in a month, above the hours, in a list. */
export function Chip({ item, kind, note, onClick, ...props }: { item: Item; kind?: Kind; note?: string; onClick: () => void } & Omit<React.ComponentProps<"button">, "onClick">) {
  const { name, place } = splitPlace(item.title);
  return (
    <button type="button" className="cal-chip" data-event={item.id} data-kind={kind} data-fixed={item.id.startsWith("feed:") || undefined} data-done={item.status === "done" || item.status === "skipped" || undefined}
      aria-label={[name, note, place, kind && kindWords[kind], item.id.startsWith("feed:") && "read only"].filter(Boolean).join(", ")} {...props} onClick={onClick}>
      <KindSign kind={kind} item={item} /><bdi>{name}</bdi>
    </button>
  );
}
