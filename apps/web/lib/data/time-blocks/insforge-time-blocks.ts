export type TimeBlockDetails = {
  title: string;
  kind: "focus" | "task" | "habit" | "break" | "other";
  startMinute: number;
  durationMinutes: number;
  startsAtMs: number;
  endsAtMs: number;
};

export type TimeBlockAction =
  | ({ action: "create"; id: string; localDate: string; taskId?: string; habitId?: string } & TimeBlockDetails)
  | ({ action: "edit"; id: string; version: number } & TimeBlockDetails)
  | { action: "status"; id: string; version: number; status: "planned" | "done" | "skipped" }
  | { action: "remove"; id: string; version: number };

type Rpc = (name: string, args: Record<string, string | number>) => PromiseLike<{ data: unknown; error: unknown }>;

/** The same create intent keeps its UUID across transport retries. */
export async function writeTimeBlock(rpc: Rpc, intent: TimeBlockAction): Promise<string> {
  const id = intent.id.toLowerCase();
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) {
    throw new Error("Invalid time block ID");
  }
  const args: Record<string, string | number> = { p_action: intent.action, p_id: id };
  if (intent.action === "create" || intent.action === "edit") {
    Object.assign(args, {
      p_title: intent.title, p_kind: intent.kind, p_start_minute: intent.startMinute,
      p_duration_minutes: intent.durationMinutes, p_starts_at_ms: intent.startsAtMs, p_ends_at_ms: intent.endsAtMs,
    });
  }
  if (intent.action === "create") {
    args.p_local_date = intent.localDate;
    if (intent.taskId) args.p_task_id = intent.taskId;
    if (intent.habitId) args.p_habit_id = intent.habitId;
  } else {
    args.p_expected_updated_at = intent.version;
    if (intent.action === "status") args.p_status = intent.status;
  }
  const { data, error } = await rpc("write_time_block", args);
  if (error || data !== id) throw new Error("Time block write was not confirmed");
  return id;
}
