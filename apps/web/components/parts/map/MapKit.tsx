"use client";
import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Help, useHelpGate } from "../../coach-crisis/Help";
import { Drafts } from "../../flow/Pages";
import { Area, Button, Field, To } from "../../flow/ui";
import type { Screen } from "../../flow/routes";
import { useVoice } from "../../../lib/guide/voice";
import { callFlow } from "../../../lib/insforge/flow/operations";
import { reason, type FlowArea } from "../../../lib/insforge/flow/contract";
import {
  beneath,
  colours,
  example,
  kinds,
  type Action,
  type Saved,
  type Bubble,
  type Card,
  type Kind,
} from "../../../lib/parts/map/model";
import { Canvas } from "./Canvas";
import "./map.css";

const needs: [string, Screen[]][] = [
  ["I can’t start", ["coach", "today", "plan", "tracking", "habits", "routines", "movement"]],
  ["Too much in my head", ["breathwork", "journal", "notes", "chat", "calendar"]],
  ["I have to decide", ["priority", "goals", "projects", "jobs", "rooms"]],
  ["I have to learn this", ["study", "guide", "templates", "modules", "search"]],
];
type Tab = "Map" | "Sort" | "Tools";
type Send = (action: Action) => Promise<boolean>;
function Shelf({ open }: { open: (tab: Tab) => void }) {
  return (
    <section>
      <h2>What do you need?</h2>
      {needs.map(([name, tools], i) => (
        <details key={name}>
          <summary>{name}</summary>
          <div className="mm-row">
            {i === 1 && (
              <>
                <Button onClick={() => open("Sort")}>Brain dump</Button>
                <Button onClick={() => open("Map")}>Mind map</Button>
              </>
            )}
            {tools.map((screen) => (
              <To key={screen} screen={screen} />
            ))}
          </div>
        </details>
      ))}
      <To screen="command">All tools</To>
    </section>
  );
}
function Parent({
  nodes,
  value,
  onChange,
  omit,
}: {
  nodes: Bubble[];
  value: string;
  onChange: (v: string) => void;
  omit?: string;
}) {
  return (
    <label>
      Group under
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">No parent</option>
        {nodes
          .filter((n) => !omit || !beneath(nodes, omit, n.id))
          .map((n) => (
            <option key={n.id} value={n.id}>
              {n.text}
            </option>
          ))}
      </select>
    </label>
  );
}
const prefix = "tempo:map:";
const thoughtKey = prefix + "thought";
const bubbleKey = prefix + "bubble:";
const cardKey = prefix + "card:";

// Use Flow's account-owned tab drafts, including its expiry, unload warning and sign-out cleanup.
// Keep each editor independent. The last edited field determines which view to reopen.
function useWords(key: string, original: string, context = "") {
  const drafts = useContext(Drafts);
  const entry = drafts?.pages.get(key);
  const [text, setText] = useState(entry?.body ?? original);
  function set(value: string) {
    setText(value);
    if (!drafts) return;
    // A reply from a screen we left must never clear a more recent edit.
    if (value === original && drafts.pages.get(key) !== entry) return;
    drafts.pages.delete(key);
    if (value !== original)
      drafts.pages.set(key, {
        title: "",
        body: value,
        inline: context,
        base: { title: "", body: original },
      });
    drafts.flush();
  }
  return [text, set, !!entry] as const;
}

function Inspector({ node: n, nodes, send }: { node: Bubble; nodes: Bubble[]; send: Send }) {
  const [text, set] = useWords(bubbleKey + n.id, n.text);
  const [parent, group] = useState(n.parent);
  const [colour, paint] = useState(n.colour);
  const [ideas, suggest] = useState<string[]>([]);
  const available = example
    .suggest(n.text)
    .filter((s) => !nodes.some((p) => p.parent === n.id && p.text === s));
  const changed = text !== n.text || parent !== n.parent || colour !== n.colour;
  const gate = useHelpGate();
  const warning = gate.read("", [text], text);
  return (
    <section className="mm-stack">
      <h3 dir="auto">{n.text}</h3>
      {n.link && (
        <To
          screen={
            ({ task: "tasks", goal: "goal", page: "page", event: "calendar" } as const)[n.link.kind]
          }
          id={n.link.id}
        >
          Open {n.link.kind}
        </To>
      )}
      <details data-changing={changed || undefined} open={changed || undefined}>
        <summary>Change words, group or colour</summary>
        <section>
          <form
            className="mm-stack"
            onSubmit={(e) => {
              e.preventDefault();
              if (warning) return;
              void send({ op: "edit", id: n.id, text, parent, colour }).then((ok) => {
                if (ok) set(n.text);
              });
            }}
          >
            <Area
              name="goal"
              label="Bubble words"
              value={text}
              onChange={(e) => {
                gate.reset();
                set(e.target.value);
              }}
            />
            {warning && <Help typing hint={warning.hint} close={() => gate.close(warning)} />}
            <Parent nodes={nodes} value={parent} onChange={group} omit={n.id} />
            <label>
              Colour
              <select value={colour} onChange={(e) => paint(e.target.value as Bubble["colour"])}>
                {colours.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            {changed && (
              <div className="mm-row">
                {!warning && <Button type="submit">Save changes</Button>}
                <Button
                  onClick={() => {
                    set(n.text);
                    group(n.parent);
                    paint(n.colour);
                  }}
                >
                  Cancel
                </Button>
              </div>
            )}
          </form>
        </section>
      </details>
      {!changed && (
        <>
          <div className="mm-row">
            {nodes.some((p) => p.parent === n.id) && (
              <Button onClick={() => send({ op: "fold", id: n.id })}>
                {n.folded ? "Unfold" : "Fold"} branch
              </Button>
            )}
            {available.length > 0 && !ideas.length && (
              <Button onClick={() => suggest(available)}>Suggest branches</Button>
            )}
          </div>
          {ideas.map((idea) => (
            <div className="mm-row" key={idea}>
              <bdi>{idea}</bdi>
              <Button
                onClick={async () => {
                  if (await send({ op: "add", parent: n.id, text: idea }))
                    suggest(ideas.filter((i) => i !== idea));
                }}
              >
                Add branch
              </Button>
              <Button onClick={() => suggest(ideas.filter((i) => i !== idea))}>Pass</Button>
            </div>
          ))}
          {!n.link && (
            <details>
              <summary>Turn into a task, page or goal</summary>
              <div className="mm-row">
                {(["task", "page", "goal"] as const).map((kind) => (
                  <Button key={kind} onClick={() => send({ op: "link", kind, id: n.id })}>
                    Create {kind}
                  </Button>
                ))}
              </div>
            </details>
          )}
          {!n.link && <Button onClick={() => send({ op: "remove", id: n.id })}>Remove bubble</Button>}
        </>
      )}
    </section>
  );
}
function Review({ card, nodes, send }: { card: Card; nodes: Bubble[]; send: Send }) {
  const [text, set, restored] = useWords(cardKey + card.id, card.text, card.state);
  const [kind, choose] = useState<Kind>(card.kind);
  const [parent, group] = useState("");
  const [day, date] = useState("");
  const [editing, edit] = useState(restored);
  const gate = useHelpGate();
  const warning = gate.read(text);
  async function decide(state: Card["state"]) {
    if (await send({ op: "decide", id: card.id, text, kind, state, parent, day })) {
      set(card.text);
      edit(false);
    }
  }
  return (
    <article className="mm-stack" data-changing={editing || undefined}>
      {editing ? (
        <>
          <Area
            label="Your words"
            value={text}
            onChange={(e) => {
              gate.reset();
              set(e.target.value);
            }}
          />
          <label>
            Kind
            <select value={kind} onChange={(e) => choose(e.target.value as Kind)}>
              {kinds.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
        </>
      ) : (
        <p>
          <strong>{kind}</strong> · <bdi>{text}</bdi>
        </p>
      )}
      {warning ? (
        <Help typing hint={warning.hint} close={() => gate.close(warning)} />
      ) : (
        <>
          {kind === "event" && (
            <Field
              type="date"
              label="Day for this all-day event"
              value={day}
              onChange={(e) => date(e.target.value)}
            />
          )}
          {nodes.length > 0 && <Parent nodes={nodes} value={parent} onChange={group} />}
          {text.length > 500 && (
            <p>Shorten the card to 500 characters to map it. Your original stays.</p>
          )}
          <div className="mm-row">
            {editing ? (
              <Button onClick={() => decide(card.state)}>Keep change</Button>
            ) : (
              <>
                {text.length <= 500 && (kind !== "event" || day) && (
                  <Button onClick={() => decide("kept")}>
                    Yes, {kind === "task" || kind === "event" ? "create " + kind : "add to map"}
                  </Button>
                )}
                <Button onClick={() => edit(true)}>Change</Button>
                <Button onClick={() => decide(card.state === "later" ? "waiting" : "later")}>
                  {card.state === "later" ? "Back to review" : "Later"}
                </Button>
                <Button onClick={() => decide("away")}>Throw away</Button>
              </>
            )}
          </div>
        </>
      )}
      {editing && (
        <Button
          onClick={() => {
            set(card.text);
            choose(card.kind);
            edit(false);
          }}
        >
          Cancel
        </Button>
      )}
    </article>
  );
}
const read = (op: string, input: Record<string, unknown> = {}) =>
  callFlow<Saved & { help?: boolean }>("map" as FlowArea, op, input);
function message(error: unknown) {
  switch (reason(error)) {
    case "approval":
    case "forbidden":
    case "session":
      return "You need an approved account to open your map.";
    case "conflict":
      return "That item has changed. Undo would lose those changes.";
    case "stale":
      return "Your map changed elsewhere. Reload the map before trying again.";
    case "validation":
      return "Check the words, group and date. A map holds 250 bubbles and 1,000 cards.";
    default:
      return "I couldn’t confirm the save. Reload the map to check.";
  }
}
type Props = { draft: string; write: (value: string) => void; close: () => void };
export default function MapKit({ draft, write, close }: Props) {
  const drafts = useContext(Drafts);
  const [last] = useState(() =>
    Array.from(drafts?.pages.keys() ?? [])
      .reverse()
      .find((key) => key.startsWith(prefix)),
  );
  const [tab, open] = useState<Tab>(last?.startsWith(cardKey) || (!last && draft) ? "Sort" : "Map");
  const [data, save] = useState<Saved>();
  const [error, report] = useState("");
  const [busy, wait] = useState(false);
  const [reading, reload] = useState(true);
  const [selected, pick] = useState(() => {
    const bubble = Array.from(drafts?.pages.keys() ?? []).find((key) => key.startsWith(bubbleKey));
    return bubble?.slice(bubbleKey.length) ?? drafts?.pages.get(thoughtKey)?.inline ?? "";
  });
  const [input, set] = useWords(thoughtKey, "", selected);
  const [help, show] = useState(false);
  const [done, finish] = useState<string>();
  const failed = useCallback((e: unknown) => {
    if (["approval", "forbidden", "session"].includes(reason(e))) save(undefined);
    report(message(e));
  }, []);
  const [later, defer] = useState(
    () => !!last?.startsWith(cardKey) && drafts?.pages.get(last)?.inline === "later",
  );
  const gate = useHelpGate();
  const sorting = tab === "Sort";
  const text = sorting ? draft : input;
  const warning = gate.read("", [text], text);
  // The words stay after Sort. A map opened again must not make the same cards twice while they wait.
  const repeated = sorting && !!text.trim() && (text === done || (data?.originals.at(-1) === text &&
    data.cards.some((c) => (c.state === "waiting" || c.state === "later") && text.includes(c.text))));
  const latest = useRef({ draft, input });
  latest.current = { draft, input };
  function update(value: string) {
    gate.reset();
    show(false);
    if (sorting) write(value);
    else set(value);
  }
  const voice = useVoice((words) =>
    update(
      [sorting ? latest.current.draft : latest.current.input, words]
        .filter(Boolean)
        .join(sorting ? "\n" : " "),
    ),
  );
  useEffect(() => voice.stop, [voice.stop]);
  // Disabling the fieldset blurs its controls. Restore keyboard focus only if
  // the person hasn't moved on during the request.
  const resume = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (busy) return;
    if (document.activeElement === document.body) resume.current?.focus();
    resume.current = null;
  }, [busy]);
  useEffect(() => {
    if (!reading) return;
    let active = true;
    read("read").then(
      (result) => {
        if (active) {
          save(result);
          reload(false);
        }
      },
      (e) => {
        if (active) {
          failed(e);
          reload(false);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [reading, failed]);
  const nodes = data?.nodes ?? [];
  const current = nodes.find((n) => n.id === selected);
  const cards = data?.cards.filter((c) => c.state === (later ? "later" : "waiting")) ?? [];
  async function send(a: Action | { op: "undo" }) {
    if (!data || busy || reading) return false;
    const active = document.activeElement;
    if (a.op === "move" && active instanceof HTMLElement && active.dataset.bubble === a.id)
      resume.current = active;
    wait(true);
    report("");
    try {
      const result = await read(a.op, { ...a, version: data.version });
      if (result.help) {
        show(true);
        return false;
      }
      save(result);
      if (!result.nodes.some((n) => n.id === selected)) pick("");
      return true;
    } catch (e) {
      failed(e);
      return false;
    } finally {
      wait(false);
    }
  }
  return (
    <section className="mm-kit mm-stack" aria-label="Mind map and tools">
      <div className="mm-row mm-top">
        <Button
          disabled={busy}
          disabledReason="Finishing your save."
          onClick={() => {
            voice.stop();
            if (input) {
              write([draft, input].filter(Boolean).join("\n"));
              set("");
            }
            close();
          }}
        >
          Back to capture
        </Button>
        {!warning && !busy && data?.undo && <Button onClick={() => { finish(undefined); void send({ op: "undo" }); }}>Undo</Button>}
        <output>
          {reading
            ? "Opening…"
            : busy
              ? "Saving…"
              : error
                ? ""
                : !data
                  ? "Opening…"
                  : text && !repeated
                    ? "Draft"
                    : "Saved"}
        </output>
      </div>
      {error && (
        <div role="alert">
          {error}{" "}
          <Button
            onClick={() => {
              report("");
              reload(true);
            }}
          >
            Reload map
          </Button>
        </div>
      )}
      {help && <Help close={() => show(false)} />}
      <fieldset disabled={busy || reading} className="mm-stack">
        <div hidden={!!warning || help} className="mm-row mm-tabs">
          {(["Map", "Sort", "Tools"] as const).map((t) => (
            <Button
              key={t}
              aria-pressed={tab === t}
              onClick={() => {
                voice.stop();
                open(t);
              }}
            >
              {t === "Map" ? "Mind map" : t === "Sort" ? "Brain dump" : t}
            </Button>
          ))}
        </div>
        {tab === "Tools" ? (
          <Shelf open={open} />
        ) : (
          data && (
            <>
              <section className="mm-add">
                <form
                  className="mm-stack"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (busy || warning || voice.listening || !text.trim() || repeated) return;
                    resume.current = e.currentTarget.querySelector("textarea");
                    if (
                      await send(
                        sorting ? { op: "sort", text } : { op: "add", text, parent: current?.id ?? "" },
                      )
                    ) {
                      if (sorting) finish(text); else update("");
                      defer(false);
                    }
                  }}
                >
                  <Area
                    label={
                      sorting
                        ? "What’s on your mind?"
                        : current
                          ? "New branch under " + current.text
                          : "New thought"
                    }
                    name="goal"
                    value={text}
                    rows={sorting ? 5 : 2}
                    placeholder={
                      sorting ? "One thought per line, or just keep writing." : "Start with a few words."
                    }
                    onChange={(e) => update(e.target.value)}
                  />
                  {warning ? (
                    <Help typing hint={warning.hint} close={() => gate.close(warning)} />
                  ) : (
                    <>
                      {sorting && (
                        <p>Sorting keeps your original words. You choose what goes on the map.</p>
                      )}
                      {text.length > (sorting ? 20000 : 500) && (
                        <p>
                          Keep this under {sorting ? "20,001" : "501"} characters. Your words are still
                          here.
                        </p>
                      )}
                      <div className="mm-row">
                        <Button
                          type="submit"
                          className="primary"
                          disabled={
                            !text.trim() || voice.listening || repeated || text.length > (sorting ? 20000 : 500)
                          }
                          disabledReason={
                            voice.listening
                              ? "Finish speaking first."
                              : repeated
                                ? "Already sorted. Change the words to sort again."
                              : text.trim()
                                ? "Shorten this entry first."
                                : "Write something first."
                          }
                        >
                          {sorting ? "Sort it for me" : current ? "Add branch" : "Add bubble"}
                        </Button>
                        {voice.canTalk && (
                          <Button onClick={() => voice.talk()}>
                            {voice.listening ? "Stop listening" : "Speak"}
                          </Button>
                        )}
                        {current && !sorting && (
                          <Button onClick={() => pick("")}>Start another group</Button>
                        )}
                      </div>
                      {voice.error && <p role="alert">Voice is unavailable. You can still type.</p>}
                    </>
                  )}
                </form>
              </section>
              {!warning &&
                !help &&
                (sorting ? (
                  <>
                    <div className="mm-row">
                      <Button onClick={() => defer(!later)}>
                        {later ? "Review now" : "For later"} (
                        {data.cards.filter((c) => c.state === (later ? "waiting" : "later")).length})
                      </Button>
                      <output>
                        {cards.length
                          ? Math.min(cards.length, 3) + " of " + cards.length
                          : "Nothing waiting here."}
                      </output>
                    </div>
                    {cards.slice(0, 3).map((c) => (
                      <Review
                        key={JSON.stringify([c.id, c.text, c.kind])}
                        card={c}
                        nodes={nodes}
                        send={send}
                      />
                    ))}
                    <details>
                      <summary>Original words ({data.originals.length})</summary>
                      {data.originals
                        .slice()
                        .reverse()
                        .map((raw, i) => (
                          <p
                            key={data.originals.length - i}
                            dir="auto"
                            style={{ whiteSpace: "pre-wrap" }}
                          >
                            {raw}
                          </p>
                        ))}
                    </details>
                  </>
                ) : nodes.length ? (
                  <>
                    <Canvas nodes={nodes} selected={selected} pick={pick} send={send} />
                    {current ? (
                      <Inspector
                        key={JSON.stringify([current.id, current.text, current.parent, current.colour])}
                        node={current}
                        nodes={nodes}
                        send={send}
                      />
                    ) : (
                      <p>Choose a bubble to add a branch, change it or make a task.</p>
                    )}
                  </>
                ) : (
                  <p>
                    Add a thought here or{" "}
                    <Button onClick={() => open("Sort")}>Start with a brain dump</Button>
                  </p>
                ))}
            </>
          )
        )}
      </fieldset>
    </section>
  );
}
