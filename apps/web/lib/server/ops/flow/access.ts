// Operations of the access area (docs/contracts/tempo-wave.md section 6): who comes in, and the agent test account.
// The rules live in SQL: insforge/migrations/20261224170100_access-functions.sql. It checks the admin again itself.
import "../../../ai/fakes/access";
import { makeAgentUser } from "../../../access/agent";
import { goneTicket, removeUser } from "../../../access/delete";
import { hashPassword, usablePassword } from "../../../access/password";
import { normalizeSignInEmail } from "../../../email-link-sign-in";
import { fail, validId } from "../../../insforge/flow/contract";
import type { Input } from "../connect";
import { type AreaHandler, flowSql } from "./proposals";

/** Every operation a browser may ask for, with the only fields that go on to SQL. */
const fields: Record<string, readonly string[]> = {
  me: [],
  admin_list: ["limit"],
  approve: ["id", "email"],
  decline: ["id", "email"],
  preapprove_email: ["email"],
  agent_set_password: ["id", "email"],
  agent_sign_out_all: ["id"],
  agent_switch: ["id", "on", "limitUsd"],
  agent_visits: [],
  agent_reset_data: ["id"],
  // The ticket a tab keeps, to ask later whether its own account is gone. It deletes nothing.
  gone_ticket: [],
  // Before a deletion: is it allowed, and the ticket to look with if the answer gets lost.
  delete_ask: [],
  delete_ask_person: ["id"],
  delete_me: [],
  delete_person: ["id"],
};

export const makeAccess =
  (makeUser = makeAgentUser, remove = removeUser): AreaHandler =>
  async ({ u, op, input, db }) => {
    if (!Object.hasOwn(fields, op)) return fail("validation");
    const a: Input = Object.fromEntries(fields[op].filter((key) => input[key] != null).map((key) => [key, input[key]]));
    if ("id" in a && !(typeof a.id === "string" && validId(a.id))) return fail("validation");
    if ("email" in a) {
      a.email = typeof a.email === "string" ? normalizeSignInEmail(a.email) : null;
      if (!a.email) return fail("validation");
    }
    if (op === "gone_ticket") return Object.keys(input).length ? fail("validation") : { ticket: goneTicket(u) };
    if (op === "delete_ask" || op === "delete_me") {
      // The session says whose account it is. A request that names anyone, even its own sender, is refused whole.
      if (Object.keys(input).length) return fail("validation");
      await flowSql(db, "flow_access", u, "delete_me", {});
      return op === "delete_ask" ? { ticket: goneTicket(u) } : { state: await remove(u, db) };
    }
    if (op === "delete_ask_person" || op === "delete_person") {
      if (!("id" in a)) return fail("validation");
      const { gone } = await flowSql(db, "flow_access", u, "delete_person", a);
      if (op === "delete_ask_person") return { ticket: goneTicket(a.id as string) };
      return { state: gone === true ? "deleted" : await remove(a.id as string, db) };
    }
    if (op !== "agent_set_password") return flowSql(db, "flow_access", u, op, a);

    // Nobody but an admin makes the server work on a password or an account.
    if ((await flowSql(db, "flow_access", u, "me", {})).admin !== true) return fail("forbidden");
    if (!usablePassword(input.password) || ("id" in a) === ("email" in a)) return fail("validation");
    const hash = await hashPassword(input.password);
    return flowSql(
      db,
      "flow_access",
      u,
      op,
      "id" in a ? { id: a.id, hash } : { id: await makeUser(a.email as string), isNew: true, hash }
    );
  };

export const access: AreaHandler = makeAccess();
