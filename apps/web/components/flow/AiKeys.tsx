import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import type { AiKeyView } from "@/lib/server/ops/ai-keys";
import type { ProviderKey, ProviderRow } from "@/lib/server/ops/flow/keys";
import { type FailureCode, type FlowArea, fail, reason } from "@/lib/insforge/flow/contract";
import { callFlow } from "@/lib/insforge/flow/operations";
import { Button, Empty, Field, useFlow, value } from "./ui";

/** What the list does not say: a custom key's address, and the version that a change sends back. */
type Saved = Pick<AiKeyView, "id" | "base_url" | "version">;
type Answer = Record<string, unknown> & { code?: string; ok?: boolean; reason?: string };
/** What the person typed, and the field that a failure is about. */
type FieldName = "key" | "models" | "address";
/** One line about what just happened, on the row it happened to. `item` is the saved key it is about, if there is one. */
export type Note = { row: string; text: string; wrong?: boolean; field?: FieldName; item?: string };
type Said = Omit<Note, "row">;

/** Every request that carries a key goes to this address. An answer in our own words comes back with a code. */
async function callKeys(op: string, input: Record<string, unknown> = {}): Promise<Answer> {
  const response = await fetch("/api/ai-keys", {
    method: "POST",
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify({ ...input, op }),
    cache: "no-store",
    redirect: "error",
  }).catch(() => fail("unavailable"));
  const data = (await response.json().catch(() => null)) as Answer | null;
  if (data && (response.ok || data.code)) return data;
  return fail(response.status === 403 ? "session" : "unavailable");
}

const LATER = "That didn’t work this time. Try again in a moment.";
const WORDS: Record<string, string> = {
  auth: "The provider didn’t accept this key. Copy it once more, and check there that it is still active.",
  limit: "The provider says this key has no room left right now. Check its limit or credit there, then try again.",
  address: "Something answered at that address, but not an AI provider. Check the address.",
  unclear: "The provider answered, but not in a way we can read, so we can’t tell if this key works. Try again in a moment.",
  unreachable: "We couldn’t reach the provider. Check the connection, then try again in a moment.",
  missing: "That key is no longer here. The list is up to date again.",
  stale: "This key changed since you opened it. Here it is as it is now.",
  bad_url: "That address can’t be used. Use a public address that starts with https://.",
  bad_input: "Something is missing or too long. A key has no spaces inside.",
  sealed_broken: "This saved key can’t be opened any more. Replace it with a new one.",
  no_server_key: "Your own keys can’t be saved on this copy of Tempo yet.",
  full: "You have 20 keys, and that is the most. Remove one first.",
};
/** Why something did not work, in plain words. Never the provider's own text. */
export function why(code: unknown, model = ""): string {
  if (code === "model") return `This key can’t use “${model}”. Check the model’s name in the provider’s own list.`;
  return (typeof code === "string" && Object.hasOwn(WORDS, code) && WORDS[code]) || LATER;
}
/** The field that each reason is about. No connection, or 20 keys already: no field is wrong. */
const FIELDS: Record<string, FieldName> = {
  auth: "key",
  limit: "key",
  unclear: "key",
  bad_input: "key",
  model: "models",
  address: "address",
  bad_url: "address",
};
export function fieldFor(code: unknown, has: FieldName[]): FieldName | undefined {
  const field = typeof code === "string" && Object.hasOwn(FIELDS, code) ? FIELDS[code] : undefined;
  if (code === "unreachable" && has.includes("address")) return "address";
  return field && (has.includes(field) ? field : "key");
}
/** What ties a field to the words about it, for a screen reader. */
function tied(name: FieldName, note: Note | undefined, help?: string) {
  const wrong = note?.wrong && note.field === name;
  return {
    "aria-invalid": wrong || undefined,
    "aria-describedby": [help, wrong && `keys-note-${note.row}`].filter(Boolean).join(" ") || undefined,
  };
}
const PRACTICE = "This copy of Tempo answers with a practice model, so the key was not tried.";

type Call = (op: string, input?: Record<string, unknown>) => Promise<Answer>;
/** The number of the form that is being sent, and whether an answer to it was lost on the way. */
export type Submission = { id: string; lost: boolean };
export const submission = (): Submission => ({ id: crypto.randomUUID(), lost: false });

/** Tries a key before it is saved. The code when it does not work, or null. */
async function refused(call: Call, input: Record<string, unknown>) {
  const { ok, reason: because, code } = await call("test", input);
  if (ok) return { practice: false, wrong: null };
  if (because === "practice") return { practice: true, wrong: null };
  return { practice: false, wrong: String(code ?? because) };
}

/**
 * Tries a new key, then saves it. The number stays the same until a save is answered, also when the person changes the
 * form. The database takes a number once, so a first save that arrives late can't make a second key. When it says
 * `changed`, the first save did arrive: then this one takes its place, with the version it has now.
 * `code` is set when the server did not make the change.
 */
export async function connect(
  form: Submission,
  input: Record<string, unknown>,
  call: Call = callKeys
): Promise<{ next: Submission; code?: string; said?: Said; stays?: boolean }> {
  const first = async () => ((await call("list")).keys as Saved[]).find((k) => k.id === form.id);
  const { practice, wrong } = await refused(call, input);
  if (wrong) {
    // Say what is true: the save whose answer was lost may be there.
    const stays = form.lost && Boolean(await first());
    const text = `${why(wrong, firstModel(String(input.models)))} ${stays ? "What you sent before was saved after all. It stays until a new try works." : "Nothing was saved."}`;
    const field = fieldFor(wrong, input.provider === "custom" ? ["key", "models", "address"] : ["key", "models"]);
    return { next: form, stays, said: { text, wrong: true, field } };
  }
  const working = practice ? PRACTICE : "The key works.";
  // Until an answer comes, nobody knows whether it was saved.
  form.lost = true;
  let { code } = await call("add", { ...input, once: form.id });
  if (code === "changed") {
    const before = await first();
    if (before) {
      ({ code } = await call("replace", { ...input, id: before.id, version: before.version }));
      if (code) return { next: form, code };
      return { next: submission(), said: { text: `Connected. What you sent before was saved too, and this took its place. ${working}` } };
    }
    // It was saved and removed again. This is a new key.
    Object.assign(form, submission(), { lost: true });
    ({ code } = await call("add", { ...input, once: form.id }));
  }
  if (code) return { next: { ...form, lost: false }, code };
  return { next: submission(), said: { text: practice ? `Saved. ${working}` : `Connected. ${working}` } };
}

const firstModel = (models: string) => models.split(/[,\n]/).map((m) => m.trim()).find(Boolean) ?? "";

/** Works on a phone and with a screen reader: the words say the state, never only a colour. */
function KeyForm({
  name,
  custom,
  another,
  busy,
  note,
  send,
}: {
  name: string;
  custom: boolean;
  another: boolean;
  busy: boolean;
  note?: Note;
  send: (form: { label: string; key: string; models: string; baseUrl?: string }) => Promise<boolean>;
}) {
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const sent = await send({
      label: value(data, "label") || name,
      key: value(data, "key"),
      models: value(data, "models"),
      ...(custom && { baseUrl: value(data, "address") }),
    });
    if (sent) form.reset();
  }
  // As it was when the form opened, so no new field appears under someone's hands.
  const [lead] = useState(custom || another);
  return (
    <form className="keys-form" onSubmit={submit}>
      {custom && (
        <Field label="Address" name="address" type="url" dir="ltr" placeholder="https://" maxLength={300} autoComplete="off" required {...tied("address", note)} />
      )}
      {lead && <Field label="Name" name="label" maxLength={80} autoComplete="off" required placeholder="So you can tell it apart" />}
      <Field label="Your key" name="key" type="password" dir="ltr" autoComplete="off" spellCheck={false} maxLength={4000} required {...tied("key", note)} />
      <div className="keys-field">
        <Field label="Models" name="models" dir="ltr" autoComplete="off" spellCheck={false} required {...tied("models", note, "keys-models-help")} />
        <span className="keys-small" id="keys-models-help">
          The model’s name, as the provider writes it. More than one: put a comma between them.
        </span>
      </div>
      <Button type="submit" className="primary" aria-disabled={busy || undefined}>
        {busy ? "Trying the key…" : "Try it and connect"}
      </Button>
    </form>
  );
}

function SavedKey({
  item,
  address,
  busy,
  note,
  test,
  replace,
  remove,
}: {
  item: ProviderKey;
  address?: string;
  busy: boolean;
  note?: Note;
  test: () => void;
  replace: (key: string) => Promise<boolean>;
  remove: () => void;
}) {
  const [asking, ask] = useState<"replace" | "remove">();
  const buttons = useRef<HTMLDivElement>(null);
  const back = useRef<"replace" | "remove">(undefined);
  function close(which: "replace" | "remove") {
    back.current = which;
    ask(undefined);
  }
  // Back to the button that opened the question, once it is drawn again, so a keyboard never loses its place.
  useEffect(() => {
    if (asking || !back.current) return;
    buttons.current?.querySelector<HTMLElement>(`[data-ask=${back.current}]`)?.focus();
    back.current = undefined;
  }, [asking]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (await replace(value(new FormData(event.currentTarget), "key"))) close("replace");
  }
  return (
    <li className="keys-saved" data-key={item.id}>
      <p>
        <bdi className="keys-label">{item.label}</bdi>
        <span className="keys-small">
          Ends in <bdi dir="ltr" data-testid="aik-hint">{item.hint}</bdi>. Added{" "}
          {new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long" }).format(item.createdAt)}.
        </span>
        <span className="keys-small">
          Answers for <bdi dir="ltr">{item.models.join(", ")}</bdi>
          {address && (
            <>
              {" "}
              at <bdi dir="ltr">{address}</bdi>
            </>
          )}
        </span>
      </p>
      {asking === "replace" ? (
        <form className="keys-form" onSubmit={submit}>
          <Field
            label="New key"
            name="key"
            type="password"
            dir="ltr"
            autoComplete="off"
            spellCheck={false}
            maxLength={4000}
            required
            autoFocus
            {...tied("key", note)}
          />
          <span className="keys-small">The old key stays until the new one works.</span>
          <div className="line">
            <Button type="submit" className="primary" aria-disabled={busy || undefined}>
              {busy ? "Trying the key…" : "Try it and replace"}
            </Button>
            <Button onClick={() => close("replace")}>Keep the old key</Button>
          </div>
        </form>
      ) : asking === "remove" ? (
        <fieldset aria-label={`Remove ${item.label}?`} className="keys-form">
          <p>Remove this key? Tempo forgets it. The key itself still exists at the provider.</p>
          <div className="line">
            <Button autoFocus onClick={() => close("remove")}>
              Keep it
            </Button>
            <Button aria-disabled={busy || undefined} onClick={remove}>
              Yes, remove it
            </Button>
          </div>
        </fieldset>
      ) : (
        <div className="line" ref={buttons}>
          <Button aria-label={`Test ${item.label}`} aria-disabled={busy || undefined} onClick={test}>
            Test
          </Button>
          <Button aria-label={`Replace ${item.label}`} data-ask="replace" onClick={() => ask("replace")}>
            Replace
          </Button>
          <Button aria-label={`Remove ${item.label}`} data-ask="remove" className="quiet-button" onClick={() => ask("remove")}>
            Remove
          </Button>
        </div>
      )}
    </li>
  );
}

/** Which key went. Tempo's own AI answers again only when no key is left, at any provider. */
export const removed = (name: string, rows: Pick<ProviderRow, "connected">[]) =>
  `Your ${name} key was removed.${rows.some((r) => r.connected) ? "" : " Tempo’s own AI answers again."}`;

type RowActions = {
  toggle: (id: string) => void;
  add: (row: ProviderRow, form: Record<string, unknown>) => Promise<boolean>;
  test: (row: ProviderRow, key: ProviderKey) => void;
  replace: (row: ProviderRow, key: ProviderKey, secret: string) => Promise<boolean>;
  remove: (row: ProviderRow, key: ProviderKey) => void;
};

/** One provider: a line that opens. */
export function Provider({
  row,
  open,
  busy,
  note,
  saved,
  act,
}: {
  row: ProviderRow;
  open: boolean;
  busy: boolean;
  note?: Note;
  saved: Map<string, Saved>;
  act: RowActions;
}) {
  const [more, setMore] = useState(false);
  const custom = row.id === "custom";
  const form = row.ways.includes("key") && (!row.connected || more);
  return (
    <li className="keys-row" data-provider={row.id} data-connected={row.connected}>
      <button
        type="button"
        className="keys-open"
        aria-expanded={open}
        aria-controls={`keys-${row.id}`}
        onClick={() => act.toggle(row.id)}
      >
        <span className="keys-mark" aria-hidden="true">
          {custom ? "+" : row.name[0]}
        </span>
        <span className="keys-name">{custom ? "Another provider" : row.name}</span>
        <span className="keys-state">{row.connected ? "Connected" : "Not on yet"}</span>
      </button>
      <div id={`keys-${row.id}`} className="keys-panel" hidden={!open}>
        {open && (
          <>
            {row.connected && (
              <ul className="keys-list">
                {row.keys.map((item) => (
                  <SavedKey
                    key={item.id}
                    item={item}
                    address={custom ? saved.get(item.id)?.base_url : undefined}
                    busy={busy}
                    note={note?.item === item.id ? note : undefined}
                    test={() => act.test(row, item)}
                    replace={(secret) => act.replace(row, item, secret)}
                    remove={() => act.remove(row, item)}
                  />
                ))}
              </ul>
            )}
            {!row.connected && !row.ways.length && <p>{WORDS.no_server_key}</p>}
            {custom && form && <p>For any provider that works like OpenAI’s chat address. It has to be public.</p>}
            {form && (
              <KeyForm
                name={row.name}
                custom={custom}
                another={row.connected}
                busy={busy}
                note={note?.item ? undefined : note}
                send={async (input) => {
                  // The form stays until a key is in, also when the row turns out to be connected already.
                  setMore(true);
                  const right = await act.add(row, input);
                  if (right) setMore(false);
                  return right;
                }}
              />
            )}
            {row.connected && row.ways.includes("key") && !more && (
              <Button className="link" onClick={() => setMore(true)}>
                Add another key
              </Button>
            )}
          </>
        )}
        {/* Always in the page, so a screen reader hears the words when they come. */}
        <output id={`keys-note-${row.id}`} className="keys-note" data-wrong={note?.wrong || undefined}>
          {note?.text}
        </output>
      </div>
    </li>
  );
}

function Providers() {
  const { run } = useFlow();
  const [rows, setRows] = useState<ProviderRow[]>();
  const [saved, setSaved] = useState<Map<string, Saved>>(new Map());
  const [lost, setLost] = useState(false);
  const [open, setOpen] = useState<string>();
  const [note, setNote] = useState<Note>();
  const [busy, setBusy] = useState(false);
  /** State is one draw late for the second of two quick taps. This is not. */
  const working = useRef(false);
  /** The number of the form that is being sent. */
  const sending = useRef(submission());
  const list = useRef<HTMLUListElement>(null);
  /** The row to take the person to after the next draw: it may have moved. */
  const follow = useRef<string>(undefined);

  const load = useCallback(async () => {
    const [{ providers }, mine] = await Promise.all([
      callFlow<{ providers: ProviderRow[] }>("keys" as FlowArea, "providers"),
      callKeys("list"),
    ]);
    setSaved(new Map((mine.keys as Saved[]).map((k) => [k.id, k])));
    setRows(providers);
    setLost(false);
    return providers;
  }, []);
  /** A session that ended goes to the shell, as everywhere. */
  const problem = useCallback(
    (error: unknown) => {
      if ((["session", "approval", "forbidden"] as FailureCode[]).includes(reason(error))) run(() => Promise.reject(error));
    },
    [run]
  );
  const first = useCallback(() => {
    load().catch((error) => {
      setLost(true);
      problem(error);
    });
  }, [load, problem]);
  // Once, when the page opens. `run` is new on every draw.
  useEffect(first, []);

  // `note` is new each time something is done, and is drawn together with the list.
  useEffect(() => {
    if (!note) return;
    const row = list.current?.querySelector<HTMLElement>(`[data-provider="${note.row}"]`);
    if (follow.current) row?.querySelector<HTMLElement>(".keys-open")?.focus();
    follow.current = undefined;
    // On a phone the words can be under the bar at the bottom.
    row?.querySelector(".keys-note")?.scrollIntoView({ block: "nearest" });
  }, [note]);

  /** One thing at a time. `work` returns the words for the row, and whether it went well. */
  async function change(row: string, work: () => Promise<Said>, focus = false) {
    if (working.current) return false;
    working.current = true;
    setBusy(true);
    setNote(undefined);
    let said: Said;
    try {
      said = await work();
    } catch (error) {
      said = { text: LATER, wrong: true };
      problem(error);
    }
    if (focus && !said.wrong) follow.current = row;
    setNote({ row, ...said });
    working.current = false;
    setBusy(false);
    return !said.wrong;
  }
  /** The person changed this saved key on purpose, so a form that is sent again is not about it any more. */
  function settled(id: string) {
    if (sending.current.id === id) sending.current = submission();
  }
  /** A change that the server did not make. The list is loaded again, because it may be old. */
  async function notMade(code: string): Promise<Said> {
    if (code === "missing" || code === "stale") await load();
    return { text: why(code), wrong: true };
  }

  const act: RowActions = {
    toggle(id) {
      setNote(undefined);
      setOpen(open === id ? undefined : id);
    },
    add: (row, form) =>
      change(
        row.id,
        async () => {
          const { next, code, said, stays } = await connect(sending.current, { ...form, provider: row.id });
          sending.current = next;
          if (code || !said) {
            const has: FieldName[] = row.id === "custom" ? ["key", "models", "address"] : ["key", "models"];
            return { ...(await notMade(String(code))), field: fieldFor(code, has) };
          }
          if (stays || !said.wrong) await load();
          return said;
        },
        true
      ),
    test: (row, key) =>
      void change(row.id, async () => {
        const { ok, reason: because, code } = await callKeys("test", { id: key.id });
        if (ok) return { text: `${key.label} works.` };
        if (because === "practice") return { text: PRACTICE };
        if (because === "missing") return notMade(because);
        return { text: why(code ?? because, key.models[0]), wrong: true };
      }),
    replace: (row, key, secret) =>
      change(row.id, async () => {
        const item = key.id;
        const { practice, wrong } = await refused(callKeys, { id: item, key: secret });
        if (wrong) return { text: `${why(wrong, key.models[0])} The old key stays.`, wrong: true, field: fieldFor(wrong, ["key"]), item };
        const { code } = await callKeys("replace", { id: item, key: secret, version: saved.get(item)?.version });
        if (code) return { ...(await notMade(code)), field: fieldFor(code, ["key"]), item };
        settled(item);
        await load();
        return { text: practice ? `Replaced. ${PRACTICE}` : "Replaced. The new key works." };
      }),
    remove: (row, key) =>
      void change(
        row.id,
        async () => {
          const { code } = await callKeys("remove", { id: key.id, version: saved.get(key.id)?.version });
          if (code) return notMade(code);
          settled(key.id);
          return { text: removed(row.id === "custom" ? key.label : row.name, await load()) };
        },
        true
      ),
  };

  return (
    <div className="keys" data-testid="aik-form" aria-busy={!rows && !lost}>
      <p>
        Bring your own key, and answers with its models go through your account there. An answer that used it says “your key”
        in the small line under it.
      </p>
      <p className="keys-small">Tempo locks your key away and never shows it again, only its last 4 characters.</p>
      {lost && !rows ? (
        <div className="keys-form">
          <p role="alert">Your providers didn’t load.</p>
          <Button onClick={first}>Try again</Button>
        </div>
      ) : !rows ? (
        <output>Loading your providers.</output>
      ) : (
        <>
          {!rows.some((r) => r.connected) && (
            <p data-testid="aik-empty">No key yet. Tempo uses its own AI until you add one.</p>
          )}
          <ul className="keys-list" aria-label="AI providers" ref={list}>
            {rows.map((row) => (
              <Provider
                key={row.id}
                row={row}
                open={open === row.id}
                busy={busy}
                note={note?.row === row.id ? note : undefined}
                saved={saved}
                act={act}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** Settings, "AI providers": one plain list. Practice never calls the server. */
export function AiKeys() {
  const { mock } = useFlow();
  return mock ? <Empty>AI providers are off in practice.</Empty> : <Providers />;
}
