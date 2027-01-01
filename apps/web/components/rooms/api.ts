// Room screens (contract P14): one POST helper for /api/rooms. The server picks the owner from the session.

import { checkRefusal, openPerson, personHeader } from "@/lib/insforge/flow/operations";

export type RoomsResult = Record<string, unknown>;

export async function roomsApi(input: Record<string, unknown>): Promise<RoomsResult> {
  const person = openPerson();
  const res = await fetch("/api/rooms", {
    method: "POST",
    headers: { "content-type": "application/json", "x-tempo-session": "1", ...personHeader(person) },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as RoomsResult;
  checkRefusal(res.status, person);
  if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : String(res.status));
  return data;
}
