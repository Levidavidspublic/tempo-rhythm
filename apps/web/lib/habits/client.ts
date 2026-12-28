import { fail, failureCodes } from "../insforge/flow/contract";

export async function request<T>(op: string, input: Record<string, unknown> = {}): Promise<T> {
  const response = await fetch("/api/flow/habits", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-tempo-session": "1",
      "x-tempo-zone": Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
    body: JSON.stringify({ ...input, op }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result || typeof result !== "object")
    fail(failureCodes.find(code => result?.error === code) ?? "unavailable");
  return result as T;
}
