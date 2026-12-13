import { createContext } from "react";

export type Benefit = "included" | "absent" | "unavailable";
export const ComplimentaryContext = createContext<Benefit | "pending">("absent");

type Result = { data: unknown; error: unknown };

/** Only the database decides membership. A missing or stale session gives no grant. */
export async function readBenefit(
  userId: string,
  currentUser: () => Promise<string | undefined>,
  lookup: () => PromiseLike<Result>
): Promise<Benefit> {
  try {
    if (!userId || (await currentUser()) !== userId) return "absent";
    const { data, error } = await lookup();
    if (error != null || typeof data !== "boolean") return "unavailable";
    if (!data || (await currentUser()) !== userId) return "absent";
    return "included";
  } catch {
    return "unavailable";
  }
}
