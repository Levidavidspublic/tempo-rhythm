import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { Help, useHelpGate, type Warning } from "../../coach-crisis/Help";
import { Area, Button, Field } from "../../flow/ui";
import {
  blank,
  examples,
  fromPage,
  path,
  phrases,
  wishLabel,
  type Command,
  type Station,
  type PageRef,
  type Path,
  type Snapshot,
  type Sources,
} from "@/lib/parts/roadmap/model";
import { leftHere, meet, roadmapFallback as fallback, signOutNotes } from "@/lib/self/discard";
import { PathView } from "./PathView";

async function post<T>(data: Command): Promise<T> {
  const response = await fetch("/api/roadmap", {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify(data),
  });
  if (!response.ok) throw response.status;
  return response.json();
}
type Draft = { value: Path; at: number; id: string; revision?: string; key: string };
type Withdrawn = { id: string; words: string };
type Work = { paths: Draft[]; outline: string; wish: string; withdrawn: Withdrawn[] };
const tabKey = (uid: string) => "tempo:roadmap:v1:" + uid;
function recover(uid: string): Work | undefined {
  try {
    return JSON.parse(fallback.get(uid) ?? sessionStorage.getItem(tabKey(uid)) ?? "null");
  } catch {
    return undefined;
  }
}
const fresh = (): Path => ({ start: "", goal: "", stations: [blank()] });
export default function Personal({
  section,
  owner,
  back,
  sources = examples,
}: {
  section: "paths" | "wishes";
  owner: { current: string };
  back: () => void;
  sources?: Sources;
}) {
  const wishes = section === "wishes";
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [busy, wait] = useState(true);
  const [error, fail] = useState(0);
  const [undo, setUndo] = useState<Command>();
  const [paused, pause] = useState<Draft[]>([]);
  const [outline, rememberOutline] = useState("");
  const [withdrawn, rememberWishes] = useState<Withdrawn[]>([]);
  const [volatile, storageFailed] = useState(false);
  const [wish, write] = useState("");
  const [wishId, newWishId] = useState(() => crypto.randomUUID());
  const [removed, restore] = useState<Draft>();
  const [selected, select] = useState("");
  const [draft, setDraft] = useState<Draft>();
  const [pages, setPages] = useState<PageRef[]>();
  const [source, setSource] = useState<string>();
  const [warning, warn] = useState<Warning | null>(null);
  const gate = useHelpGate();
  const focusHeading = useCallback((node: HTMLHeadingElement | null) => node?.focus(), []);
  const uid = snapshot?.uid ?? "";
  const entry = snapshot?.items.find((s) => s.id === selected);
  const current = entry?.kind === "path" ? entry : undefined;
  const title = wishes
    ? "My wish box"
    : draft
      ? "Plan my path"
      : current
        ? "My path"
        : "My goal paths";
  useEffect(() => {
    let here = true;
    const notes = signOutNotes();
    post<Snapshot>({ op: "mine" })
      .then((s) => {
        if (!here) return;
        // Words from before a chosen sign-out do not come back, also in a tab that slept through it.
        if (leftHere(s.uid)) {
          fallback.delete(s.uid);
          try {
            sessionStorage.removeItem(tabKey(s.uid));
          } catch {
            // Blocked storage keeps nothing.
          }
        }
        meet(s.uid, notes);
        const work = recover(s.uid);
        pause(work?.paths ?? []);
        rememberOutline(work?.outline ?? "");
        write(work?.wish ?? "");
        rememberWishes(work?.withdrawn ?? []);
        setSnapshot(s);
      })
      .catch((e) => {
        if (here) fail(Number(e) || 503);
      })
      .finally(() => {
        if (here) wait(false);
      });
    return () => {
      here = false;
    };
  }, []);
  useLayoutEffect(() => {
    owner.current = uid;
    return () => { owner.current = ""; };
  }, [owner, uid]);
  // Keep the original revision so resuming never overwrites a newer edit.
  useLayoutEffect(() => {
    if (!uid) return;
    const work = JSON.stringify({ paths: paused, outline, wish, withdrawn });
    try {
      sessionStorage.setItem(tabKey(uid), work);
      fallback.delete(uid);
      storageFailed(false);
    } catch {
      fallback.set(uid, work);
      storageFailed(true);
    }
  }, [uid, paused, outline, wish, withdrawn]);
  // Use one gate for typing, buttons and submit. Include the same goal context
  // as HelpFirst, plus each station and the combined text the server checks.
  const [closed, dismiss] = useState<string>();
  function riskFor(lines: string[], draftLines = lines) {
    const [goal, doneWhen = ""] = lines;
    const checks = [
      gate.read(doneWhen, [goal], goal),
      ...lines.map((line) => gate.read(line)),
      gate.read(lines.join(" ")),
    ];
    const urgent = checks.find((risk) => risk && !risk.hint);
    if (urgent) return urgent;
    const hint = checks.find((risk) => risk?.hint);
    return hint && closed !== JSON.stringify(draftLines)
      ? { ...hint, key: JSON.stringify(draftLines) }
      : null;
  }
  function safe(lines: string[], draftLines = lines) {
    const risk = riskFor(lines, draftLines);
    warn(risk ?? null);
    return !risk;
  }
  async function run(task: () => Promise<void>) {
    if (busy) return;
    wait(true);
    fail(0);
    try {
      await task();
    } catch (e) {
      if (e === 422) warn({ key: JSON.stringify([]) });
      else fail(Number(e) || 503);
    } finally {
      wait(false);
    }
  }
  function change(command: Command, undoing = false) {
    if (command.op !== "save" && command.op !== "remove") return;
    if (
      command.op === "save" &&
      !safe(command.kind === "path" ? phrases(command.content) : [command.content.words])
    )
      return;
    void run(async () => {
      const next = await post<Snapshot>(command);
      const old = snapshot?.items.find((s) => s.id === command.id);
      const saved = next.items.find((s) => s.id === command.id);
      let inverse: Command | undefined;
      if (old?.kind === "path")
        inverse = {
          op: "save",
          uid,
          id: old.id,
          revision: saved?.revision,
          kind: "path",
          content: old.content,
        };
      else if (saved) inverse = { op: "remove", uid, id: saved.id, revision: saved.revision };
      setUndo(undoing && !wishes ? undefined : inverse);
      setSnapshot(next);
      select(saved?.id ?? "");
      if (command.op === "save" && command.kind === "wish") {
        if (undoing) rememberWishes(withdrawn.filter((item) => item.id !== command.id));
        else {
          write("");
          newWishId(crypto.randomUUID());
        }
      }
      if (old?.kind === "wish") {
        rememberWishes([{ id: old.id, words: old.content.words }, ...withdrawn]);
      }
      if (draft) pause(paused.filter((item) => item.key !== draft.key));
      restore(undefined);
      setDraft(undefined);
      gate.reset();
      dismiss(undefined);
    });
  }
  function savePath(content: Path) {
    if (!safe(phrases(content))) return;
    if (!path.safeParse(content).success) {
      fail(400);
      return;
    }
    change({
      op: "save",
      uid,
      kind: "path",
      content,
      id: draft?.id ?? current?.id ?? crypto.randomUUID(),
      revision: draft ? draft.revision : current?.revision,
    });
  }
  function keep(next: Draft) {
    setDraft(next);
    pause([next, ...paused.filter((item) => item.key !== next.key)]);
  }
  function begin(value: Path, at = 0) {
    restore(undefined);
    setDraft({
      value,
      at,
      id: current?.id ?? crypto.randomUUID(),
      revision: current?.revision,
      key: crypto.randomUUID(),
    });
    setPages(undefined);
    setSource(undefined);
    fail(0);
  }
  function importText(text: string, pageTitle?: string) {
    const map = sources.mindMap(text);
    const value =
      pageTitle === undefined
        ? fromPage(map.topic, map.branches.join("\n"))
        : fromPage(pageTitle, text);
    const lines = [text, ...phrases(value)];
    if (!safe(lines, pageTitle === undefined ? [text] : lines)) return;
    if (pageTitle === undefined && closed === JSON.stringify([text])) dismiss(JSON.stringify(phrases(value)));
    if (!text.trim() && !pageTitle) {
      fail(400);
      return;
    }
    if (
      value.stations.length > 20 ||
      value.stations.some((s) => s.step.length > 500) ||
      value.goal.length > 240
    ) {
      fail(413);
      return;
    }
    begin(value);
  }
  const problem =
    error === 403
      ? snapshot
        ? "We couldn’t verify your account. Try again or sign in again."
        : "We couldn’t check access. Try again or sign in with an approved account."
      : error === 409
        ? "This changed in another tab. Copy your edits before reloading."
        : error === 413
          ? "Try a shorter outline. Use up to 20 lines of 500 letters each and a title of 240."
          : error === 400
            ? wishes
              ? "Write a wish first."
              : source !== undefined
                ? "Start with a goal."
                : "Fill in your start, goal and one step for each named station."
            : error === 404
              ? "That page is no longer available."
              : "We could not check the saved copy. Try again.";
  const showSource = source !== undefined;
  const value = draft?.value;
  const typing = wishes ? [wish] : value ? phrases(value) : source ? [source] : [];
  const help =
    warning ?? (typing.some(Boolean) && closed !== JSON.stringify(typing) ? riskFor(typing) : null);
  const at = draft?.at ?? 0;
  const station = value?.stations[at];
  const edit = (changes: Partial<Path>, position = at) => {
    if (draft) keep({ ...draft, value: { ...draft.value, ...changes }, at: position });
  };
  const update = (patch: Partial<Station>) =>
    edit({ stations: value?.stations.map((s, i) => (i === at ? { ...s, ...patch } : s)) });
  return (
    <>
      <h1 key={title} tabIndex={-1} ref={focusHeading}>
        {title}
      </h1>
      {help && (
        <Help
          typing={!warning}
          hint={help.hint}
          close={() => {
            dismiss(help.hint ? help.key : JSON.stringify(typing));
            warn(null);
          }}
        />
      )}
      {volatile && (
        <p role="alert">This tab cannot keep drafts through a reload. Copy your words first.</p>
      )}
      {busy && <output>{snapshot ? "One moment…" : "Opening…"}</output>}
      {error !== 0 && (
        <p role="alert" tabIndex={-1} ref={focusHeading}>
          {problem}{" "}
          {error === 403 ? (
            <>
              <a href="/sign-in?next=/roadmap">Sign in</a>{" "}
              {!snapshot && <Button onClick={() => location.reload()}>Reload</Button>}
            </>
          ) : !snapshot || error === 409 ? (
            <Button onClick={() => location.reload()}>Reload</Button>
          ) : null}
        </p>
      )}
      <fieldset
        disabled={busy}
        onInput={() => {
          gate.reset();
          dismiss(undefined);
          warn(null);
          fail(0);
        }}
      >
        {snapshot && !draft && !showSource && !pages && undo && (
          <output>
            Saved.{" "}
            <Button className="link" onClick={() => change(undo, true)}>
              Undo
            </Button>
          </output>
        )}
        {snapshot &&
          (wishes ? (
            <>
              {withdrawn.map((item, index) => (
                <div key={item.id}>
                  <bdi>Withdrawn · {item.words}</bdi>{" "}
                  <Button
                    className="link"
                    onClick={() =>
                      change(
                        {
                          op: "save",
                          kind: "wish",
                          uid,
                          id: item.id,
                          content: { words: item.words },
                        },
                        true,
                      )
                    }
                  >
                    {!undo && index === 0 ? "Undo" : "Restore wish"}
                  </Button>
                </div>
              ))}
              <section>
                <form
                  noValidate
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (wish.trim())
                      change({
                        op: "save",
                        uid,
                        id: wishId,
                        kind: "wish",
                        content: { words: wish },
                      });
                    else fail(400);
                  }}
                >
                  <Area
                    name="goal"
                    label="What do you wish Tempo could do?"
                    maxLength={1000}
                    value={wish}
                    onChange={(e) => {
                      write(e.target.value);
                      newWishId(crypto.randomUUID());
                    }}
                  />
                  <p>Wishes are private. There’s no team inbox yet. Leave out private details.</p>
                  <Button type="submit" className="primary">
                    Send wish
                  </Button>
                </form>
              </section>
              <h2>My wishes</h2>
              {!snapshot.items.some((s) => s.kind === "wish") && <p>No wishes yet.</p>}
              {snapshot.items.map(
                (item) =>
                  item.kind === "wish" && (
                    <article key={item.id}>
                      <strong>{wishLabel[item.state]}</strong>
                      <p dir="auto">{item.content.words}</p>
                      <Button
                        className="link"
                        onClick={() =>
                          change({ op: "remove", uid, id: item.id, revision: item.revision })
                        }
                      >
                        Withdraw wish
                      </Button>
                    </article>
                  ),
              )}
            </>
          ) : draft && value && station ? (
            <section>
              <form
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  savePath(value);
                }}
              >
                <Field
                  label="Where I am"
                  name="goal"
                  maxLength={500}
                  value={value.start}
                  onChange={(e) => edit({ start: e.target.value })}
                />
                <Field
                  label="Where I want to be"
                  name="doneWhen"
                  maxLength={240}
                  value={value.goal}
                  onChange={(e) => edit({ goal: e.target.value })}
                />
                {!current &&
                  value.stations.length === 1 &&
                  !station.title &&
                  !station.step &&
                  !station.day && (
                    <Button
                      onClick={() => {
                        if (safe(phrases(value))) {
                          if (!value.start.trim() || !value.goal.trim()) fail(400);
                          else edit({ stations: sources.coach(value.goal, value.start) });
                        }
                      }}
                    >
                      Suggest stations with the sample coach
                    </Button>
                  )}
                {removed && (
                  <Button
                    onClick={() => {
                      const stations = value.stations.slice();
                      stations.splice(removed.at, 0, removed.value.stations[removed.at]);
                      edit({ stations }, removed.at);
                      restore(undefined);
                    }}
                  >
                    Undo station removal
                  </Button>
                )}
                <h2 aria-live="polite">
                  Station {at + 1} of {value.stations.length}
                </h2>
                <Field
                  label="Station name"
                  maxLength={240}
                  value={station.title}
                  onChange={(e) => update({ title: e.target.value })}
                />
                <Area
                  label="One next step"
                  rows={2}
                  maxLength={500}
                  value={station.step}
                  onChange={(e) => update({ step: e.target.value })}
                />
                <Field
                  label="Date (optional)"
                  type="date"
                  value={station.day}
                  onChange={(e) => update({ day: e.target.value })}
                />
                <div className="actions">
                  {at > 0 && (
                    <Button
                      onClick={() => {
                        if (safe(phrases(value))) edit({}, at - 1);
                      }}
                    >
                      Previous station
                    </Button>
                  )}
                  {at < value.stations.length - 1 ? (
                    <Button
                      onClick={() => {
                        if (safe(phrases(value))) edit({}, at + 1);
                      }}
                    >
                      Next station
                    </Button>
                  ) : (
                    at < (removed ? 18 : 19) && (
                      <Button
                        onClick={() => {
                          if (safe(phrases(value)))
                            edit({ stations: [...value.stations, blank()] }, at + 1);
                        }}
                      >
                        Add station
                      </Button>
                    )
                  )}
                  {value.stations.length > 1 && (
                    <Button
                      onClick={() => {
                        if (!safe(phrases(value))) return;
                        restore(draft);
                        edit(
                          { stations: value.stations.filter((_, i) => i !== at) },
                          Math.max(0, at - 1),
                        );
                      }}
                    >
                      Remove station
                    </Button>
                  )}
                </div>
                <Button type="submit" className="primary">
                  Save path
                </Button>
              </form>
            </section>
          ) : current ? (
            <PathView
              value={current.content}
              save={savePath}
              edit={(i) =>
                begin(
                  i === current.content.stations.length
                    ? { ...current.content, stations: [...current.content.stations, blank()] }
                    : current.content,
                  i,
                )
              }
              remove={() =>
                change({ op: "remove", uid, id: current.id, revision: current.revision })
              }
            />
          ) : pages ? (
            <>
              <h2>Choose a page</h2>
              <p>Each line becomes a step. Your page stays as it is.</p>
              {!pages.length && (
                <p>
                  No pages yet. <a href="/notes">Open Pages</a>
                </p>
              )}
              {pages.map((page) => (
                <Button
                  key={page.id}
                  onClick={() =>
                    run(async () => {
                      const note = await post<{ title: string; body: string }>({
                        op: "page",
                        uid,
                        id: page.id,
                      });
                      importText(note.body, note.title);
                    })
                  }
                >
                  {page.title || "Untitled page"}
                </Button>
              ))}
            </>
          ) : showSource ? (
            <section>
              <form
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  importText(source);
                }}
              >
                <Area
                  name="goal"
                  label="Paste a mind map. Put the goal first, then one branch per line."
                  value={source}
                  onChange={(e) => {
                    setSource(e.target.value);
                    rememberOutline(e.target.value);
                  }}
                />
                <Button type="submit" className="primary">
                  Preview path
                </Button>
              </form>
            </section>
          ) : (
            <>
              {paused.map((item) => (
                <Button
                  key={item.key}
                  onClick={() => {
                    const existing = snapshot.items.find((entry) => entry.id === item.id);
                    const stale = existing?.revision !== item.revision;
                    select(stale ? "" : item.id);
                    setDraft(
                      stale ? { ...item, id: crypto.randomUUID(), revision: undefined } : item,
                    );
                    fail(0);
                  }}
                >
                  Resume ·{" "}
                  {item.value.goal ||
                    item.value.start ||
                    item.value.stations[item.at].title ||
                    "Unfinished path"}
                </Button>
              ))}
              {!snapshot.items.some((s) => s.kind === "path") && (
                <p>Pick a goal. Start with one small step. Dates can wait.</p>
              )}
              {snapshot.items.map(
                (item) =>
                  item.kind === "path" && (
                    <article key={item.id}>
                      <Button className="link" onClick={() => select(item.id)}>
                        {item.content.goal}
                      </Button>
                      <p dir="auto">
                        {item.content.stations.find((s) => !s.done)?.step ?? "Path complete"}
                      </p>
                    </article>
                  ),
              )}
              <div className="actions">
                <Button className="primary" onClick={() => begin(fresh())}>
                  New path
                </Button>
                <Button
                  onClick={() =>
                    run(async () =>
                      setPages((await post<{ pages: PageRef[] }>({ op: "pages", uid })).pages),
                    )
                  }
                >
                  From a page
                </Button>
                <Button onClick={() => setSource(outline)}>From a mind map</Button>
              </div>
            </>
          ))}
        <Button
          className="link"
          onClick={() => {
            fail(0);
            warn(null);
            gate.reset();
            dismiss(undefined);
            if (draft) {
              setDraft(undefined);
              restore(undefined);
            } else if (pages || showSource) {
              setPages(undefined);
              setSource(undefined);
            } else if (current) select("");
            else back();
          }}
        >
          {draft || showSource ? "Cancel" : current || pages ? "All paths" : "What is coming"}
        </Button>
      </fieldset>
    </>
  );
}
