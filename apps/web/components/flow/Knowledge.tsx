import { findWikiLinks, titleKey } from "@tempo/utils/src/wiki-links";
import { parseTempoBlocks } from "@tempo/utils/src/blocks";
import { projectPageText } from "@tempo/utils";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Help, useHelpGate } from "@/components/coach-crisis/Help";
import { usePlannerText } from "./Pages";
import getInsforgeClient from "@/lib/insforge/client";
import { uuid, type Tables } from "@/lib/insforge/flow/contract";
import { Button, Context, Field, Select, To, useFlow } from "./ui";
import { Explore } from "./Explore";
import { relationships, startingFilters, type StartingFilter } from "./relationships";
import { aboutMinutes } from "@/lib/ai/coach-stuck";
import { coachGuard, domainStep, routeGuard, type CoachStep } from "./domainCoach";
import { TaskDomains } from "./Tasks";
import type { Screen } from "./routes";

const colors = { Indigo: "accent", Slate: "ink-muted", Ink: "ink", Clay: "danger" };
type Domain = { id: string; name: string; color: keyof typeof colors; paused: boolean };
type Choices = { domains: Domain[]; assigned: Record<string, string> };
type Label = { kind: "room" | "agent" | "source"; id: string; title: string; parent?: string };
type Thing = {
  key: string;
  title: string;
  kind: string;
  text?: string;
  open?: boolean;
  screen?: Screen;
  id?: string;
  parent?: string;
};
type Link = { key: string; why: string };
const blank: Choices = { domains: [], assigned: {} };

export function graph(rows: Partial<Tables>, labels: Label[] = [], choices: Choices = blank) {
  const things = new Map<string, Thing>();
  const links = new Map<string, Link[]>();
  const add = (thing: Thing) => {
    things.set(thing.key, thing);
  };
  function join(a: string, b: string, why: string, reverse: string) {
    if (a === b || !things.has(a) || !things.has(b)) return;
    for (const [from, key, reason] of [
      [a, b, why],
      [b, a, reverse],
    ] as const) {
      const edges = links.get(from) ?? [];
      edges.push({ key, why: reason });
      links.set(from, edges);
    }
  }
  const names = new Map<string, string | null>();
  for (const n of rows.notes ?? []) {
    const key = "note:" + n._id,
      name = titleKey(n.title);
    names.set(name, names.has(name) ? null : key);
    const project = n.pageType === "project";
    add({
      key,
      kind: project ? "project" : "note",
      title: n.title,
      text: projectPageText(n.body).searchText,
      screen: project ? "project" : "page",
      id: n._id,
    });
  }
  for (const t of rows.tasks ?? []) {
    add({
      key: "task:" + t._id,
      kind: "task",
      title: t.title,
      text: t.description ?? "",
      open: t.status === "todo" || t.status === "in_progress",
      screen: "tasks",
      id: t._id,
    });
  }
  for (const t of rows.tasks ?? []) {
    if (t.projectId)
      join("task:" + t._id, "note:" + t.projectId, "Part of project", "Project task");
    if (t.parentTaskId)
      join("task:" + t._id, "task:" + t.parentTaskId, "Subtask of", "Has subtask");
  }
  for (const g of rows.goals ?? [])
    add({
      key: "goal:" + g._id,
      kind: "goal",
      title: g.title,
      text: g.description ?? "",
      screen: "goals",
      id: g._id,
      open: !g.status || g.status === "active",
    });
  for (const h of rows.habits ?? [])
    add({ key: "habit:" + h._id, kind: "habit", title: h.name, screen: "habits", id: h._id });
  for (const l of labels)
    add({
      key: l.kind + ":" + l.id,
      kind: l.kind,
      title: l.title,
      screen: l.kind === "source" ? undefined : "room",
      id: l.parent ?? l.id,
    });
  for (const l of labels)
    if (l.parent) join("agent:" + l.id, "room:" + l.parent, "Works in", "Room agent");
  const sources = new Map<string, string | null>();
  for (const source of labels)
    if (source.kind === "source") {
      const name = titleKey(source.title);
      sources.set(name, sources.has(name) ? null : "source:" + source.id);
    }
  for (const n of rows.notes ?? []) {
    const from = "note:" + n._id;
    const refs = new Set<string>();
    for (const w of findWikiLinks(n.body)) {
      const key = names.get(titleKey(w.title));
      if (key) refs.add(key);
    }
    const prose = parseTempoBlocks(n.body)
      .filter((part) => part.kind === "markdown")
      .map((part) => part.source)
      .join("\n");
    for (const m of prose.matchAll(/\]\(\/notes\/([\da-f-]+)(?:#[^()\s]+)?\)/gi))
      refs.add("note:" + m[1].toLowerCase());
    for (const key of refs) join(from, key, "Links to", "Linked from");
    // Only explicit labels, never infer a person or decision from free prose.
    for (const line of prose.split("\n")) {
      const match = /^\s*(person|decision|notebook|source):\s*(.+)$/i.exec(line);
      if (!match) continue;
      const kind = match[1].toLowerCase(),
        title = match[2].trim();
      if (!title) continue;
      const key =
        (kind === "source" ? sources.get(titleKey(title)) : undefined) ??
        "label:" + kind + ":" + (kind === "decision" ? from + ":" : "") + titleKey(title);
      if (things.has(key) && links.get(from)?.some((e) => e.key === key)) continue;
      if (!things.has(key))
        add({
          key,
          kind,
          title,
          screen: "page",
          id: n._id,
          parent: kind === "decision" ? from : undefined,
        });
      join(from, key, "Names " + kind, "Named in");
    }
  }
  for (const d of choices.domains) {
    add({ key: "domain:" + d.id, title: d.name, kind: "domain", id: d.id });
  }
  for (const [key, id] of Object.entries(choices.assigned)) {
    join(key, "domain:" + id, "Filed in", "Contains");
  }
  return { things, links };
}

export function suggestion(item: Thing, choices: Choices) {
  if (item.kind === "domain" || item.parent || item.kind === "person" || choices.assigned[item.key])
    return;
  const matches = choices.domains.filter(
    (d) =>
      !d.paused &&
      titleKey(item.title)
        .split(/\s*[:/·—]\s*/)
        .includes(titleKey(d.name))
  );
  return matches.length === 1 ? matches[0] : undefined;
}

export function useDomains(uid: string, mock: boolean) {
  const enabled = process.env.NEXT_PUBLIC_DOMAINS === "on";
  const [choices, set] = useState(blank);
  const [selected, select] = useState("");
  const [revision, version] = useState(0);
  const [ready, loaded] = useState(mock);
  const [error, warn] = useState("");
  const [busy, saving] = useState(false);
  const lock = useRef(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!enabled || mock) return;
    if (attempt > 0) {
      warn("Reloading domains…");
      loaded(false);
    }
    let active = true;
    async function read() {
      const db = getInsforgeClient()?.database;
      if (!db) throw Error();
      const { data, error } = await db
        .from("life_domains")
        .select("revision,choices")
        .eq("user_id", uid)
        .maybeSingle();
      if (error) throw Error();
      if (!active) return;
      const next: Choices = data?.choices ?? blank;
      if (
        !Array.isArray(next.domains) ||
        !next.assigned ||
        typeof next.assigned !== "object" ||
        Object.values(next.assigned).some((v) => typeof v !== "string") ||
        next.domains.some(
          (d) =>
            !d ||
            typeof d.name !== "string" ||
            typeof d.paused !== "boolean" ||
            typeof d.color !== "string" ||
            typeof d.id !== "string" ||
            !Object.hasOwn(colors, d.color)
        )
      )
        throw Error();
      set(next);
      version(data?.revision ?? 0);
      loaded(true);
      warn("");
    }
    read().catch(() => {
      if (active) warn("Could not load domains.");
    });
    return () => {
      active = false;
    };
  }, [enabled, mock, uid, attempt]);
  async function save(next: Choices) {
    if (lock.current || !ready) return false;
    lock.current = true;
    saving(true);
    try {
      if (!mock) {
        const db = getInsforgeClient()?.database;
        if (!db) throw Error();
        const table = db.from("life_domains");
        const values = { revision: revision + 1, choices: next };
        const write = revision
          ? table.update(values).eq("user_id", uid).eq("revision", revision)
          : table.insert({ ...values, user_id: uid });
        const { data, error } = await write.select("revision");
        if (error || data?.length !== 1 || data[0].revision !== revision + 1) throw Error();
      }
      set(next);
      version(revision + 1);
      warn("");
      return true;
    } catch {
      warn("Save unconfirmed. Reload domains before trying again.");
      return false;
    } finally {
      lock.current = false;
      saving(false);
    }
  }
  const current = choices.domains.find((d) => d.id === selected && !d.paused);
  return {
    enabled,
    choices,
    current,
    select,
    save,
    busy,
    error,
    ready,
    reload: () => retry((n) => n + 1),
  };
}
type Store = ReturnType<typeof useDomains>;


function options(ds: Domain[], label: string) {
  return Object.fromEntries([
    ["all", label],
    ...ds.filter((d) => !d.paused).map((d) => [d.id, d.name]),
  ]);
}

const defaultDomainColor: Domain["color"] = "Indigo";
export const domainDraftDefaults = { name: "", editing: "", color: defaultDomainColor } as const;

function Manager({ store }: { store: Store }) {
  const { choices, save } = store;
  const { domains } = choices;
  const gate = useHelpGate();
  const nameInput = useRef<HTMLInputElement>(null);
  const draft = usePlannerText("domain-name", "", "", domainDraftDefaults);
  const { name, editing } = draft.fields;
  const color = draft.fields.color as Domain["color"];
  const warning = gate.read(name, [name], name);
  const duplicate = domains.some((d) => d.id !== editing && titleKey(d.name) === titleKey(name));
  const reset = draft.clear;
  function move(i: number, by: number) {
    const next = domains.slice();
    next.splice(i + by, 0, ...next.splice(i, 1));
    void save({ ...choices, domains: next });
  }
  return (
    <>
      <h2>Domains</h2>
      <p>
        Name a part of your life or work. Pausing hides it from filters and keeps everything in
        place.
      </p>
      {domains.map((d, i) => (
        <div key={d.id}>
          <h3>
            <span style={{ color: "var(--tp-" + colors[d.color] + ")" }}>●</span> {d.name}
            {d.paused ? " · Paused" : ""}
          </h3>
          <div className="line">
            <Button
              disabled={!!name || !!editing}
              disabledReason="Finish this name or discard the draft first."
              onClick={() => draft.change({ editing: d.id, name: d.name, color: d.color })}
            >
              Edit
            </Button>
            {i > 0 && (
              <Button aria-label={"Move " + d.name + " up"} onClick={() => move(i, -1)}>
                ↑
              </Button>
            )}
            {i < domains.length - 1 && (
              <Button aria-label={"Move " + d.name + " down"} onClick={() => move(i, 1)}>
                ↓
              </Button>
            )}
            <Button
              onClick={() =>
                save({
                  ...choices,
                  domains: domains.map((x) => (x === d ? { ...d, paused: !d.paused } : x)),
                })
              }
            >
              {d.paused ? "Resume" : "Pause"}
            </Button>
          </div>
        </div>
      ))}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (warning || !name.trim() || duplicate || store.busy) return;
          const next = editing
            ? domains.map((d) => (d.id === editing ? { ...d, name, color } : d))
            : [...domains, { id: uuid(), name, color, paused: false }];
          const form = e.currentTarget;
          if (await save({ ...choices, domains: next })) {
            if (form.contains(document.activeElement)) nameInput.current?.focus();
            reset();
          }
        }}
      >
        <Field
          label="Domain name"
          name="domainName"
          ref={nameInput}
          readOnly={store.busy}
          maxLength={100}
          required
          {...draft.field("name")}
        />
        {warning && <Help typing hint={warning.hint} close={warning.hint ? () => gate.close(warning) : undefined} />}
        {duplicate && <p role="alert">That name is already in use.</p>}
        <Select
          label="Colour"
          items={Object.fromEntries(Object.keys(colors).map((c) => [c, c]))}
          value={color}
          onChange={(e) => draft.change({ color: e.target.value })}
        />
        <Button className="primary" type="submit" disabled={duplicate || !name.trim()}
          disabledReason={duplicate ? "Choose another name." : "Enter a name first."}>
          {editing ? "Save changes" : "Create domain"}
        </Button>
        {(editing || name) && <Button onClick={reset}>Discard draft</Button>}
      </form>
    </>
  );
}

function Library({ store }: { store: Store }) {
  const { client, uid, mock, rows } = useFlow();
  const [extra, more] = useState<{
    habits: Tables["habits"];
    goals: Tables["goals"];
    labels: Label[];
  }>();
  const [failed, fail] = useState(false);
  const gate = useHelpGate();
  const draft = usePlannerText("graph-topic");
  const query = draft.title.value;
  const warning = gate.read(query);
  const [browsing, browse] = useState(false);
  const [mode, choose] = useState("all");
  const [focus, show] = useState("");
  const [list, toggle] = useState(false);
  const [page, turn] = useState(0);
  const [offset, slide] = useState(0);
  useEffect(() => {
    let active = true;
    async function load() {
      const [habits, goals] = await Promise.all([
        client.list(uid, "habits"),
        client.list(uid, "goals"),
      ]);
      if (active) more({ habits, goals, labels: [] });
      if (mock) return;
      const result = await getInsforgeClient()?.database.rpc("domain_labels", {
        expected_user: uid,
      });
      if (!result || result.error || !Array.isArray(result.data)) throw Error();
      if (active) more({ habits, goals, labels: result.data });
    }
    load().catch(() => {
      if (active) fail(true);
    });
    return () => {
      active = false;
    };
  }, [client, uid, mock]);
  const { choices, current, save } = store;
  const { things, links } = useMemo(
    () => graph({ ...rows, ...extra }, extra?.labels, choices),
    [rows, extra, choices]
  );

  const { assigned, domains } = choices;
  const belongs = (item: Thing) =>
    !current ||
    (item.kind === "domain"
      ? item.id === current.id
      : assigned[item.parent ?? item.key] === current.id);
  const term = browsing ? "" : titleKey(query);
  function mentions(item: Thing) {
    return !term || titleKey(item.title).includes(term) || item.text?.toLowerCase().includes(term);
  }
  const results = Array.from(things.values()).filter(
    (item) =>
      belongs(item) &&
      (mode === "all" ||
        (mode === "decision" && item.kind === "decision") ||
        (mode === "open" && item.open) ||
        (mode === "sort" && suggestion(item, choices))) &&
      (mentions(item) ||
        (mode !== "all" &&
          links.get(item.key)?.some((e) => {
            const neighbour = things.get(e.key);
            return neighbour && belongs(neighbour) && mentions(neighbour);
          })))
  );
  const start = Math.min(page, Math.max(0, Math.floor((results.length - 1) / 10) * 10));
  const shown = results.slice(start, start + 10);
  const item =
    shown.find((x) => x.key === focus) ?? shown.find((x) => links.has(x.key)) ?? shown[0];
  function pick(key: string) {
    show(key);
    slide(0);
  }
  function reset() {
    browse(false);
    pick("");
    turn(0);
  }
  const heading = useRef<HTMLHeadingElement>(null);
  const following = useRef("");
  useEffect(() => {
    if (following.current === item?.key) {
      following.current = "";
      heading.current?.focus();
    }
  }, [item?.key]);
  function follow(key: string) {
    following.current = key;
    browse(true);
    choose("all");
    const index = Array.from(things.values())
      .filter(belongs)
      .findIndex((x) => x.key === key);
    turn(Math.floor(index / 10) * 10);
    pick(key);
  }
  const edges = (links.get(item?.key) ?? []).filter((e) => belongs(things.get(e.key)!));
  const proposal = item && suggestion(item, choices);
  const next = edges.map((e) => things.get(e.key)).find((x) => x?.open);
  function assign(key: string, id: string) {
    const next = { ...assigned };
    if (id !== "none") next[key] = id;
    else delete next[key];
    void save({ ...choices, assigned: next });
  }
  return (
    <>
      <h2>Knowledge graph</h2>
      <details>
        <summary>How connections work</summary>
        <p>
          Link pages with [[Page title]]. Start a line with Person:, Decision:, Notebook: or Source:
          to add a named connection. A shared name groups mentions. It does not verify identity.
        </p>
      </details>
      {failed && <output>Some collections are unavailable. Showing what loaded.</output>}
      <Select
        label="Question"
        value={mode}
        items={{
          all: "What do I know about…",
          decision: "What did I decide?",
          open: "What is open here?",
          sort: "Suggested domains",
        }}
        onChange={(e) => {
          choose(e.target.value);
          reset();
        }}
      />
      <Field
        label="Topic or name"
        type="search"
        value={query}
        onChange={(e) => {
          draft.title.onChange(e);
          reset();
        }}
      />
      {warning && <Help typing hint={warning.hint} close={warning.hint ? () => gate.close(warning) : undefined} />}
      {browsing && query && <Button onClick={reset}>Back to matches</Button>}
      {mode === "sort" && (
        <p>Suggestions match a domain name in the title. Nothing moves until you agree.</p>
      )}
      <div className="line">
        <Button aria-pressed={!list} onClick={() => toggle(false)}>
          Map
        </Button>
        <Button aria-pressed={list} onClick={() => toggle(true)}>
          List
        </Button>
      </div>
      {!item ? (
        <p>
          No matches here. Use a separate line beginning with “Decision:”, “Person:”, “Notebook:” or
          “Source:” in a page to connect it.
        </p>
      ) : (
        <>
          <div className={list ? "" : "branches"}>
            <h3 ref={heading} tabIndex={-1}>
              {item.title} · {item.kind}
              {item.open ? " · Open" : ""}
            </h3>
            {!edges.length && <p>No connections in this view.</p>}
            {edges.slice(offset, offset + 5).map(({ key, why }) => (
              <div key={key + why} className="branch">
                {!list && (
                  <svg width="65" height="64" viewBox="0 0 65 64" aria-hidden="true">
                    <path d="M1 0 Q1 32 49 32" stroke="currentColor" fill="none" strokeWidth="2" />
                    <circle
                      cx="50"
                      cy="32"
                      r="8"
                      fill="var(--tp-paper)"
                      stroke="currentColor"
                      strokeWidth="2"
                    />
                    <circle cx="50" cy="32" r="4" fill="currentColor" />
                  </svg>
                )}
                <Button className="link" onClick={() => follow(key)}>
                  <span>{why}</span>
                  {things.get(key)?.title}
                </Button>
              </div>
            ))}
          </div>
          {offset > 0 && <Button onClick={() => slide(offset - 5)}>Previous connections</Button>}
          {offset + 5 < edges.length && (
            <Button onClick={() => slide(offset + 5)}>More connections</Button>
          )}
          {item.text && (
            <p>
              {item.text.slice(0, 360)}
              {item.text.length > 360 ? "…" : ""}
            </p>
          )}
          {item.screen && (
            <To screen={item.screen} id={item.id}>
              Open{" "}
              {item.kind === "decision" ||
              item.kind === "person" ||
              item.kind === "notebook" ||
              item.kind === "source"
                ? "page"
                : item.screen}
            </To>
          )}
          {next?.screen && (
            <To screen={next.screen} id={next.id}>
              Next open item · {next.title}
            </To>
          )}
          {proposal && (
            <Button onClick={() => assign(item.key, proposal.id)}>Move to {proposal.name}</Button>
          )}
          {domains.length > 0 &&
            item.kind !== "domain" &&
            !item.parent &&
            item.kind !== "person" && (
              <Select
                label="File in domain"
                disabled={store.busy}
                items={Object.fromEntries([
                  ["none", "Unassigned"],
                  ...domains
                    .filter((d) => !d.paused || d.id === assigned[item.key])
                    .map((d) => [d.id, d.name + (d.paused ? " (paused)" : "")]),
                ])}
                value={assigned[item.key] ?? "none"}
                onChange={(e) => assign(item.key, e.target.value)}
              />
            )}
          <h3>
            Browse {start + 1}–{start + shown.length} of {results.length}
          </h3>
          {shown.map((x) => (
            <div key={x.key}>
              <Button
                className="link"
                style={{ whiteSpace: "normal", height: "auto", textAlign: "start" }}
                aria-pressed={x === item}
                onClick={() => pick(x.key)}
              >
                {x.title} · {x.kind}
              </Button>
            </div>
          ))}
          {start > 0 && (
            <Button
              onClick={() => {
                turn(start - 10);
                browse(false);
    pick("");
              }}
            >
              Previous
            </Button>
          )}
          {start + 10 < results.length && (
            <Button
              onClick={() => {
                turn(start + 10);
                browse(false);
    pick("");
              }}
            >
              Next
            </Button>
          )}
        </>
      )}
    </>
  );
}

export function Knowledge({ store, children }: { store: Store; children: ReactNode }) {
  const view = useFlow();
  const [tab, open] = useState("search");
  const { screen, rows } = view;
  if (!store.enabled || (screen !== "today" && screen !== "search")) return children;
  const { current, select, choices, ready, error, reload, busy } = store;

  const matches = (kind: string, id: string) => choices.assigned[kind + ":" + id] === current?.id;
  const filtered = current
    ? {
        ...rows,
        tasks: rows.tasks.filter((x) => matches("task", x._id)),
        ...(screen === "search"
          ? { notes: rows.notes.filter((x) => matches("note", x._id)) }
          : { habits: rows.habits.filter((x) => matches("habit", x._id)) }),
      }
    : rows;
  return (
    <>
      {(screen === "search" || choices.domains.length > 0) && (
        <section
          className="knowledge"
          aria-label="Knowledge"
          style={{ fontSize: "max(18px, 1.125rem)", overflowWrap: "anywhere" }}
        >
          <style>{`.tf .knowledge :is(button,input,select,label,span,p,output) {font-size:max(18px,1.125rem)}
        .tf .knowledge button {white-space:normal;height:auto;min-height:44px;overflow-wrap:anywhere}
        .tf .knowledge .line {flex-wrap:wrap}
        .tf .knowledge .branch {display:flex;align-items:center;color:var(--tp-accent)}
        .tf .knowledge .branch svg {flex:none}
        .tf .knowledge .branch button {display:grid;gap:0;text-align:start;justify-items:start;justify-content:start;padding:6px;min-width:0}
        .tf .knowledge .branch span {font-weight:400;color:var(--tp-ink-muted)}
        .tf .knowledge .branches {margin-inline-start:12px}
        .tf .knowledge .branches h3 {position:relative;padding-inline-start:24px;margin:0}
        .tf .knowledge .branches h3:before {content:"";position:absolute;left:-10px;top:6px;width:22px;height:22px;border-radius:50%;background:var(--tp-accent)}
        .tf .knowledge .branches .branch {border-left:2px solid var(--tp-accent)}
        .tf .knowledge .branches .branch:last-child {border-left-color:transparent}
        .tf .knowledge .line button {border:none;box-shadow:none;background:none;padding:4px;}
        .tf .knowledge .line button[aria-pressed=true] {color:var(--tp-accent);border-radius:0}
        .tf .knowledge .line {column-gap:12px}
        .tf .knowledge {max-width:48rem}
        .tf .knowledge button[aria-pressed=true] {border-bottom:2px solid var(--tp-accent)}
        @media (prefers-reduced-motion:reduce){.tf .knowledge *{animation:none;transition:none}}`}</style>
          {error && (
            <p role="alert">
              {error} <Button onClick={reload}>Reload domains</Button>
            </p>
          )}
          <fieldset
            aria-busy={busy}
            onClickCapture={(event) => {
              if (busy) {
                event.preventDefault();
                event.stopPropagation();
              }
            }}
          >
            {choices.domains.length > 0 && (
              <Select
                label="Domain"
                value={current?.id ?? "all"}
                items={options(choices.domains, "All domains")}
                onChange={(e) => select(e.target.value)}
              />
            )}
            {screen === "search" && (
              <>
                <div className="line">
                  <Button aria-pressed={tab === "search"} onClick={() => open("search")}>
                    Search
                  </Button>
                  <Button aria-pressed={tab === "graph"} onClick={() => open("graph")}>
                    Graph
                  </Button>
                  {ready && (
                    <Button aria-pressed={tab === "domains"} onClick={() => open("domains")}>
                      Domains
                    </Button>
                  )}
                  <To screen="memory">Memory</To>
                </div>
                {tab === "domains" && <Manager store={store} />}
                {tab === "graph" && <Library key={current?.id} store={store} />}
              </>
            )}
          </fieldset>
        </section>
      )}
      <div style={{ display: tab === "search" ? "contents" : "none" }}>
        <TaskDomains.Provider value={store}>
          <Context.Provider value={{ ...view, rows: filtered }}>
            {screen === "search" ? <RelatedSearch /> : children}
          </Context.Provider>
        </TaskDomains.Provider>
      </div>
    </>
  );
}

// Local coach stub. Keep domain names out of chat messages and model instructions.
export function domainBrief(domain: Domain, choices: Choices) {
  const count = Object.entries(choices.assigned).filter(
    ([key, id]) => key.startsWith("task:") && id === domain.id
  ).length;
  return count
    ? `Review the tasks filed in ${domain.name} and choose one small step.`
    : `What would you like to do in ${domain.name}?`;
}

// Knowledge supplies the already filtered Search rows. Build only on request.
function RelatedSearch() {
  const { rows } = useFlow();
  const [expanded, expand] = useState(false);
  const [query, search] = useState("");
  const searchArea = useRef<HTMLDivElement>(null);
  const summary = useRef<HTMLElement>(null);
  const gate = useHelpGate();
  const urgent = gate.read(query);
  return (
    <>
      {urgent && <Help typing hint={urgent.hint} close={urgent.hint ? () => gate.close(urgent) : undefined} />}
      <details
        hidden={!!urgent}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || event.defaultPrevented || !event.currentTarget.open) return;
          event.currentTarget.open = false;
          summary.current?.focus();
        }}
        className="knowledge"
        style={{ fontSize: "max(18px, 1.125rem)", overflowWrap: "anywhere" }}
        onToggle={(event) => expand(event.currentTarget.open)}
      >
        <summary ref={summary} style={{ cursor: "pointer", paddingBlock: 10 }}>
          Explore related tasks and pages
        </summary>
        {expanded && !urgent && (
          <Button
            className="link"
            onClick={() => searchArea.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus()}
          >
            {query.trim() ? "Edit search" : "Search within this domain"}
          </Button>
        )}
        {expanded && !urgent &&
          (!rows.tasks.length && !rows.notes.length ? (
            <output>No tasks or pages here. Check the domain filter or create a page.</output>
          ) : (
            <ConnectionResults key={query} query={query} onRetry={() => summary.current?.focus()} />
          ))}
      </details>
      {/* Explore owns its search field. Its Clear search button also changes
        the value programmatically, without emitting an input event. */}
      <div
        ref={searchArea}
        style={{ display: "contents" }}
        onChangeCapture={(event) => {
          const input = event.target;
          if (input instanceof HTMLInputElement && input.type === "search") search(input.value);
        }}
        onFocusCapture={(event) => {
          const input = event.target;
          if (input instanceof HTMLInputElement && input.type === "search")
            queueMicrotask(() => search(input.value));
        }}
      >
        <Explore />
      </div>
    </>
  );
}

function ConnectionResults({ query, onRetry }: { query: string; onRetry: () => void }) {
  const { rows } = useFlow();
  const [ready, start] = useState(false);
  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => start(true), 0);
    return () => clearTimeout(timer);
  }, [ready]);
  const index = useMemo(() => {
    if (!ready) return;
    try {
      return relationships(rows, query);
    } catch {
      return null;
    }
  }, [ready, rows, query]);
  if (!ready) return <output>Finding connections…</output>;
  if (!index)
    return (
      <p role="alert">
        Could not load connections.{" "}
        <Button
          onClick={() => {
            onRetry();
            start(false);
          }}
        >
          Try again
        </Button>
      </p>
    );
  if (!index.records.size)
    return <output>No matching tasks or pages. Change or clear Search.</output>;
  return <Connections index={index} />;
}

function Connections({ index }: { index: ReturnType<typeof relationships> }) {
  const [trail, visit] = useState<string[]>([]);
  const heading = useRef<HTMLHeadingElement>(null);
  const [filter, restrict] = useState<StartingFilter>("all");
  const starts = useMemo(() => index.starts(filter), [index, filter]);
  const path = trail.filter((key) => index.records.has(key));
  const selected = trail.at(-1);
  const record = selected ? starts.find((item) => item.key === selected) : starts[0];
  const controls = (
    <>
      <Select
        label="Starting points"
        items={startingFilters}
        value={filter}
        onChange={(event) => {
          restrict(event.target.value as StartingFilter);
          visit([]);
        }}
      />
      <output style={{ display: "block", marginBlock: 8 }} aria-atomic="true">
        {!starts.length
          ? "No starting points here. Change the starting point filter, domain or search."
          : !record
            ? "That item is no longer in these results. Choose a starting point."
            : `${starts.length} starting ${starts.length === 1 ? "point" : "points"} in these results`}
      </output>
      {!starts.length && filter !== "all" && (
        <Button
          className="link"
          onClick={() => {
            restrict("all");
            visit([]);
            requestAnimationFrame(() => heading.current?.focus());
          }}
        >
          Show all starting points
        </Button>
      )}
      {starts.length > 0 && (
        <Select
          label="Start with"
          items={{
            ...(!record ? { none: "Choose a starting point" } : {}),
            ...Object.fromEntries(starts.map((item) => [item.key, item.title + " · " + item.kind])),
          }}
          value={record?.key ?? "none"}
          onChange={(event) => visit([event.target.value])}
        />
      )}
    </>
  );
  if (!record) return <div>{controls}</div>;
  const previous = index.records.get(path.at(-2) ?? "");
  const items = Object.fromEntries(
    Array.from(index.records, ([key, item]) => [key, item.title + " · " + item.kind])
  );
  function navigate(next: string[]) {
    restrict("all");
    visit(next);
    requestAnimationFrame(() => heading.current?.focus());
  }
  const origin = record.key;
  function follow(key: string) {
    navigate([...(path.length ? path : [origin]), key].slice(-30));
  }
  const matches = index.related(record.key);
  const tasks = matches.filter(({ item, direct }) => direct && item.open);
  const pages = matches.filter(({ item, direct }) => direct && item.kind !== "task");
  return (
    <div>
      {controls}
      <h3 ref={heading} tabIndex={-1} dir="auto" style={{ marginBlockStart: 16 }}>
        {record.title}
      </h3>
      {previous && (
        <Button className="link" onClick={() => navigate(path.slice(0, -1))}>
          Back to <bdi>{previous.title}</bdi>
        </Button>
      )}
      {record.open && <CoachTarget key={"coach:" + record.key} task={record} pages={pages} />}
      {record.kind !== "task" && tasks.length > 0 ? (
        <PageStep key={"step:" + record.key} page={record} tasks={tasks} />
      ) : !record.open && coachGuard(record.title, record.text) === "help" ? (
        <Help />
      ) : null}
      {index.records.size > 1 && (
        <PathFinder key={"path:" + origin} index={index} origin={origin} items={items} follow={follow} />
      )}
      <Neighbours key={origin} matches={matches} follow={follow} />
    </div>
  );
}

function PathFinder({
  index,
  origin,
  items,
  follow,
}: {
  index: ReturnType<typeof relationships>;
  origin: string;
  items: Record<string, string>;
  follow: (key: string) => void;
}) {
  const [end, choose] = useState("");
  const summary = useRef<HTMLElement>(null);
  const [tasksOnly, filter] = useState(false);
  const [expanded, expand] = useState(false);
  const routes = useMemo(() => expanded ? index.routesFrom(origin) : null, [expanded, index, origin]);
  const tasks = routes?.openTasks ?? [];
  const destinations = tasksOnly
    ? Object.fromEntries(tasks.map(({ item, distance }) => [
        item.key,
        item.title + " · " + distance + (distance === 1 ? " link" : " links"),
      ]))
    : Object.fromEntries(Object.entries(items).filter(([key]) => key !== origin));
  const destination = Object.hasOwn(destinations, end) ? index.records.get(end) : undefined;
  const steps = useMemo(
    () => (destination && routes ? routes.pathTo(end) : []),
    [destination, routes, end]
  );
  const guard = useMemo(() => {
    const start = index.records.get(origin);
    if (!start || !destination) return;
    return routeGuard([start, ...(steps.length ? steps.map(({ item }) => item) : [destination])]);
  }, [index, origin, destination, steps]);
  return (
    <details
      style={{ marginBlock: 12 }}
      onToggle={(event) => expand(event.currentTarget.open)}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented || !event.currentTarget.open) return;
        event.preventDefault();
        event.currentTarget.open = false;
        summary.current?.focus();
      }}
    >
      <summary ref={summary} style={{ cursor: "pointer", paddingBlock: 10 }}>
        Find a path
      </summary>
      <div className="line">
        <Button
          aria-pressed={tasksOnly}
          onClick={() => {
            filter(!tasksOnly);
            choose("");
          }}
        >
          Reachable open tasks only
        </Button>
      </div>
      <Select
        label="Destination"
        disabled={tasksOnly && !tasks.length}
        items={{ none: tasksOnly ? "Choose an open task" : "Choose another task or page", ...destinations }}
        value={destination?.key ?? "none"}
        onChange={(event) => choose(event.target.value === "none" ? "" : event.target.value)}
      />
      <output style={{ display: "block", marginBlock: 8 }} aria-atomic="true">
        {tasksOnly && !tasks.length
          ? "No open tasks reachable here. Turn off the filter or change Search."
          : tasksOnly && !end
          ? "Open tasks are listed nearest first. Choose one to see its path."
          : !end
          ? "Follow saved links within these results."
          : !destination
            ? "Destination no longer in these results."
            : steps.length
              ? `Shortest path · ${steps.length} ${steps.length === 1 ? "link" : "links"}`
              : "No path through saved links here. Try another destination or change the filters."}
      </output>
      {guard === "help" ? (
        <Help />
      ) : steps.length > 0 && destination?.open ? (
        <section aria-label="Destination coach">
          <h4 style={{ fontSize: "inherit" }}>
            Local step for <bdi>{destination.title}</bdi>
          </h4>
          {guard === "medicine" ? (
            <output>Local coach steps are unavailable for medicine questions.</output>
          ) : (
            <LocalStep key={destination.key} task={destination} destination />
          )}
        </section>
      ) : null}
      {steps.length > 0 && (
        <ol aria-label="Path through saved links">
          {steps.map(({ item, reason }) => (
            <li key={item.key}>
              {reason}{" "}
              <Button className="link" onClick={() => follow(item.key)}>
                <bdi>{item.title}</bdi> · {item.kind}
              </Button>
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}

type Match = ReturnType<ReturnType<typeof relationships>["related"]>[number];

function Neighbours({ matches, follow }: { matches: Match[]; follow: (key: string) => void }) {
  const [limit, show] = useState(5);
  const [direct, restrict] = useState(false);
  const indirect = matches.some((match) => !match.direct);
  const [kind, filter] = useState<"all" | "open" | "pages">("all");
  const openOnly = kind === "open";
  const pagesOnly = kind === "pages";
  const list = useRef<HTMLUListElement>(null);
  const visible = matches.filter(
    (match) =>
      (!indirect || !direct || match.direct) &&
      (!openOnly || match.item.open) &&
      (!pagesOnly || match.item.kind !== "task")
  );
  function more() {
    show(limit + 5);
    requestAnimationFrame(() => list.current?.children[limit]?.querySelector("button")?.focus());
  }
  return (
    <>
      <div className="line">
        {indirect && (
          <Button
            aria-pressed={direct}
            onClick={() => {
              restrict(!direct);
              show(5);
            }}
          >
            Direct links only
          </Button>
        )}
        {(openOnly || matches.some(({ item }) => item.open)) && (
          <Button
            aria-pressed={openOnly}
            onClick={() => {
              filter(openOnly ? "all" : "open");
              show(5);
            }}
          >
            Open tasks only
          </Button>
        )}
        {(pagesOnly || matches.some(({ item }) => item.kind !== "task")) && (
          <Button
            aria-pressed={pagesOnly}
            onClick={() => {
              filter(pagesOnly ? "all" : "pages");
              show(5);
            }}
          >
            Pages only
          </Button>
        )}
      </div>
      <output aria-atomic="true" style={{ display: "block", marginBlock: 8 }}>
        {visible.length
          ? `Showing ${Math.min(limit, visible.length)} of ${visible.length} related ${visible.length === 1 ? "item" : "items"}`
          : pagesOnly
            ? "No pages match. Turn off a filter to see more."
            : openOnly
              ? "No open tasks match. Turn off a filter to see more."
              : direct && indirect
                ? "No direct links. Turn off Direct links only to see shared connections."
                : "No connections here yet. Try linking a page with [[Page title]]."}
      </output>
      <ul ref={list} aria-label="Related tasks and pages" style={{ listStyle: "none", padding: 0 }}>
        {visible.slice(0, limit).map(({ item, reason, via }) => (
          <li key={item.key} style={{ marginBlockEnd: 12 }}>
            {via ? (
              <Button className="link" onClick={() => follow(via.key)}>
                Through {via.kind} <bdi>{via.title}</bdi>
              </Button>
            ) : (
              <span dir="auto">{reason}</span>
            )}
            <div className="line">
              <Button className="link" onClick={() => follow(item.key)}>
                Explore <bdi>{item.title}</bdi>
              </Button>
              {item.screen && (
                <To
                  className="link"
                  screen={item.screen}
                  id={item.id}
                  aria-label={`Open ${item.kind} ${item.title}`}
                >
                  Open {item.kind}
                </To>
              )}
            </div>
          </li>
        ))}
      </ul>
      {visible.length > limit && <Button onClick={more}>More related items</Button>}
    </>
  );
}

// Starting from a page requires an explicit task choice. Never silently
// substitute another task if an edit or a domain change removes the link.
function PageStep({ page, tasks }: { page: Match["item"]; tasks: Match[] }) {
  const [key, choose] = useState("");
  const task = tasks.find(({ item }) => item.key === key)?.item;
  const urgent = !task && coachGuard(page.title, page.text) === "help";
  return (
    <section aria-label="Local coach" style={{ marginBlock: 12 }}>
      <Select
        label="Coach a linked task"
        items={{
          none: "Choose an open task",
          ...Object.fromEntries(tasks.map(({ item }) => [item.key, item.title])),
        }}
        value={task?.key ?? "none"}
        onChange={(event) => choose(event.target.value)}
      />
      {urgent && <Help />}
      {task && <LocalStep key={task.key} task={task} page={page} />}
      {!task && !urgent && key && key !== "none" && (
        <output>Task no longer linked. Choose another open task.</output>
      )}
    </section>
  );
}

function CoachTarget({ task, pages }: { task: Match["item"]; pages: Match[] }) {
  const [selected, choose] = useState(pages[0]?.item.key ?? "none");
  const page = pages.find(({ item }) => item.key === selected)?.item;
  const missing = selected !== "none" && !page;
  return (
    <section aria-label="Local coach" style={{ marginBlock: 12 }}>
      {(missing || pages.length > 0) && (
        <Select
          label="Page for this step"
          items={{
            ...(missing ? { unavailable: "Page no longer linked" } : {}),
            none: "Task only",
            ...Object.fromEntries(pages.map(({ item }) => [item.key, item.title])),
          }}
          value={missing ? "unavailable" : selected}
          onChange={(event) => choose(event.target.value)}
        />
      )}
      {missing && coachGuard(task.title, task.text) === "ready" ? (
        <output>Choose a new target for this step.</output>
      ) : (
        <LocalStep key={page?.key} task={task} page={page} />
      )}
    </section>
  );
}

function LocalStep({
  task,
  page,
  destination = false,
}: {
  task: Match["item"];
  page?: Match["item"];
  destination?: boolean;
}) {
  const [state, set] = useState<"idle" | "busy" | "help" | "medicine" | "error" | "done">("idle");
  const [answer, save] = useState("");
  const [step, advance] = useState<CoachStep>("first");
  const toggle = useRef<HTMLButtonElement>(null);
  const guard = useMemo(
    () => coachGuard(task.title, task.text, page),
    [task.title, task.text, page]
  );
  if (guard === "help" || state === "help") return <Help />;
  if (guard === "medicine" || state === "medicine")
    return (
      <output style={{ display: "block" }}>
        Local coach steps are unavailable for medicine questions.
      </output>
    );
  const target = page ?? task;
  async function preview(request: CoachStep) {
    if (state === "busy") return;
    if (state === "done" && request === "first") {
      set("idle");
      return;
    }
    advance(request);
    set("busy");
    try {
      const result = await domainStep(!!page, undefined, request);
      save(result.firstStep + " " + aboutMinutes(result.minutes));
      set("done");
    } catch (error) {
      const code = (error as { code?: string } | null)?.code;
      set(code === "help" || code === "medicine" ? code : "error");
    }
  }
  return (
    <>
      <Button
        ref={toggle}
        className={destination ? "link" : undefined}
        onClick={() => preview(state === "error" ? step : "first")}
        aria-expanded={state === "done"}
        aria-busy={state === "busy"}
        aria-disabled={state === "busy"}
      >
        {state === "done"
          ? "Hide coach step"
          : state === "error"
            ? "Retry local coach"
            : destination
              ? "Preview destination step"
              : "Local coach preview"}
      </Button>
      <output aria-atomic="true" style={{ display: "block", marginBlock: 8 }}>
        {state === "busy" && "Preparing a step…"}
        {state === "error" && "Could not prepare a step."}
        {state === "done" && answer}
      </output>
      {state === "done" && step === "first" && (
        <div className="line">
          {(["next", "smaller"] as const).map((action) => (
            <Button
              key={action}
              className="link"
              onClick={() => {
                toggle.current?.focus();
                void preview(action);
              }}
            >
              {action === "next" ? "Next local step" : "Try a smaller step"}
            </Button>
          ))}
        </div>
      )}
      {state === "done" && target.screen && (
        <To screen={target.screen} id={target.id} className="link">
          Open <bdi>{target.title}</bdi>
        </To>
      )}
    </>
  );
}
