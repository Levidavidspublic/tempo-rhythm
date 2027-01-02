// Server only: "I am at least 13 years old", before an account is made. No birth date and no age, only the yes and when.
// The rules live in SQL: insforge/migrations/20261231211500_age-statement.sql.
import type { Rpc } from "../server/ops/connect";
import { accessRpc, keyed, SERVER } from "./db";

const signupKey = (email: string) => keyed("age-signup", email.trim().toLowerCase());

/** May this email get a code without the statement? Only when it has an account already. Throws when nobody can say. */
export async function hasAccount(email: string, db: Rpc = accessRpc): Promise<boolean> {
  const { known } = await db("age_statement", { u: SERVER, op: "known", a: { email } });
  if (typeof known !== "boolean") throw Error("Unavailable");
  return known;
}

/** Keeps the yes of a sign-up before its code goes out, under a fingerprint of the email. Throws when it is not kept. */
export async function keepStatement(email: string, db: Rpc = accessRpc, key = signupKey): Promise<void> {
  const { saved } = await db("age_statement", { u: SERVER, op: "state", a: { key: key(email) } });
  if (saved !== true) throw Error("Unavailable");
}

/**
 * After a proven code: the kept yes goes to the account, and the answer says whether the account may be let in. Without
 * a clear yes from the database a new account waits. It is asked twice, because a second try changes nothing more.
 */
export async function arrive(id: string, email: string, stated: boolean, db: Rpc = accessRpc, key = signupKey): Promise<boolean> {
  for (let left = 1; left >= 0; left--) {
    try {
      return (await db("age_statement", { u: SERVER, op: "arrive", a: { id, key: key(email), stated } })).settled === true;
    } catch {
      if (!left) console.warn("age_statement failed");
    }
  }
  return false;
}
