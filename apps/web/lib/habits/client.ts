import { fail, failureCodes } from "../insforge/flow/contract";
import { checkRefusal, openPerson, personHeader, stillOpen } from "../insforge/flow/operations";

export async function request<T>(op: string, input: Record<string, unknown> = {}, person = openPerson()): Promise<T> {
  stillOpen(person);
  const response = await fetch("/api/flow/habits", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-tempo-session": "1",
      "x-tempo-zone": Intl.DateTimeFormat().resolvedOptions().timeZone,
      ...personHeader(person),
    },
    body: JSON.stringify({ ...input, op }),
  });
  const result = await response.json().catch(() => null);
  if (result?.error === "session") checkRefusal(response.status, person, result.help);
  if (!response.ok || !result || typeof result !== "object")
    fail(failureCodes.find(code => result?.error === code) ?? "unavailable");
  return result as T;
}
