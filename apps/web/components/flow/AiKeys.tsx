import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AiKeyView } from "@/lib/server/ops/ai-keys";
import type { ProviderKey, ProviderRow } from "@/lib/server/ops/flow/keys";
import { type FailureCode, type FlowArea, fail, reason } from "@/lib/insforge/flow/contract";
import { callFlow } from "@/lib/insforge/flow/operations";
import { Button, Empty, Field, useFlow, value } from "./ui";

/** What the list does not say: a custom key's address, and the version that a change sends back. */
type Saved = Pick<AiKeyView, "id" | "base_url" | "version" | "as_sent" | "models" | "label" | "provider" | "hint">;
type Answer = Record<string, unknown> & { code?: string; ok?: boolean; reason?: string };
/** What the person typed, and the field that a failure is about. */
type FieldName = "key" | "models" | "address";
/** One line about what just happened, on the row it happened to. `item` is the saved key it is about, if there is one. */
export type Note = { row: string; text: string; wrong?: boolean; field?: FieldName; item?: string };
type Said = Omit<Note, "row">;

/** Every request that carries a key goes to this address. An answer in our own words comes back with a code. */
export const callKeys = (op: string, input: Record<string, unknown> = {}) => send(op, input);
/**
 * The same, for the person whose screen this is. After somebody else signed in, in another tab, the server refuses it
 * before a key is tried or saved.
 */
export const keysOf = (expectedUser: string) => (op: string, input: Record<string, unknown> = {}) =>
  send(op, { ...input, expectedUser });
async function send(op: string, input: Record<string, unknown>): Promise<Answer> {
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
  first_words: "Before you test a key, review how AI works in Settings → Privacy.",
  notice_unavailable: "We couldn’t check your AI choice. Try again in a moment.",
  unreachable: "We couldn’t reach the provider. Check the connection, then try again in a moment.",
  missing: "That key is no longer here. The list is up to date again.",
  stale: "This key changed since you opened it. Here it is as it is now.",
  bad_url: "That address can’t be used. Use a public address that starts with https://.",
  bad_input: "Something is missing or too long. A key has no spaces inside.",
  sealed_broken: "This saved key can’t be opened any more. Replace it with a new one.",
  no_server_key: "Your own keys can’t be saved on this copy of Tempo yet.",
  session: "Somebody else is signed in now. Reload this page before you change a key. Nothing was saved.",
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
const ELSEWHERE = "The key you sent before was changed somewhere else. Nothing was saved now.";
const REPLACED = `${ELSEWHERE} To use what you typed, press Replace on that key.`;
const modelsOf = (models: unknown) =>
  (Array.isArray(models) ? models : String(models ?? "").split(/[,\n]/)).map((m) => String(m).trim()).filter(Boolean);
/** True when the open form asks for more than a new key: models, name, provider or address. */
function beyondKey(input: Record<string, unknown>, row: Saved) {
  if (modelsOf(input.models).join("\0") !== modelsOf(row.models).join("\0")) return true;
  if (String(input.label ?? "") !== String(row.label ?? "")) return true;
  if (input.provider && row.provider && String(input.provider) !== String(row.provider)) return true;
  if (input.baseUrl && String(input.baseUrl) !== String(row.base_url ?? "")) return true;
  return false;
}
const onlyKey = (row: Saved) =>
  `${ELSEWHERE} Replace on that key changes only the key; its models stay: ${modelsOf(row.models).join(", ")}. To use what you typed, press “Save it as a new key”.`;
const GONE =
  "The key you sent before was removed somewhere else. Nothing was saved now. To connect it again, press “Save it as a new key”.";
const UNREAD = "Connected. The list could not be read. Read it again";
/** The form was changed after it was sent. `row` is what is saved. The form may hold the same again, so no word about that. */
export const newer = (row: Pick<Saved, "hint" | "models">) =>
  `Your key that ends in ${row.hint}, for ${row.models.join(", ")}, is saved. This form was edited after you last sent it.`;
const PRACTICE = "This copy of Tempo answers with a practice model, so the key was not tried.";

type Call = (op: string, input?: Record<string, unknown>) => Promise<Answer>;
/**
 * The number of one open form, how often it was sent, and whether an answer to it was lost on the way.
 * `spent`: somebody changed or removed what it made, so it never writes again. Only its own KeyForm holds it.
 */
export type Submission = { id: string; turn: number; lost: boolean; spent?: boolean };
export const submission = (): Submission => ({ id: crypto.randomUUID(), turn: 0, lost: false });

/** Tries a key before it is saved. The code when it does not work, or null. */
async function refused(call: Call, input: Record<string, unknown>) {
  const { ok, reason: because, code } = await call("test", input);
  if (ok) return { practice: false, wrong: null };
  if (because === "practice") return { practice: true, wrong: null };
  return { practice: false, wrong: String(code ?? because) };
}

/**
 * Tries a new key, then saves it. The number stays the same, also when the person changes the form: only KeyForm takes
 * a new one. The database makes one row for a number, and decides alone, in the statement that writes:
 * the same form again is the key that is there; a changed form takes the place of what this same form made (`replaced`);
 * and when somebody else changed or removed that row, nothing is written (`changed`), however often the form is sent.
 * `code` is set when the server did not make the change.
 */
export async function connect(
  form: Submission,
  input: Record<string, unknown>,
  call: Call = callKeys
): Promise<{ next: Submission; code?: string; said?: Said; stays?: boolean }> {
  const sent = async () => ((await call("list")).keys as Saved[]).find((k) => k.id === form.id);
  // Hosted add already tests the key. A second try from the page would spend the same check twice.
  const hosted = process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS === "1";
  let practice = false;
  if (!hosted) {
    const tried = await refused(call, input);
    practice = tried.practice;
    if (tried.wrong === "session") return { next: form, code: tried.wrong };
    if (tried.wrong) {
      const there = form.lost ? await sent() : undefined;
      const rest = !there ? "Nothing was saved." : there.as_sent ? "What you sent before was saved after all. It stays until a new try works." : ELSEWHERE;
      const text = `${why(tried.wrong, firstModel(String(input.models)))} ${rest}`;
      const field = fieldFor(tried.wrong, input.provider === "custom" ? ["key", "models", "address"] : ["key", "models"]);
      return { next: form, stays: Boolean(there), said: { text, wrong: true, field } };
    }
  }
  const working = practice ? PRACTICE : "The key works.";
  // Until an answer comes, nobody knows whether it was saved.
  form.lost = true;
  form.turn += 1;
  const added = await call("add", { ...input, once: form.id, turn: form.turn });
  const { code, replaced } = added;
  // Somebody else is signed in. The list is refused as well, so it is not asked.
  if (code === "session") return { next: form, code };
  if (hosted && (code || (added.reason && added.reason !== "practice"))) {
    const wrong = String(code ?? added.reason);
    const there = await sent();
    const rest = !there ? "Nothing was saved." : there.as_sent ? "What you sent before was saved after all. It stays until a new try works." : ELSEWHERE;
    const text = `${why(wrong, firstModel(String(input.models)))} ${rest}`;
    const field = fieldFor(wrong, input.provider === "custom" ? ["key", "models", "address"] : ["key", "models"]);
    return { next: { ...form, lost: false }, stays: Boolean(there), said: { text, wrong: true, field } };
  }
  if (code === "changed") {
    const there = await sent();
    const text = !there ? GONE : beyondKey(input, there) ? onlyKey(there) : REPLACED;
    return { next: { ...form, spent: true }, stays: true, said: { text, wrong: true } };
  }
  if (code) return { next: { ...form, lost: false }, code };
  if (replaced)
    return { next: form, said: { text: `Connected. What you sent before was saved too, and this took its place. ${working}` } };
  return { next: form, said: { text: practice ? `Saved. ${working}` : `Connected. ${working}` } };
}

const firstModel = (models: string) => models.split(/[,\n]/).map((m) => m.trim()).find(Boolean) ?? "";

type Typed = { label?: string; key: string; models: string; baseUrl?: string };
/** What a form gives with a send. */
type Sender = {
  /** The number to send with. Called when the send really starts. */
  begin: () => Submission;
  /** False once the form was closed or another one opened. A late answer then says nothing in the form that is there now. */
  open: () => boolean;
  /** True once something in the form was changed after it was sent. */
  changed: () => boolean;
};
/** `list`: it is in, and this is the list that was read after it. `unread`: it is in, and the list could not be read. */
type Sent = { next?: Submission; list?: Map<string, Saved>; unread?: boolean };

export function KeyButtons({ busy, apart }: { busy: boolean; apart: boolean }) {
  return (
    <>
      <Button type="submit" className="primary" aria-disabled={busy || undefined}>
        {busy ? "Trying the key…" : "Try it and connect"}
      </Button>
      {apart && (
        <Button type="submit" data-new="" aria-disabled={busy || undefined}>
          Save it as a new key
        </Button>
      )}
    </>
  );
}

/**
 * One open form, and all that is known about sending it. Closing it, opening another provider or a finished save ends
 * this instance, and its number with it.
 * Works on a phone and with a screen reader: the words say the state, never only a colour.
 */
function KeyForm({
  name,
  custom,
  another,
  busy,
  note,
  saved,
  replaced,
  send,
  done,
}: {
  name: string;
  custom: boolean;
  another: boolean;
  busy: boolean;
  note?: Note;
  saved: Map<string, Saved>;
  /** The saved key whose Replace just worked on this row. */
  replaced?: { id: string };
  send: (typed: Typed, from: Sender) => Promise<Sent>;
  done: () => void;
}) {
  const [first] = useState(submission);
  const mine = useRef(first);
  const here = useRef(false);
  const element = useRef<HTMLFormElement>(null);
  /** The save worked, and the list could not be read after it. This is the old list, which says nothing about the save. */
  const unread = useRef<Map<string, Saved>>(undefined);
  /** Something in the form was changed after it was sent. Only that, never what was typed. */
  const changed = useRef(false);
  /** The save that these words are newer than. */
  const [older, setOlder] = useState<string>();
  /** Somebody else changed what this form made. It can still be saved as a key of its own, when the person says so. */
  const [apart, setApart] = useState(false);
  // As it was when the form opened, so no new field appears under someone's hands.
  const [lead] = useState(custom || another);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  function typed(): Typed {
    const data = new FormData(element.current!);
    return {
      ...(lead && { label: value(data, "label") }),
      key: value(data, "key"),
      models: value(data, "models"),
      ...(custom && { baseUrl: value(data, "address") }),
    };
  }
  /** The save worked, and the list was read after it. The form ends, unless it holds words that were not sent. */
  function landed() {
    unread.current = undefined;
    if (changed.current) setOlder(mine.current.id);
    else done();
  }
  // The list was read after all, and the key that this form made is in it.
  useEffect(() => {
    if (unread.current && unread.current !== saved && saved.has(mine.current.id)) landed();
  });
  // The person replaced the key that this form made. Does the form, as it is now, still ask for more than that?
  const compared = useRef(replaced);
  useEffect(() => {
    if (!replaced || compared.current === replaced) return;
    compared.current = replaced;
    const row = replaced.id === mine.current.id && saved.get(replaced.id);
    if (!row) return;
    mine.current = { ...mine.current, spent: true };
    setApart(beyondKey({ label: row.label, ...typed() }, row));
  });
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const asNew = (event.nativeEvent as SubmitEvent).submitter?.dataset.new !== undefined;
    const { next, list, unread: old } = await send(typed(), {
      begin() {
        // The only place where an open form takes a new number: once, when the person leaves a conflict.
        if (asNew && mine.current.spent) mine.current = submission();
        unread.current = undefined;
        changed.current = false;
        setOlder(undefined);
        return mine.current;
      },
      open: () => here.current,
      changed: () => changed.current,
    });
    if (next) mine.current = next;
    if (next?.spent) setApart(true);
    if (old) unread.current = saved;
    if (list) landed();
  }
  const made = older && saved.get(older);
  return (
    <form
      className="keys-form"
      onSubmit={submit}
      onInput={() => {
        changed.current = true;
      }}
      ref={element}
    >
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
        <output className="keys-small">{made && newer(made)}</output>
      </div>
      <KeyButtons busy={busy} apart={apart} />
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
  replace: (key: string, open: () => boolean) => Promise<boolean>;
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
    // This one form. If it was closed and opened again since, that is another one, and it stays.
    const form = event.currentTarget;
    const open = () => form.isConnected;
    if ((await replace(value(new FormData(form), "key"), open)) && open()) close("replace");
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
          <span className="keys-small">Only the key changes. Models: {item.models.join(", ")}</span>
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
  add: (row: ProviderRow, typed: Typed, from: Sender) => Promise<Sent>;
  test: (row: ProviderRow, key: ProviderKey) => void;
  replace: (row: ProviderRow, key: ProviderKey, secret: string, open: () => boolean) => Promise<boolean>;
  remove: (row: ProviderRow, key: ProviderKey) => void;
  read: (id: string) => void;
};

type PanelProps = { row: ProviderRow; busy: boolean; note?: Note; saved: Map<string, Saved>; act: RowActions };

/** What an open line holds. It starts anew each time the line opens. */
function Panel({ row, busy, note, saved, act }: PanelProps) {
  const custom = row.id === "custom";
  // `n` is one opened form. It stays on the page until its key is in, also when the row turns out to be connected already.
  const [form, setForm] = useState({ n: 0, open: !row.connected });
  if (!row.connected && !form.open) setForm({ ...form, open: true });
  const [replaced, setReplaced] = useState<{ id: string }>();
  const ways = row.ways.includes("key");
  return (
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
              replace={async (secret, open) => {
                const right = await act.replace(row, item, secret, open);
                if (right) setReplaced({ id: item.id });
                return right;
              }}
              remove={() => act.remove(row, item)}
            />
          ))}
        </ul>
      )}
      {!row.connected && !row.ways.length && <p>{WORDS.no_server_key}</p>}
      {custom && ways && form.open && <p>For any provider that works like OpenAI’s chat address. It has to be public.</p>}
      {ways && form.open && (
        <KeyForm
          key={form.n}
          name={row.name}
          custom={custom}
          another={row.connected}
          busy={busy}
          note={note?.item ? undefined : note}
          saved={saved}
          replaced={replaced}
          send={(typed, from) => act.add(row, typed, from)}
          done={() => setForm({ n: form.n + 1, open: false })}
        />
      )}
      {ways && !form.open && (
        <Button className="link" onClick={() => setForm({ ...form, open: true })}>
          Add another key
        </Button>
      )}
    </>
  );
}

/** One provider: a line that opens. */
export function Provider({
  row,
  open,
  busy,
  note,
  saved,
  unread,
  act,
}: PanelProps & { open: boolean; unread?: boolean }) {
  const custom = row.id === "custom";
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
        {open && <Panel row={row} busy={busy} note={note} saved={saved} act={act} />}
        {/* Always in the page, so a screen reader hears the words when they come. */}
        <output id={`keys-note-${row.id}`} className="keys-note" data-wrong={note?.wrong || undefined}>
          {note?.text}
        </output>
        {unread && (
          <Button onClick={() => act.read(row.id)} aria-disabled={busy || undefined}>
            Read it again
          </Button>
        )}
      </div>
    </li>
  );
}

function Providers() {
  const { run, uid } = useFlow();
  const callKeys = useMemo(() => keysOf(uid), [uid]);
  const [rows, setRows] = useState<ProviderRow[]>();
  const [saved, setSaved] = useState<Map<string, Saved>>(new Map());
  const [lost, setLost] = useState(false);
  const [open, setOpen] = useState<string>();
  const [note, setNote] = useState<Note>();
  const [busy, setBusy] = useState(false);
  /** State is one draw late for the second of two quick taps. This is not. */
  const working = useRef(false);
  /** The row whose save worked, and whose list could not be read after it. */
  const [unread, setUnread] = useState<string>();
  const list = useRef<HTMLUListElement>(null);
  /** The row to take the person to after the next draw: it may have moved. */
  const follow = useRef<string>(undefined);

  const load = useCallback(async () => {
    // The versions first. If a key changes between the two, the version is the older one, and it is `stale` when it is used.
    const mine = await callKeys("list");
    const { providers } = await callFlow<{ providers: ProviderRow[] }>("keys" as FlowArea, "providers");
    const kept = new Map((mine.keys as Saved[]).map((k) => [k.id, k]));
    setSaved(kept);
    setRows(providers);
    setLost(false);
    setUnread(undefined);
    return { providers, saved: kept };
  }, [callKeys]);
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

  /**
   * One thing at a time. `work` returns the words for the row, and whether it went well. When `here` says that the form
   * they are about is not open any more, nobody hears them and the focus stays where the person is.
   */
  async function change(row: string, work: () => Promise<Said>, focus = () => false, here = () => true) {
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
    if (here()) {
      if (focus() && !said.wrong) follow.current = row;
      setNote({ row, ...said });
    }
    working.current = false;
    setBusy(false);
    return !said.wrong;
  }
  /** The version that the person sees. A key without one was added after the list was read: 0 is always `stale`. */
  const version = (id: string) => saved.get(id)?.version ?? 0;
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
    async add(row, typed, from) {
      const out: Sent = {};
      await change(
        row.id,
        async () => {
          const input = { ...typed, label: typed.label || row.name, provider: row.id };
          const { next, code, said, stays } = await connect(from.begin(), input, callKeys);
          out.next = next;
          if (code || !said) {
            const has: FieldName[] = row.id === "custom" ? ["key", "models", "address"] : ["key", "models"];
            return { ...(await notMade(String(code))), field: fieldFor(code, has) };
          }
          if (said.wrong) {
            if (stays) await load();
            return said;
          }
          try {
            out.list = (await load()).saved;
            return said;
          } catch (error) {
            problem(error);
            setUnread(row.id);
            out.unread = true;
            return { text: UNREAD };
          }
        },
        // Somebody who is typing in the form again stays there.
        () => !from.changed(),
        from.open
      );
      return out;
    },
    test: (row, key) =>
      void change(row.id, async () => {
        const { ok, reason: because, code } = await callKeys("test", { id: key.id });
        if (ok) return { text: `${key.label} works.` };
        if (because === "practice") return { text: PRACTICE };
        if (because === "missing") return notMade(because);
        return { text: why(code ?? because, key.models[0]), wrong: true };
      }),
    replace: (row, key, secret, open) =>
      change(row.id, async () => {
        const item = key.id;
        const hosted = process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS === "1";
        let practice = false;
        if (!hosted) {
          const tried = await refused(callKeys, { id: item, key: secret });
          practice = tried.practice;
          if (tried.wrong) return { text: `${why(tried.wrong, key.models[0])} The old key stays.`, wrong: true, field: open() ? fieldFor(tried.wrong, ["key"]) : undefined, item };
        }
        const replaced = await callKeys("replace", { id: item, key: secret, version: version(item) });
        const { code } = replaced;
        if (hosted && (code || (replaced.reason && replaced.reason !== "practice")))
          return { text: `${why(code ?? replaced.reason, key.models[0])} The old key stays.`, wrong: true, field: open() ? fieldFor(code ?? replaced.reason, ["key"]) : undefined, item };
        if (code) return { ...(await notMade(code)), field: open() ? fieldFor(code, ["key"]) : undefined, item };
        await load();
        return { text: practice ? `Replaced. ${PRACTICE}` : "Replaced. The new key works." };
      }),
    read: (id) =>
      void change(id, async () => {
        await load();
        return { text: "Connected. The key works." };
      }),
    remove: (row, key) =>
      void change(
        row.id,
        async () => {
          const { code } = await callKeys("remove", { id: key.id, version: version(key.id) });
          if (code) return notMade(code);
          return { text: removed(row.id === "custom" ? key.label : row.name, (await load()).providers) };
        },
        () => true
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
                unread={unread === row.id}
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
