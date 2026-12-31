// Operations of the access area (docs/contracts/tempo-wave.md section 6): who comes in, and the agent test account.
// The rules live in SQL: insforge/migrations/20261224170100_access-functions.sql. It checks the admin again itself.
import "../../../ai/fakes/access";
import { budgetRpc } from "../../../ai/budget";
import { makeAgentUser } from "../../../access/agent";
import { checkYes, goneTicket, removeUser } from "../../../access/delete";
import { hashPassword, usablePassword } from "../../../access/password";
import { readBetaIdentity } from "../../../access/session";
import { normalizeSignInEmail } from "../../../email-link-sign-in";
import { betaAccess } from "../../../insforge/beta-admission";
import { fail, validId } from "../../../insforge/flow/contract";
import type { Input } from "../connect";
import { type AreaCall, type AreaHandler, flowSql } from "./proposals";

/** Every operation a browser may ask for, with the only fields that go on to SQL. */
const fields: Record<string, readonly string[]> = {
  me: [],
  admin_list: ["limit"],
  remove_address: ["email", "confirmed"],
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
  // Before a deletion: is it allowed, and the ticket that is the yes for this one account. `id` is whom the screen shows.
  delete_ask: ["id"],
  delete_ask_person: ["id"],
  // The deletion itself. It takes the ticket, which can stop it and never point somewhere else.
  delete_me: ["ticket"],
  delete_person: ["id", "ticket"],
  // "I am at least 13 years old", for people who were here before sign-up asked. `id` is whom the screen shows.
  age: ["id"],
  age_confirm: ["id"],
  age_close: ["id"],
};

/** Who is signed in now, asked anew. A deletion goes out only while that is still who said yes. */
async function stillSignedIn({ u, request }: Pick<AreaCall, "u" | "request">) {
  const now = request ? await readBetaIdentity(request) : null;
  if (!now || betaAccess(now) !== "approved" || now.user.id !== u) fail("stale");
}

export const makeAccess =
  (makeUser = makeAgentUser, remove = removeUser): AreaHandler =>
  async ({ u, op, input, db, request }) => {
    if (!Object.hasOwn(fields, op)) return fail("validation");
    const a: Input = Object.fromEntries(fields[op].filter((key) => input[key] != null).map((key) => [key, input[key]]));
    if ("id" in a && !(typeof a.id === "string" && validId(a.id))) return fail("validation");
    if ("email" in a) {
      a.email = typeof a.email === "string" ? normalizeSignInEmail(a.email) : null;
      if (!a.email) return fail("validation");
    }
    if (op === "gone_ticket") return Object.keys(input).length ? fail("validation") : { ticket: goneTicket(u, "look") };
    if (op === "age" || op === "age_confirm" || op === "age_close") {
      // Another person may have signed in beside this screen. Their account never gets this answer.
      if (a.id !== u) return fail("stale");
      return flowSql(db, "age_statement", u, op, {});
    }
    const own = op === "delete_ask" || op === "delete_me";
    if (own || op === "delete_ask_person" || op === "delete_person") {
      const asks = op === "delete_ask" || op === "delete_ask_person";
      // Nothing else may stand in the request, and nothing in it chooses whose account it is: for one's own that is the session.
      if (Object.keys(input).some((key) => !fields[op].includes(key)) || (op !== "delete_me" && !("id" in a))) return fail("validation");
      if (op === "delete_ask" && a.id !== u) return fail("stale");
      const target = own ? u : (a.id as string);
      const { gone } = await flowSql(db, "flow_access", u, own ? "delete_me" : "delete_person", own ? {} : { id: target });
      const kind = own ? "own" : "other";
      if (asks) return { ticket: goneTicket(target, kind) };
      checkYes(input.ticket, kind, target);
      if (gone === true) return { state: "deleted" };
      const still = async () => {
        await stillSignedIn({ u, request });
        checkYes(input.ticket, kind, target);
      };
      return { state: await remove(target, db, undefined, still) };
    }
    if (op === "agent_visits") {
      // Only after flow_access has checked this person's active admin role.
      const visits = await flowSql(db, "flow_access", u, op, a);
      const summary = await budgetRpc(db, "summary", {}).catch(() => ({} as Input));
      return summary.budget ? { ...visits, budget: summary.budget } : visits;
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
