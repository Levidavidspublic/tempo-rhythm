import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AudioLines, ChevronDown, ListChecks, MessagesSquare, Workflow } from "lucide-react";
import { answerName, available, jobs, services, type Choices, type Job } from "@/lib/ai/answers";
import type { AiKeyView } from "@/lib/server/ops/ai-keys";
import { keysOf, why } from "./AiKeys";
import { Drafts } from "./Pages";
import { Button, Field, Select, To, useFlow, value } from "./ui";

const icons = { chat: MessagesSquare, plans: ListChecks, voice: AudioLines, agents: Workflow };
type State = { choices: Choices; keys: AiKeyView[]; fresh: string[] };
const empty: State = { choices: {}, keys: [], fresh: [] };

// Keep secrets only in this mounted screen. Each job/provider form owns its retry identity.
type Draft = { once: string; turn: number; fields?: FormData };

function RemoveKey({ busy, remove }: { busy: boolean; remove: () => void }) {
  const [asking, ask] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (asking) keep.current?.focus();
  }, [asking]);
  return <>
    {!asking && <Button ref={trigger} className="text" disabled={busy} onClick={() => ask(true)}>Remove key</Button>}
    {asking && <>
      <span>Remove this key?</span>
      <Button ref={keep} onClick={() => {
        ask(false);
        requestAnimationFrame(() => trigger.current?.focus());
      }}>Keep it</Button>
      <Button onClick={() => { ask(false); remove(); }}>Yes, remove it</Button>
    </>}
  </>;
}

const accounts = process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS === "1";
const ways = process.env.NEXT_PUBLIC_TEMPO_PART_WAYS === "1";
const ownFirst = accounts || ways;
const { tempo: builtIn, ...providers } = services;

function options(name: Job) {
  const list = ownFirst ? { ...providers, tempo: builtIn } : services;
  return Object.fromEntries(Object.entries(list).filter(([id]) => name !== "voice" || available(name, id).length));
}

/** A refusal of the person's own settings brings its own words. */
const said = (out: Record<string, unknown>, model = "") =>
  typeof out.message === "string" ? out.message : why(out.reason ?? out.code, model);

export function WhoAnswers() {
  const { mock, account, uid } = useFlow();
  const callKeys = useMemo(() => keysOf(uid), [uid]);
  const session = useContext(Drafts);
  const tab = ownFirst ? session : null;
  // Only public labels, provider and model selections go in the account's tab draft.
  // Passwords and endpoint URLs stay in the mounted form.
  function remember(scope: string, fields?: Record<string, string>, title = "") {
    if (!tab) return;
    if (fields || title) tab.pages.set(scope, { title, body: "", inline: "", base: { title: "", body: "" }, fields });
    else tab.pages.delete(scope);
    tab.flush();
  }
  const [data, setData] = useState<State | null>(mock ? empty : null);
  const [failed, setFailed] = useState(false);
  const [job, edit] = useState<Job>();
  const [provider, setProvider] = useState("tempo");
  const [model, setModel] = useState("");
  const [keyId, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, say] = useState("");
  const result = useRef<HTMLOutputElement>(null);
  useEffect(() => {
    if (note && !busy) result.current?.scrollIntoView({ block: "nearest" });
  }, [busy, note]);
  const drafts = useRef(new Map<string, Draft>());
  const formId = job + "/" + provider;
  function draft() {
    let current = drafts.current.get(formId);
    if (!current) {
      current = { once: crypto.randomUUID(), turn: 0 };
      drafts.current.set(formId, current);
    }
    return current;
  }
  const restore = useCallback((form: HTMLFormElement | null) => {
    if (!form) return;
    const label = form.elements.namedItem("label");
    if (label instanceof HTMLInputElement && tab) {
      label.value = tab.pages.get("settings:label:" + formId)?.title ?? "";
    }
    drafts.current.get(formId)?.fields?.forEach((value, name) => {
      const field = form.elements.namedItem(name);
      if (field instanceof HTMLInputElement) field.value = String(value);
    });
  }, [formId, tab]);
  const lock = useRef(false);
  const load = useCallback(async () => {
    if (mock) return empty;
    const [list, settings] = await Promise.all([callKeys("list"), callKeys("settings")]);
    if (!Array.isArray(list.keys) || !settings.choices) throw new Error();
    const next = { keys: list.keys as AiKeyView[], choices: settings.choices as Choices, fresh: settings.fresh as string[] };
    setData(next);
    return next;
  }, [mock, callKeys]);
  useEffect(() => { void load().catch(() => setFailed(true)); }, [load]);

  async function run(action: () => Promise<string>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    say("");
    try { say(await action()); }
    catch { say("I couldn’t check that change. Reload to see what was saved."); }
    finally { lock.current = false; setBusy(false); }
  }
  if (!data) return failed ? <p role="alert">Your choices didn’t load. <Button onClick={() => run(async () => { await load(); return ""; })}>Try again</Button></p> : <output>Loading your choices…</output>;
  const { choices, keys, fresh } = data;
  const matching = keys.filter(k => k.provider === provider);
  const key = matching.find(k => k.id === keyId);
  const tempo = provider === "tempo";
  const custom = provider === "custom";
  const models = job ? available(job, provider, key?.models) : [];
  const selected = model || models[0];
  const valid = models.includes(selected) && (!custom || fresh.includes(keyId));
  const ref = { id: key?.id, version: key?.version };
  const others = keys.filter(k => !Object.hasOwn(services, k.provider));
  function chooseProvider(next: string, id?: string, exact = "", opening = false) {
    setProvider(next);
    const nextKey = keys.find(k => k.provider === next && (id === undefined || k.id === id));
    setKey(nextKey?.id ?? "");
    setModel(exact);
    say("");
    if (job && !opening) remember("settings:choice:" + job, { provider: next, model: exact, keyId: nextKey?.id ?? "" });
    if (!(ownFirst && opening) && next === "custom" && nextKey && !fresh.includes(nextKey.id)) void refresh(nextKey.id, nextKey.version);
  }
  const refresh = (id: string, version: number) => run(async () => {
    const out = await callKeys("discover", { id, version });
    if (!out.models) return said(out);
    await load();
    return "The model list is up to date.";
  });
  return (
    <div className="who">
      {ownFirst ? <>
        <h2>Use your own account or key</h2>
        <p>You pay your provider through your plan or by use, including any charges for tests.</p>
        {!mock && !account.access?.isAgent && accounts && <To screen="settings" id="accounts">Manage your accounts</To>}
        {!mock && !account.access?.isAgent && ways && <To screen="integrations">Connect your tools and agents</To>}
        <h2>Tempo AI</h2>
        <p>No setup needed. Tempo covers built-in answers within its limits.</p>
        <p>Open a job to choose who answers it. Your choice changes only when you save.</p>
      </> : <p>Choose who handles each job. Your provider may charge for answers and tests.</p>}
      {mock && <p>AI providers are off in practice. You can explore the choices.</p>}
      {(Object.keys(jobs) as Job[]).map(name => {
        const saved = choices[name];
        const shown = saved?.provider === "missing" ? "Key removed or changed"
          : !saved && (name === "plans" || name === "agents") ? "Tempo"
          : answerName(saved?.provider ?? "tempo", saved?.model ?? "quick");
        const savedKey = keys.find(k => k.id === saved?.id && k.version === saved?.version);
        const Icon = icons[name];
        const open = name === job;
        return <div className="who-job" key={name}>
          <Button className="who-row text" aria-expanded={open} disabled={busy} onClick={() => {
            edit(open ? undefined : name);
            const current = saved?.provider === "missing" ? undefined : saved;
            if (open) return;
            const list = options(name);
            const pending = tab?.pages.get("settings:choice:" + name)?.fields;
            const first = keys.find(k => Object.hasOwn(list, k.provider));
            if (pending && Object.hasOwn(list, pending.provider)) {
              chooseProvider(pending.provider, pending.keyId, pending.model, true);
            } else if (ownFirst && !current) {
              // Nothing is saved, or the key is gone. A saved choice, also Tempo, opens as it is.
              chooseProvider(first?.provider ?? Object.keys(list)[0], first?.id, "", true);
            } else {
              chooseProvider(current?.provider ?? "tempo", current?.id ?? undefined, current?.model, true);
            }
          }}>
            <Icon aria-hidden="true" />
            <strong>{jobs[name]}</strong>
            <span dir="auto">{shown}{savedKey && " · " + savedKey.label}</span>
            <ChevronDown aria-hidden="true" />
          </Button>
          {open && <div className="who-editor">
            {name === "voice" && <p>Read answers aloud. Tempo uses your browser’s voice. Deep reads more slowly. Google creates audio from the answer.</p>}
            <Select label="Provider" disabled={busy} value={provider}
              items={options(name)} aria-describedby={ownFirst ? "provider-note" : undefined}
              onChange={e => chooseProvider(e.target.value)} />
            {ownFirst && <p id="provider-note">Choose your provider or select Tempo for built-in answers.</p>}
            {!tempo && matching.length > 0 && <Select label="Key" aria-describedby={ownFirst ? "key-note" : undefined} disabled={busy} value={keyId || "new"}
              items={Object.fromEntries([...matching.map(k => [k.id, k.label + " · …" + k.hint]), ["new", "Add another key"]])}
              onChange={e => chooseProvider(provider, e.target.value === "new" ? "" : e.target.value)} />}
            {ownFirst && !tempo && matching.length > 0 && <p id="key-note">Choose a saved key or add another one for this job.</p>}
            {!tempo && !key && !mock && <form className="who-editor" key={formId} ref={restore}
              onInput={event => { draft().fields = new FormData(event.currentTarget); }}
              onSubmit={event => {
                event.preventDefault();
                const fields = new FormData(event.currentTarget);
                void run(async () => {
                  const current = draft();
                  current.fields = fields;
                  const out = await callKeys("add", { provider, once: current.once, turn: ++current.turn, key: value(fields, "key"),
                    label: value(fields, "label"),
                    ...(custom ? { baseUrl: value(fields, "address"), discover: true } : { models: available("chat", provider) }) });
                  if (out.code === "changed") return "This key was changed or removed in another tab. Your entry is still here.";
                  if (typeof out.id !== "string") return said(out);
                  await load();
                  drafts.current.delete(formId);
                  remember("settings:label:" + formId);
                  remember("settings:choice:" + name, { provider, model: "", keyId: out.id });
                  setKey(out.id);
                  return "Key saved. Choose a model and save this job.";
                });
            }}>
              <Field label="Name" aria-describedby={ownFirst ? "label-note" : undefined} name="label" onChange={event => {
                remember("settings:label:" + formId, undefined, event.target.value);
              }} placeholder="Work" maxLength={80} required pattern={".*\\S.*"} disabled={busy} />
              {ownFirst && <p id="label-note">Give this key a name you’ll recognise later.</p>}
              {custom && <Field label="OpenAI-compatible address" aria-describedby={ownFirst ? "address-note" : undefined} type="url" pattern="https://.+" name="address" placeholder="https://example.org/v1" required disabled={busy} />}
              {ownFirst && custom && <p id="address-note">Enter the HTTPS address your provider gives you for model requests.</p>}
              <Field label="API key" aria-describedby={ownFirst ? "secret-note" : undefined} type="password" name="key" autoComplete="new-password" minLength={5} required disabled={busy} />
              <p id={ownFirst ? "secret-note" : undefined}>Tempo encrypts your key and shows only the last four characters.</p>
              <Button type="submit" disabled={busy}>{custom ? "Save key and load models" : "Save key"}</Button>
            </form>}
            {custom && key && <div className="line">
              <bdi>{key.base_url}</bdi>
              <Button disabled={busy} onClick={() => refresh(key.id, key.version)}>Refresh models</Button>
              {!fresh.includes(key.id) && <span>Refresh to check today’s models.</span>}
            </div>}
            {(tempo || key || mock) && models.length > 0 && <Select label="Model" aria-describedby={ownFirst ? "model-note" : undefined} disabled={busy} value={selected}
              items={Object.fromEntries([...(!valid ? [[selected, selected + " · unavailable"]] : []),
                ...models.map(id => [id, tempo ? id === "quick" ? "Quick" : "Deep" : id])])}
              onChange={e => {
                setModel(e.target.value);
                remember("settings:choice:" + name, { provider, model: e.target.value, keyId });
                say("");
              }} />}
            {ownFirst && (tempo || key || mock) && models.length > 0 && <p id="model-note">Choose the model you want to use for this job.</p>}
            {!mock && (tempo || key) && <div className="line">
              <Button className="primary" disabled={busy || !valid} onClick={() => run(async () => {
                const out = await callKeys("choose", { job, provider, model: selected, ...ref });
                if (!out.choices) return why(out.code);
                remember("settings:choice:" + name);
                setData({ ...data, choices: out.choices as Choices });
                return jobs[name] + " now uses " + answerName(provider, selected) + ".";
              })}>Save choice</Button>
              {key && <>
                <Button aria-description={ownFirst ? "A test sends a short request that your provider may charge for." : undefined} disabled={busy || !valid} onClick={() => run(async () => {
                  const out = await callKeys("test", { ...ref, job, model: selected });
                  return out.ok ? "Your key works with " + selected + "." : said(out, selected);
                })}>Test key</Button>
                <RemoveKey key={key.id} busy={busy} remove={() => run(async () => {
                  const out = await callKeys("remove", ref);
                  if (out.code) return why(out.code);
                  await load();
                  remember("settings:choice:" + name);
                  setKey("");
                  setModel("");
                  return "Key removed. Jobs that used it will wait for your choice.";
                })} />
              </>}
            </div>}
            <output ref={result}>{busy ? "Working…" : note}</output>
          </div>}
        </div>;
      })}
      {!ownFirst && process.env.NEXT_PUBLIC_TEMPO_PART_LOCAL !== "1" &&
        <p className="who-later">On this computer · Coming later</p>}
      {others.length > 0 && <details>
        <summary>Other saved keys</summary>
        {others.map(item => <div key={item.id} className="line">
          <bdi>{item.label} · …{item.hint}</bdi>
          <RemoveKey busy={busy} remove={() => run(async () => {
            const out = await callKeys("remove", { id: item.id, version: item.version });
            if (out.code) return why(out.code);
            await load();
            return "Key removed.";
          })} />
        </div>)}
        {!job && <output ref={result}>{note}</output>}
      </details>}
    </div>
  );
}
