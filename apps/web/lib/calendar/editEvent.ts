import getInsforgeClient from "../insforge/client";
import { fail, type Fields } from "../insforge/flow/contract";

// The generic update has no version predicate. Apply the editor's version
// in the same RLS-protected UPDATE as the new fields.
export async function editEvent(
  uid: string,
  id: string,
  version: number,
  fields: Fields["calendar_events"]
) {
  const sdk = getInsforgeClient();
  if (!sdk) return fail("session");
  if (
    !fields.title.trim() ||
    (fields.startDate && (!fields.endDate || fields.endDate <= fields.startDate)) ||
    (fields.startsAtMs != null && fields.endsAtMs != null && fields.endsAtMs <= fields.startsAtMs)
  )
    return fail("validation");
  const { data, error, status } = await sdk.database
    .from("calendar_events")
    .update({
      title: fields.title,
      starts_at_ms: fields.startsAtMs,
      ends_at_ms: fields.endsAtMs,
      start_date: fields.startDate,
      end_date: fields.endDate,
      updated_at: Math.max(Date.now(), version + 1),
    })
    .eq("user_id", uid)
    .eq("id", id)
    .eq("updated_at", version)
    .is("deleted_at", null)
    .select("id,user_id");
  if (status === 400 || status === 422) return fail("validation");
  if (error || !data) return fail("unconfirmed");
  if (!data.length) return fail("stale");
  if (data.length !== 1 || data[0].id !== id || data[0].user_id !== uid) return fail("unconfirmed");
}
