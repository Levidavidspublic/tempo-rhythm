// Server only: "I am at least 13 years old", before an account is made. No birth date and no age, only the yes and when.
// The rules live in SQL: insforge/migrations/20261231211500_age-statement.sql.
import type { Rpc } from "../server/ops/connect";
import { accessRpc, SERVER } from "./db";

/** May this email get a code without the statement? Only when it has an account already. Throws when nobody can say. */
export async function hasAccount(email: string, db: Rpc = accessRpc): Promise<boolean> {
  const { known } = await db("age_statement", { u: SERVER, op: "known", a: { email } });
  if (typeof known !== "boolean") throw Error("Unavailable");
  return known;
}

/**
 * After a proven code: keeps a yes, and says whether this account may go on to be let in. When the database cannot
 * keep a yes, the person is not held up: they gave it, and Tempo asks once more inside.
 */
export async function arrive(id: string, stated: boolean, db: Rpc = accessRpc): Promise<boolean> {
  try {
    return (await db("age_statement", { u: SERVER, op: "arrive", a: { id, stated } })).settled === true;
  } catch {
    console.warn("age_statement failed");
    return stated;
  }
}
