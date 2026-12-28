// Room screens (contract P14): one POST helper for /api/rooms. The server picks the owner from the session.

export type RoomsResult = Record<string, unknown>;

export async function roomsApi(input: Record<string, unknown>): Promise<RoomsResult> {
  const res = await fetch("/api/rooms", {
    method: "POST",
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as RoomsResult;
  if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : String(res.status));
  return data;
}
