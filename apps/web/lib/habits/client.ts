import { fail, failureCodes } from "../insforge/flow/contract";
import { checkRefusal, openPerson, personHeader } from "../insforge/flow/operations";

export async function request<T>(op: string, input: Record<string, unknown> = {}): Promise<T> {
  const person = openPerson();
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
  if (result?.error === "session") checkRefusal(response.status, person);
  if (!response.ok || !result || typeof result !== "object")
    fail(failureCodes.find(code => result?.error === code) ?? "unavailable");
  return result as T;
}
