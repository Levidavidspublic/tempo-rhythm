import { decode, type Command } from "./book";

export async function request(cmd: Command, expectedUser: string) {
  const response = await fetch("/api/flow/play", {
    method: "POST",
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify({ ...cmd, expectedUser }),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(response.status === 403 ? "access" : "read");
  return decode(await response.json());
}
