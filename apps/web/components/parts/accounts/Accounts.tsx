"use client";
import { WritingInput } from "@/components/coach-crisis/WritingField";
import { useContext, useEffect, useRef, useState } from "react";
import { Context } from "../../flow/ui";
import { TASK_DRAFT_TTL_MS } from "../../../lib/task-draft-session";
import { Help, useHelpGate } from "../../coach-crisis/Help";
import {
  allows,
  payment,
  entitlement,
  fallback,
  label,
  money,
  profile,
  offer,
  state,
  type Account,
  type Book,
  type Change,
  type Limits,
  type Profile,
  type Room,
} from "../../../lib/parts/accounts";
import css from "./accounts.module.css";

const errors: Record<string, string> = {
  busy: "Another job is running. Wait for it to finish.",
  plan: "You can still read, stop and export.",
  changed: "This changed. Open the list again.",
  refused: "The check could not confirm this key. Check your key and AI settings.",
  duplicate: "Choose another name. This one is in use.",
  fallback: "Choose a ready account with a different company.",
  invalid: "Check the name, word and limits.",
  missing: "This choice is no longer available.",
  person: "Somebody else is signed in now. Reload this page. Nothing was changed.",
  unavailable: "Check the list before trying again. Your edits are still here.",
};
type Save = (change: Change, undo?: Change) => Promise<void>;
// Keep only typed fields for this tab and this server-owned account or room.
// A review, permission or confirmation must never survive a reload.
// Use the tab-state prefix cleared by both sign-out paths.
const draftKey = (id: string) => "tempo:tasks:accounts:draft:" + id;
function readFields(key: string): Record<string, string> | undefined {
  try {
    const raw = sessionStorage.getItem(key);
    if (raw === null) return;
    const saved = JSON.parse(raw);
    const age = Date.now() - saved?.savedAt;
    if (Number.isSafeInteger(saved?.savedAt) && age >= 0 && age < TASK_DRAFT_TTL_MS)
      return saved.fields;
    sessionStorage.removeItem(key);
  } catch {
    // The form still works when storage is disabled.
  }
}
function draft(id: string, field: string) {
  const value = readFields(draftKey(id))?.[field];
  if (typeof value === "string") return value;
}
function remember(id: string, input?: EventTarget) {
  try {
    const key = draftKey(id);
    if (!input) return sessionStorage.removeItem(key);
    if (!(input instanceof HTMLInputElement) || input.type === "checkbox") return;
    const fields = { ...readFields(key), [input.name]: input.value };
    sessionStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), fields }));
  } catch {
    // Keep the live editor usable if browser storage is full.
  }
}
function Amount({ id, title, value }: { id: string; title: string; value: number }) {
  return (
    <label>
      {title} in cents
      <WritingInput
        name={title}
        type="number"
        min="0"
        max="100000"
        required
        defaultValue={draft(id, title) ?? value}
      />
    </label>
  );
}
function limits(data: FormData): Limits {
  return {
    job: Number(data.get("Per job")),
    daily: Number(data.get("Per day")),
    monthly: Number(data.get("Per month")),
  };
}
function costLine(before: Limits, after: Limits) {
  return (["job", "daily", "monthly"] as const)
    .filter((k) => before[k] !== after[k])
    .map((k) => k + " " + money(before[k]) + " → " + money(after[k]))
    .join(" · ");
}
function Editor({
  book,
  item,
  save,
  cancel,
}: {
  book: Book;
  item: Account | Book["keys"][number];
  save: Save;
  cancel: () => void;
}) {
  const gate = useHelpGate();
  const [restored] = useState(() => !!readFields(draftKey(item.id)));
  const old = "name" in item ? item : null;
  const [name, setName] = useState(() => draft(item.id, "name") ?? old?.name ?? "");
  const [word, setWord] = useState(() => draft(item.id, "word") ?? old?.word ?? "");
  const [empty, setEmpty] = useState<Profile["empty"]>(old?.empty ?? "ask");
  const [pending, setReview] = useState<{ revision: string; value: Profile }>();
  const review = pending?.revision === book.revision ? pending.value : undefined;
  const [closed, setClosed] = useState<string>();
  const warning = gate.read(word.trim(), [], name.trim());
  const choices = book.accounts.filter((a) => a.provider !== item.provider && state(a) === "Ready");
  return (
    <form
      onChange={(e) => {
        remember(item.id, e.target);
        setReview(undefined);
      }}
      onSubmit={(e) => {
        e.preventDefault();
        if (warning) return;
        const data = new FormData(e.currentTarget);
        const { daily, monthly } = limits(data);
        const next = profile({
          id: item.id,
          name,
          word,
          colour: data.get("colour") as Profile["colour"],
          daily,
          monthly,
          paused: data.has("paused"),
          empty,
          fallback: String(data.get("fallback") ?? ""),
        });
        if (!review) return setReview({ revision: book.revision, value: next });
        void save(
          { op: "save", profile: next, version: item.version, closed },
          old
            ? { op: "save", profile: profile(old), version: item.version }
            : { op: "remove", id: item.id }
        );
      }}
    >
      <h3>{old ? label(old) : item.provider + " · …" + item.hint + " · Needs a name"}</h3>
      <label>
        Account name
        <WritingInput
          dir="auto"
          required
          maxLength={80}
          name="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label>
        One word to remember it
        <WritingInput
          dir="auto"
          required
          maxLength={32}
          name="word"
          value={word}
          onChange={(e) => setWord(e.target.value)}
        />
      </label>
      {warning && (
        <Help
          typing
          hint={warning.hint}
          close={
            warning.hint
              ? () => {
                  gate.close(warning);
                  setClosed(warning.key);
                }
              : undefined
          }
        />
      )}
      <fieldset hidden={!!warning} disabled={!!warning}>
        {restored && <p>Unsaved changes in this tab.</p>}
        <label>
          Colour
          <select name="colour" defaultValue={old?.colour}>
            {["Indigo", "Pine", "Clay"].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <Amount id={item.id} title="Per day" value={old?.daily ?? book.defaults.daily} />
        <Amount id={item.id} title="Per month" value={old?.monthly ?? book.defaults.monthly} />
        <label>
          At the limit
          <select value={empty} onChange={(e) => setEmpty(e.target.value as Profile["empty"])}>
            <option value="stop">Stop</option>
            <option value="ask">Ask me</option>
            <option value="next" disabled={!choices.length}>
              Ask about another company
            </option>
          </select>
        </label>
        {empty === "next" && (
          <label>
            Ask before using
            <select name="fallback" required defaultValue={old?.fallback ?? ""}>
              <option value="">Choose one</option>
              {choices.map((a) => (
                <option key={a.id} value={a.id}>
                  {label(a)} · Cost unknown
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          <input type="checkbox" name="paused" defaultChecked={old?.paused} /> Pause and stop its
          jobs
        </label>
        {review && (
          <output>
            {old
              ? costLine({ ...old, job: 0 }, { ...review, job: 0 })
              : money(review.daily) + " per day · " + money(review.monthly) + " per month"}{" "}
            Review your choices above.
          </output>
        )}
        <button type="submit" className={css.primary} disabled={!word.trim() || !name.trim()}>
          {review ? (old?.tested ? "Save account" : "Check and save") : "Review account"}
        </button>
      </fieldset>
      <button dir="ltr" type="button" onClick={cancel}>
        Cancel
      </button>
    </form>
  );
}

function Bind({
  room,
  book,
  save,
  cancel,
}: {
  room: Room;
  book: Book;
  save: Save;
  cancel: () => void;
}) {
  const [restored] = useState(() => !!readFields(draftKey(room.id)));
  const [agent, setAgent] = useState("");
  const [pending, setReview] = useState<{ revision: string; value: Limits }>();
  const review = pending?.revision === book.revision ? pending.value : undefined;
  const account = agent ? room.agents.find((g) => g.id === agent)?.account : room.account;
  return (
    <form
      onChange={(e) => {
        remember(room.id, e.target);
        setReview(undefined);
      }}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const next = limits(data);
        if (!review) return setReview({ revision: book.revision, value: next });
        const change = {
          op: "bind" as const,
          room: room.id,
          agent,
          account: String(data.get("account")),
          limits: next,
          running: data.get("running") as "keep" | "stop",
        };
        void save(change, { ...change, account: account ?? "", limits: room, running: "keep" });
      }}
    >
      <h3 dir="auto">{room.title}</h3>
      {restored && <p>Unsaved changes in this tab.</p>}
      <label>
        Choose for
        <select value={agent} onChange={(e) => setAgent(e.target.value)}>
          <option value="">Whole room</option>
          {room.agents.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Account
        <select key={agent} name="account" defaultValue={account}>
          {account === "paused" && <option value="paused">Paused</option>}
          <option value="">{agent ? "Use the room choice" : "No account"}</option>
          {book.accounts.map((a) => (
            <option key={a.id} disabled={state(a) !== "Ready"} value={a.id}>
              {label(a)}
            </option>
          ))}
        </select>
      </label>
      <label>
        Running jobs
        <select required name="running" defaultValue="">
          <option value="">Choose one</option>
          <option value="keep">Keep their old account</option>
          <option value="stop">Stop them</option>
        </select>
      </label>
      <p dir="auto">These limits cover the whole room.</p>
      <Amount id={room.id} title="Per job" value={room.job} />
      <Amount id={room.id} title="Per day" value={room.daily} />
      <Amount id={room.id} title="Per month" value={room.monthly} />
      {review && <output>{costLine(room, review)} Review your choices above.</output>}
      <button type="submit" className={css.primary}>
        {review ? "Save room" : "Review room"}
      </button>
      <button dir="ltr" type="button" onClick={cancel}>
        Cancel
      </button>
    </form>
  );
}

function uses(book: Book, id: string) {
  return book.rooms
    .flatMap((r) => [
      ...(r.account === id ? [r.title] : []),
      ...r.agents.filter((g) => g.account === id).map((g) => r.title + " / " + g.name),
    ])
    .join(", ");
}
function usage(today: number, month: number, l: { daily: number; monthly: number }) {
  return (
    money(today) +
    " of " +
    money(l.daily) +
    " today · " +
    money(month) +
    " of " +
    money(l.monthly) +
    " this month" +
    (today >= l.daily || month >= l.monthly
      ? " · Limit reached"
      : today >= l.daily * 0.8 || month >= l.monthly * 0.8
        ? " · Near the limit"
        : "")
  );
}
export default function Accounts() {
  const uid = useContext(Context)?.uid;
  const [book, setBook] = useState<Book>();
  const [edit, setEdit] = useState("");
  const [room, setRoom] = useState("");
  const [remove, setRemove] = useState("");
  const [note, setNote] = useState("");
  const [undo, setUndo] = useState<Change>();
  const [busy, setBusy] = useState(false);
  const close = () => {
    setEdit("");
    setRoom("");
    setRemove("");
    setNote("");
  };
  function request(change: Change | { op: "read" | "stop" }) {
    return fetch("/api/parts/accounts", {
      method: "POST",
      headers: { "content-type": "application/json", "x-tempo-session": "1" },
      body: JSON.stringify({ ...change, revision: book?.revision, expectedUser: uid }),
      cache: "no-store",
      redirect: "error",
    });
  }
  async function send(change: Change | { op: "read" | "stop" }, back?: Change) {
    setBusy(true);
    try {
      const res = await request(change);
      const data = await res.json();
      if (!res.ok || !data.accounts) {
        if (data.error === "changed" && (edit || room)) {
          const latest = await request({ op: "read" });
          if (latest.ok) {
            const fresh: Book = await latest.json();
            const exists = edit
              ? [...fresh.accounts, ...fresh.keys].some((a) => a.id === edit)
              : fresh.rooms.some((r) => r.id === room);
            if (exists) {
              setBook(fresh);
              setNote("The list changed. Check your choices again. Your edits are still here.");
              return;
            }
          }
        }
        setNote(
          data.error === "help"
            ? "help"
            : (errors[data.error] ??
                (res.status === 403 ? "Sign in to see your accounts." : errors.unavailable))
        );
        return;
      }
      if (change.op === "save" && edit) remember(edit);
      if (change.op === "bind" && room) remember(room);
      setBook(data);
      if (change.op !== "stop") close();
      setUndo(back);
      if (change.op !== "read")
        setNote(
          change.op === "stop"
              ? "Jobs stopped."
              : "Saved."
        );
    } catch {
      setNote(errors.unavailable);
    } finally {
      setBusy(false);
    }
  }
  const sheet = useRef<HTMLElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (edit || room) sheet.current?.querySelector<HTMLElement>("form input, form select")?.focus();
    else if (wasEditing.current) sheet.current?.querySelector("h2")?.focus();
    wasEditing.current = !!(edit || room);
  }, [edit, room]);
  const initialRead = useRef(send);
  useEffect(() => {
    try {
      // Retire untimed drafts from the prototype, including rooms no longer listed.
      for (const key of Object.keys(sessionStorage)) {
        if (key.startsWith("tempo:accounts:draft:")) sessionStorage.removeItem(key);
        if (key.startsWith(draftKey(""))) readFields(key);
      }
    } catch {
      // Storage is optional.
    }
    void initialRead.current({ op: "read" });
  }, []);
  const item = book && [...book.accounts, ...book.keys].find((a) => a.id === edit);
  const target = book?.rooms.find((r) => r.id === room);
  const retiring = book?.accounts.find((a) => a.id === remove);
  const paid = allows(book?.plan, "severalAccounts");
  const named = (id: string) => {
    const a = book?.accounts.find((k) => k.id === id);
    return a ? label(a) : id ? "Paused" : "No account";
  };
  return (
    <section ref={sheet} className={css.sheet} aria-label="Accounts">
      <h2 tabIndex={-1}>Accounts</h2>
      {note === "help" ? <Help /> : <output>{busy ? "Checking…" : note}</output>}
      <fieldset disabled={busy} aria-label="Account settings">
        {!book ? (
          note && (
            <button dir="ltr" type="button" onClick={() => send({ op: "read" })}>
              Try again
            </button>
          )
        ) : (
          <>
            {book.jobs.length > 0 && (
              <button dir="ltr" type="button" onClick={() => send({ op: "stop" })}>
                Stop all account jobs
              </button>
            )}
            {item ? (
              <Editor book={book} item={item} save={send} cancel={close} />
            ) : target ? (
              <Bind room={target} book={book} save={send} cancel={close} />
            ) : retiring ? (
              <div>
                <h3>Remove {label(retiring)}?</h3>
                <p dir="auto">
                  These will pause. Rooms — {uses(book, remove) || "None"}. Jobs —{" "}
                  {book.jobs
                    .filter((j) => j.account === remove)
                    .map((j) => j.id)
                    .join(", ") || "None"}
                  .
                </p>
                <p dir="auto">The key stays in AI providers. You can remove it there.</p>
                <button
                  dir="ltr"
                  type="button"
                  className={css.primary}
                  onClick={() => send({ op: "remove", id: remove })}
                >
                  Remove account
                </button>
                <button dir="ltr" type="button" onClick={close}>
                  Cancel
                </button>
              </div>
            ) : (
              <>
                {undo && (
                  <button dir="ltr" type="button" onClick={() => send(undo)}>
                    Undo settings
                  </button>
                )}
                {!paid ? (
                  <p dir="auto">
                    The $20 plan includes Tempo AI. The $50 plan includes more and adds agents and
                    several accounts. Using a ChatGPT plan never requires a paid Tempo plan. You can
                    still read, stop, remove and export.
                  </p>
                ) : (
                  <p dir="auto">Choose an account for each room. Nothing switches on its own.</p>
                )}
                <p dir="auto">Agents use the account you connect. {payment.metered}.</p>
                {entitlement(book.plan, book.allowances).included && (
                  <p dir="auto">
                    {book.plan === 50
                      ? "Your $50 plan includes more Tempo AI."
                      : "Your $20 plan includes Tempo AI."}
                  </p>
                )}
                {book.jobs
                  .filter((j) => j.state === "limit" || j.state === "unknown")
                  .map((j) => (
                    <article key={j.id}>
                      <h3>{j.state === "unknown" ? "Cost unknown" : "Limit reached"}</h3>
                      <p dir="auto">
                        {named(j.account)} · Job {j.id}
                      </p>
                      {j.state === "unknown" && (
                        <p dir="auto">
                          {j.model} · Up to {money(j.maximum)} per call for this job.
                        </p>
                      )}
                      {paid &&
                        (j.state === "unknown" ? (
                          <button
                            dir="ltr"
                            type="button"
                            onClick={() => send({ op: "approve", id: j.id })}
                          >
                            Allow unknown cost for this job
                          </button>
                        ) : (
                          <>
                            <p dir="auto">{j.reason} · Wait here, or choose what to do.</p>
                            {(() => {
                              const next = offer(j, book.accounts);
                              if (!next) return null;
                              return (
                                <button
                                  dir="ltr"
                                  type="button"
                                  onClick={() =>
                                    send({
                                      op: "fallback",
                                      id: j.id,
                                      account: next.id,
                                      version: next.version,
                                    })
                                  }
                                >
                                  Use {label(next)} for this job? Cost unknown. Up to{" "}
                                  {money(j.maximum)} this step.
                                </button>
                              );
                            })()}
                            <button dir="ltr" type="button" onClick={() => setEdit(j.account)}>
                              Change account limits
                            </button>
                            <button dir="ltr" type="button" onClick={() => setRoom(j.room)}>
                              Change room limits
                            </button>
                            <button
                              dir="ltr"
                              type="button"
                              onClick={() => send({ op: "wait", id: j.id })}
                            >
                              Try again within limits
                            </button>
                          </>
                        ))}
                      <button
                        dir="ltr"
                        type="button"
                        onClick={() => send({ op: "finish", id: j.id })}
                      >
                        Finish with what we have
                      </button>
                    </article>
                  ))}
                {!book.accounts.length && (
                  <p dir="auto">
                    No accounts yet. {paid ? "Add a key in Settings, Who answers? first." : ""}
                  </p>
                )}
                {book.accounts.map((a, i) => (
                  <article key={a.id} data-colour={a.colour}>
                    <h3 dir="auto">{label(a)}</h3>
                    <p dir="auto">
                      <bdi>{a.word}</bdi> · {a.colour} ·{" "}
                      {a.last ? "Last used " + new Date(a.last).toLocaleString() : "Never used"}
                    </p>
                    <p dir="auto">{usage(a.today, a.month, a)}</p>
                    <p dir="auto">
                      Rooms — {uses(book, a.id) || "None"}. {fallback(a, book.accounts)}
                    </p>
                    {paid && (
                      <button dir="ltr" type="button" onClick={() => setEdit(a.id)}>
                        Edit <bdi>{a.name}</bdi>
                      </button>
                    )}
                    {paid && i > 0 && (
                      <button
                        dir="ltr"
                        type="button"
                        onClick={() =>
                          send(
                            { op: "move", id: a.id },
                            { op: "move", id: book.accounts[i - 1].id }
                          )
                        }
                      >
                        Move up
                      </button>
                    )}
                    <button dir="ltr" type="button" onClick={() => setRemove(a.id)}>
                      Remove
                    </button>
                  </article>
                ))}
                {paid &&
                  book.keys.map((k, i) => (
                    <button
                      dir="ltr"
                      type="button"
                      key={k.id}
                      className={i === 0 ? css.primary : ""}
                      onClick={() => setEdit(k.id)}
                    >
                      Name {k.provider} …{k.hint}
                    </button>
                  ))}
                {paid && (
                  <p dir="auto">Add a key in Settings, Who answers?, then refresh this list.</p>
                )}
                {book.rooms.map((r) => (
                  <article key={r.id}>
                    <h3 dir="auto">{r.title}</h3>
                    <p dir="auto">{named(r.account)}</p>
                    {r.agents
                      .filter((g) => g.account)
                      .map((g) => (
                        <p key={g.id}>
                          {g.name} · {named(g.account)}
                        </p>
                      ))}
                    <p dir="auto">
                      {money(r.job)} per job · {usage(r.today, r.month, r)}
                    </p>
                    {paid && (
                      <button dir="ltr" type="button" onClick={() => setRoom(r.id)}>
                        Choose for <bdi>{r.title}</bdi>
                      </button>
                    )}
                  </article>
                ))}
                <p dir="auto">
                  Days follow {book.zone}. Amounts count chat, reading aloud, lists, jobs and rooms, with money set aside.
                  Where a model’s price isn’t known, Tempo counts $0.002 for 1,000 tokens, so your provider’s bill can differ.
                </p>
                <details>
                  <summary>History</summary>
                  {!book.history.length && <p dir="auto">No answers yet.</p>}
                  {book.history.map((h) => (
                    <details key={h.id}>
                      <summary>Job {h.job}</summary>
                      <p dir="auto">
                        {named(h.account)} · {h.model} · {money(h.cost)} · {payment[h.payer]}
                      </p>
                    </details>
                  ))}
                </details>
                <a
                  download="accounts.json"
                  href={
                    "data:application/json;charset=utf-8," +
                    encodeURIComponent(
                      JSON.stringify({
                        ...book,
                        keys: undefined,
                        accounts: book.accounts.map(({ hint: _, ...a }) => a),
                      })
                    )
                  }
                >
                  Export accounts
                </a>
                <button dir="ltr" type="button" onClick={() => send({ op: "read" })}>
                  Refresh
                </button>
              </>
            )}
          </>
        )}
      </fieldset>
    </section>
  );
}
