import { createContext } from "react";

export const ComplimentaryContext = createContext(false);

type Result = { data: unknown; error: unknown };

/** Only the database decides membership. A missing or stale session gives no grant. */
export async function readBenefit(
  userId: string,
  currentUser: () => Promise<string | undefined>,
  lookup: () => PromiseLike<Result>
): Promise<boolean> {
  try {
    if (!userId || (await currentUser()) !== userId) return false;
    const { data, error } = await lookup();
    return error == null && data === true && (await currentUser()) === userId;
  } catch {
    return false;
  }
}
