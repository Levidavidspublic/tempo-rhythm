import { type FormEvent, useCallback, useEffect, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { type Agent, callAccess, type Person, type Visit } from "@/lib/access/client";
import { type FailureCode, reason } from "@/lib/insforge/flow/contract";
import "./areas/access.css";
import { DeletePerson } from "./DeleteAccount";
import { Button, Empty, Field, Missing, useFlow, value } from "./ui";

type People = { waiting: number; more: boolean; people: Person[] };
/** How many lines more each time. */
const PAGE = 200;
type Amounts = { spent: number; reserved: number };
type SiteBudget = Amounts & { left: number; end: string; notices: number[]; features: Record<string, Amounts> };
type Agents = { agents: Agent[]; visits: Visit[]; budget?: SiteBudget };

function BudgetView({ budget }: { budget?: SiteBudget }) {
  if (!budget) return null;
  const money = (usd: number) => usd.toLocaleString("en-US", {
    style: "currency", currency: "USD", maximumFractionDigits: 9,
  });
  const amounts = (row: Amounts) => `${money(row.spent)} spent. ${money(row.reserved)} reserved.`;
  return (
    <section aria-label="Site AI budget" style={{ fontSize: "max(18px, 1rem)" }}>
      <h2>Site AI budget</h2>
      <p>{amounts(budget)} {money(budget.left)} left.</p>
      <p>Ends {new Date(budget.end).toLocaleString(undefined, { timeZoneName: "short" })}.</p>
      {budget.notices.map(level => (
        <p key={level}>{level === 100 ? "The site budget stopped AI replies." : `AI spending reached ${level}%.`}</p>
      ))}
      <ul className="access-list">
        {Object.entries(budget.features).map(([name, row]) => (
          <li key={name}><strong>{name}</strong> {amounts(row)}</li>
        ))}
      </ul>
    </section>
  );
}

const states = { waiting: "Waiting", approved: "Approved", declined: "Declined" } as const;
const kinds = { "sign-in": "Agent account signed in", again: "Agent account in use again" } as const;
export const dollars = (usd: number) => `$${usd.toFixed(usd > 0 && usd < 0.01 ? 4 : 2)}`;
const problems: Partial<Record<FailureCode, string>> = {
  validation: "Check what you typed, then try again.",
  conflict: "That email already has an answer or an account. Look for it in the list.",
  missing: "That is no longer in the list. It has been loaded again.",
};

function useAdmin() {
  const { account, mock } = useFlow();
  return !mock && !!account.access?.isAdmin;
}
/** "24 Dec, 10:05", on the person's own clock. */
function useMoment() {
  const { cal } = useFlow();
  return (ms: number) =>
    `${new Intl.DateTimeFormat("en-GB", { timeZone: cal.timeZone, day: "numeric", month: "short" }).format(ms)}, ${cal.time(ms)}`;
}

/** Runs one change at a time and says in words how it went. A lost session goes to the shell, as everywhere. */
function useChange(load: () => Promise<unknown>) {
  const { run } = useFlow();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ text: string; wrong: boolean }>();
  async function change(op: string, input: Record<string, unknown>, done: string) {
    if (busy) return false;
    setBusy(true);
    setSaid(undefined);
    let right = false;
    try {
      await callAccess(op, input);
      right = true;
      setSaid({ text: done, wrong: false });
    } catch (error) {
      const code = reason(error);
      if (["session", "approval", "forbidden"].includes(code)) run(() => Promise.reject(error));
      setSaid({ text: problems[code] ?? "That didn’t work this time. Try again in a moment.", wrong: true });
    }
    await load().catch(() => {});
    setBusy(false);
    return right;
  }
  const note = said && (
    <p role={said.wrong ? "alert" : "status"} className={said.wrong ? "alert" : "quiet"}>
      {said.text}
    </p>
  );
  /** For a change that was made elsewhere: say it, and load the list again. */
  async function tell(text: string) {
    setSaid({ text, wrong: false });
    await load().catch(() => {});
  }
  return { busy, change, note, tell };
}
type Change = ReturnType<typeof useChange>["change"];

type Tell = ReturnType<typeof useChange>["tell"];

function RemoveAddress({ email, busy, change }: { email: string; busy: boolean; change: Change }) {
  async function remove() {
    if (await change("remove_address", { email, confirmed: true }, "Address removed from both lists.")) {
      document.getElementById("access-people")?.focus();
    }
  }
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button disabled={busy} aria-label={`Remove address ${email}`}>Remove address</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogTitle>Remove this address?</AlertDialogTitle>
        <AlertDialogDescription>
          This removes <bdi dir="ltr" className="access-email">{email}</bdi> from both waiting lists.
          Any approval or decline for this address goes too. No account is deleted.
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel size="touch">Keep address</AlertDialogCancel>
          <AlertDialogAction size="touch" variant="destructive" disabled={busy} onClick={() => void remove()}>
            Remove address
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function PersonLine({
  person,
  busy,
  change,
  tell,
}: { person: Person; busy: boolean; change: Change; tell?: Tell }) {
  const moment = useMoment();
  const { id, email, state, from, verified } = person;
  const who = id ? { id } : { email };
  return (
    <li>
      <div className="grow">
        <bdi dir="ltr" className="access-email">
          {email}
        </bdi>
        <small>
          {state !== "approved" || verified
            ? states[state]
            : id
              ? "Approved. Gets in once the email and the age statement are there"
              : "Approved. Gets in at sign-up"}
          {" · "}
          {from === "account" ? "Signed up" : from === "list" ? "Joined the list" : "Added here"}{" "}
          <time dateTime={new Date(person.at).toISOString()}>{moment(person.at)}</time>
        </small>
      </div>
      <div className="line">
        {state !== "approved" && <span>Only people you invited, in Israel.</span>}
        {state !== "approved" && (
          <Button disabled={busy} aria-label={`Approve ${email}`} onClick={() => change("approve", who, "Approved.")}>
            Approve
          </Button>
        )}
        {state !== "declined" && (
          <Button disabled={busy} aria-label={`Decline ${email}`} onClick={() => change("decline", who, "Declined.")}>
            Decline
          </Button>
        )}
        {!id && <RemoveAddress email={email} busy={busy} change={change} />}
        {id && tell && <DeletePerson id={id} email={email} busy={busy} done={() => tell("The account is deleted.")} />}
      </div>
    </li>
  );
}

function useForm(send: (data: FormData) => Promise<boolean>) {
  return async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const right = await send(new FormData(form));
    // A password never stays in the page, also when the change did not go through.
    for (const field of form.querySelectorAll<HTMLInputElement>("input[type=password]")) field.value = "";
    if (right) form.reset();
  };
}

function PasswordField({ label }: { label: string }) {
  return (
    <Field
      label={label}
      name="password"
      type="password"
      dir="ltr"
      autoComplete="new-password"
      minLength={12}
      maxLength={200}
      required
    />
  );
}

export function AgentCard({
  agent,
  busy,
  change,
  tell,
}: { agent: Agent; busy: boolean; change: Change; tell?: Tell }) {
  const moment = useMoment();
  const { id, email, on } = agent;
  const setPassword = useForm((data) =>
    change("agent_set_password", { id, password: String(data.get("password")) }, "New password saved. Everyone is signed out.")
  );
  const setLimit = useForm((data) =>
    change("agent_switch", { id, limitUsd: Number(value(data, "limit")) }, "Limit saved.")
  );
  return (
    <section className="access-agent">
      <h2>
        <bdi dir="ltr" className="access-email">
          {email}
        </bdi>
      </h2>
      <p>
        {on ? (agent.signedIn ? "On. Signed in." : "On. Signed out.") : "Off. Nobody can sign in to it."}{" "}
        {dollars(agent.spentTodayUsd)} of {dollars(agent.limitUsd)} used today
        {agent.backgroundUsd > 0 ? `, ${dollars(agent.backgroundUsd)} of it by jobs in the background` : ""}.
        {agent.seenAt ? ` Last used ${moment(agent.seenAt)}.` : ""}
      </p>
      <div className="line">
        <Button
          disabled={busy}
          onClick={() =>
            change("agent_switch", { id, on: !on }, on ? "Switched off. It is out now." : "Switched on. It can sign in.")
          }
        >
          {on ? "Switch off" : "Switch on"}
        </Button>
      </div>
      <form className="access-form" onSubmit={setLimit}>
        <Field
          key={agent.limitUsd}
          label="Daily limit in dollars"
          name="limit"
          type="number"
          inputMode="decimal"
          min={0}
          max={5}
          step={0.01}
          defaultValue={agent.limitUsd}
          required
        />
        <Button type="submit" disabled={busy}>
          Save limit
        </Button>
      </form>
      <form className="access-form" onSubmit={setPassword}>
        <PasswordField label="New password" />
        <Button type="submit" disabled={busy}>
          Change password
        </Button>
      </form>
      <div className="line">
        <Button disabled={busy} onClick={() => {
          if (confirm("Sign this agent account out on every device?"))
            void change("agent_sign_out_all", { id }, "Signed out everywhere.");
        }}>
          Sign out everywhere
        </Button>
        <Button
          disabled={busy}
          onClick={() => {
            if (confirm("Put this account’s made-up data back to the start?"))
              void change("agent_reset_data", { id }, "Made-up data is back to the start.");
          }}
        >
          Reset data
        </Button>
        {tell && <DeletePerson id={id} email={email} busy={busy} done={() => tell("The agent account is deleted.")} />}
      </div>
    </section>
  );
}

export function VisitLine({ visit }: { visit: Visit }) {
  const moment = useMoment();
  return (
    <li>
      <div className="grow">
        <span>{kinds[visit.kind]}</span>
        <small>
          <bdi dir="ltr" className="access-email">
            {visit.email}
          </bdi>
          {" · "}
          <time dateTime={new Date(visit.startedAt).toISOString()}>{moment(visit.startedAt)}</time>
          {` · ${visit.device} · ${dollars(visit.costUsd)} spent in this visit, ${dollars(visit.spentTodayUsd)} earlier that day`}
        </small>
      </div>
    </li>
  );
}

/** The admin's one screen: who waits, who is in, and the agent test account. */
export function Access() {
  return useAdmin() ? <AccessScreen /> : <Missing />;
}

function AccessScreen() {
  const [people, setPeople] = useState<People>();
  const [agents, setAgents] = useState<Agents>();
  const [lost, setLost] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const load = useCallback(async () => {
    try {
      const [first, second] = await Promise.all([
        callAccess<People>("admin_list", { limit }),
        callAccess<Agents>("agent_visits"),
      ]);
      setPeople(first);
      setAgents(second);
      setLost(false);
    } catch (error) {
      setLost(true);
      throw error;
    }
  }, [limit]);
  useEffect(() => void load().catch(() => {}), [load]);
  const list = useChange(load);
  const agent = useChange(load);
  const add = useForm((data) => list.change("preapprove_email", { email: value(data, "email") }, "Approved. They get in as soon as they sign up."));
  const make = useForm((data) =>
    agent.change(
      "agent_set_password",
      { email: value(data, "agent-email"), password: String(data.get("password")) },
      "The agent account is ready."
    )
  );
  if (!people || !agents)
    return lost ? (
      <section>
        <p role="alert">We couldn’t load the lists.</p>
        <Button onClick={() => void load().catch(() => {})}>Try again</Button>
      </section>
    ) : (
      <output>Loading…</output>
    );
  return (
    <div className="access">
      <BudgetView budget={agents.budget} />
      <section aria-labelledby="access-people">
        <h2 id="access-people" tabIndex={-1}>
          People
        </h2>
        <p>{people.waiting === 1 ? "1 person is waiting." : `${people.waiting || "No"} people are waiting.`}</p>
        <p>Only people you invited, in Israel. Testers are 18 or older.</p>
        {list.note}
        <form className="access-form" onSubmit={add}>
          <Field label="Let an email in early" name="email" type="email" maxLength={254} autoComplete="off" required />
          <Button type="submit" className="primary" disabled={list.busy}>
            Approve email
          </Button>
        </form>
        {people.people.length ? (
          <ul className="access-list">
            {people.people.map((person) => (
              <PersonLine key={person.email} person={person} busy={list.busy} change={list.change} tell={list.tell} />
            ))}
          </ul>
        ) : (
          <Empty />
        )}
        {people.more && (
          <Button disabled={list.busy} onClick={() => setLimit((n) => Math.min(n + PAGE, 5000))}>
            Show older
          </Button>
        )}
      </section>
      {agent.note}
      {agents.agents.map((one) => (
        <AgentCard key={one.id} agent={one} busy={agent.busy} change={agent.change} tell={agent.tell} />
      ))}
      {!agents.agents.length && (
        <section>
          <h2>Agent account</h2>
          <p>
            A test account for an outside agent. It has made-up data, its own daily limit, and never sees anyone
            else. You type its password here once, and it is not shown again.
          </p>
          <form className="access-form" onSubmit={make}>
            <Field label="Email" name="agent-email" type="email" maxLength={254} autoComplete="off" required />
            <PasswordField label="Password, 12 characters or more" />
            <Button type="submit" className="primary" disabled={agent.busy}>
              Make agent account
            </Button>
          </form>
        </section>
      )}
      {agents.agents.length > 0 && (
        <section aria-labelledby="access-visits">
          <h2 id="access-visits">Agent visits</h2>
          {agents.visits.length ? (
            <ul className="access-list">
              {agents.visits.map((visit) => (
                <VisitLine key={visit.id} visit={visit} />
              ))}
            </ul>
          ) : (
            <Empty>No visits yet.</Empty>
          )}
        </section>
      )}
    </div>
  );
}

/** On Settings, for the admin only. The menu shows beta screens, and this is not one. */
export function AccessLink() {
  const { go } = useFlow();
  return useAdmin() ? (
    <Button className="access-link" onClick={() => go("approvals")}>
      Approvals and agent account
    </Button>
  ) : null;
}

/** On Notifications, where a browser message leads: the last visits of the agent account, for the admin only. */
export function AgentAlerts() {
  return useAdmin() ? <AgentLines /> : null;
}
function AgentLines() {
  const [budget, setBudget] = useState<SiteBudget>();
  const [visits, setVisits] = useState<Visit[]>([]);
  const [lost, setLost] = useState(false);
  useEffect(() => {
    let gone = false;
    const look = () =>
      callAccess<Agents>("agent_visits").then(
        (out) => {
          if (gone) return;
          setBudget(out.budget);
          setVisits(out.visits.slice(0, 5));
          setLost(false);
        },
        () => !gone && setLost(true)
      );
    void look();
    const back = () => {
      if (document.visibilityState === "visible") void look();
    };
    document.addEventListener("visibilitychange", back);
    const worker = navigator.serviceWorker;
    worker?.addEventListener("message", look);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", back);
      worker?.removeEventListener("message", look);
    };
  }, []);
  return (
    <div aria-live="polite">
      <BudgetView budget={budget} />
      {lost && <p className="quiet">We couldn’t load the agent account’s last visits. They are on the Approvals screen.</p>}
      {visits.length > 0 && (
        <section aria-labelledby="access-alerts">
          <h2 id="access-alerts">Agent account</h2>
          <ul className="access-list">
            {visits.map((visit) => (
              <VisitLine key={visit.id} visit={visit} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
