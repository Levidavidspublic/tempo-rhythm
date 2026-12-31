import { fail, reason } from "../../lib/insforge/flow/contract";
import { HelpFirst } from "./JobTeam";
import { usePlannerText } from "./Pages";
import { Artifact, Gallery, libraryOn } from "./Artifacts";
import { views } from "../../lib/dashboards/definition";
import { DashboardAccess } from "./DashboardAccess";
import { accessWords } from "../../lib/dashboards/words";
import { ChevronLeft, ChevronRight, Copy, Sparkles, Check } from "lucide-react";
import { useEffectEvent, useLayoutEffect, useRef } from "react";
import { dayWords, gallery } from "../../lib/dashboards/words";
import "./areas/dashboards.css";
import { type ReactNode, useId, useEffect, useState } from "react";
import { callFlow } from "../../lib/insforge/flow/operations";
import { roomsApi } from "../rooms/api";
import { collect, type Inputs } from "../../lib/dashboards/data";
import {
  checked,
  move,
  revise,
  sources,
  type Draft,
  type Library,
  type Pending,
  type Saved,
} from "../../lib/dashboards/definition";
import { kinds, templates } from "../../lib/dashboards/words";
import { Field, Loading, Select } from "./ui";
import { ChatArtifactView } from "../chat/ChatArtifact";
import { Checkbox } from "../ui/checkbox";
import { type Data, type Item } from "../../lib/dashboards/data";
import type { Block, Dashboard, Source } from "../../lib/dashboards/definition";
import { labels, steps, words as w } from "../../lib/dashboards/words";
import { shift } from "../../lib/insforge/flow/dates";
import { Button, useFlow } from "./ui";
import type { Screen } from "./routes";

const screens: Record<Source, Screen> = {
  open: "tasks",
  today: "plan",
  week: "plan",
  late: "tasks",
  minutes: "tracking",
  habits: "habits",
  checks: "habits",
  projects: "projects",
  goals: "goals",
  energy: "energy",
  events: "calendar",
  approvals: "rooms",
  agents: "agentMap",
  notes: "notes",
  artifacts: "chat",
  cards: "study",
  launch: "projects",
};
function Contents({ block, items }: { block: Block; items: Item[] }) {
  const { tick, run, day, go } = useFlow();
  const id = useId();
  const shown = items.slice(0, block.settings.limit);
  const done = items.filter((i) => i.done).length;
  switch (block.kind) {
    case "number":
      return (
        <strong className="text-6xl font-normal tabular-nums">
          {block.source === "minutes"
            ? items.reduce((sum, i) => sum + (i.value ?? 0), 0)
            : items.length}
        </strong>
      );
    case "progress":
      return (
        <div className="grid gap-3">
          <span className="text-4xl">
            {done} / {items.length} {w.done}
          </span>
          <div className="dash-meter" aria-hidden="true">
            <div style={{ width: (100 * done) / items.length + "%" }} />
          </div>
        </div>
      );
    case "chart": {
      const max = Math.max(...items.map((i) => i.value ?? 0));
      return (
        <ul className="grid gap-2">
          {items.map((i) => (
            <li key={i.text} className="flex items-center gap-3">
              <span className="dash-date">{dayWords(i.text, day)}</span>
              <span className="grow">
                <span
                  className="block h-3 rounded-full bg-(--tp-accent)"
                  style={{ width: (100 * (i.value ?? 0)) / max + "%" }}
                />
              </span>
              <span>{i.value}</span>
            </li>
          ))}
        </ul>
      );
    }
    case "calendar":
      return (
        <ol className="dash-days">
          {Array.from({ length: 7 }, (_, i) => {
            const date = shift(day, i);
            return (
              <li key={date} className="min-w-0">
                <strong>{dayWords(date, day)}</strong>
                {items
                  .filter((e) => e.value === i)
                  .map((e, j) => (
                    <p key={j}>{e.text}</p>
                  ))}
              </li>
            );
          })}
        </ol>
      );
    case "checklist":
      return (
        <ul>
          {shown.map(
            ({ task, text, detail }) =>
              task && (
                <li key={task._id}>
                  <div
                    className="dash-task flex min-h-11 cursor-pointer items-center gap-3 text-base"
                  >
                    <Checkbox
                      aria-label={text}
                      id={id + task._id}
                      checked={task.status === "done"}
                      onCheckedChange={() => run(() => tick(task))}
                    />
                    <Button className="text" onClick={() => go("tasks", task._id)}>
                      <span className={task.status === "done" ? "line-through" : ""}>{text}</span>
                    </Button>
                    {detail && (
                      <small className="ml-auto text-right">{dayWords(detail, day)}</small>
                    )}
                  </div>
                </li>
              )
          )}
        </ul>
      );
    case "artifact":
      return (
        <>
          {shown.map(
            (i, n) =>
              i.artifact && <ChatArtifactView key={n + i.artifact.program} artifact={i.artifact} />
          )}
        </>
      );
    case "note":
      return (
        <>
          {shown.map((i, n) => (
            <article key={n}>
              <strong>{i.text}</strong>
              <p className="whitespace-pre-line">{i.detail}</p>
            </article>
          ))}
        </>
      );
    case "timeline":
      return (
        <ol className="grid gap-3 border-l-2 border-(--tp-accent) pl-4">
          {shown.map((i, n) => (
            <li key={n}>
              <small>{i.detail}</small>
              <div>{i.text}</div>
            </li>
          ))}
        </ol>
      );
    case "needs":
    case "agent":
    case "list":
      return (
        <>
          <ul className="grid gap-3">
            {shown.map((i, n) => (
              <li key={n}>
                {block.source === "cards" ? (
                  <details>
                    <summary>{i.text}</summary>
                    {i.detail}
                  </details>
                ) : (
                  <>
                    <strong>{i.text}</strong>
                    {i.detail && <p>{i.detail}</p>}
                  </>
                )}
              </li>
            ))}
          </ul>
          {(block.kind !== "list" || items.length > shown.length) && (
            <Button onClick={() => go(block.kind === "needs" ? "needsYou" : screens[block.source])}>
              {block.kind === "needs" ? w.review : w.more}
            </Button>
          )}
        </>
      );
  }
}

export function Board({
  board,
  data,
  preview = false,
  failed,
  offline = false,
}: {
  board: Dashboard;
  data: Data;
  preview?: boolean;
  failed?: ReadonlySet<Source>;
  offline?: boolean;
}) {
  const { go } = useFlow();
  const first = board.blocks[0].source;
  const visible = board.blocks.filter(
    (b) => (libraryOn && b.settings.view) || data[b.source].length || b.kind === "needs"
  );
  return (
    <div lang="en" className="dash-board" data-style={board.style ?? "indigo"}>
      <style>{`
        .tf[data-zen-theme="dark"] .dash-gallery .dash-board:not([data-style="night"], [data-style="arcade"]) {
          --paper: var(--tp-night-paper);
          --wash: var(--tp-night-accent-wash);
          --accent: var(--tp-night-accent);
          --tp-ink: var(--tp-night-ink);
        }
        .tf[data-zen-theme="dark"] .dash-gallery .dash-board[data-style="ink"] {
          --paper: var(--tp-night-ground);
          --wash: var(--tp-night-caution-wash);
          --accent: var(--tp-night-caution);
        }
        .tf[data-zen-theme="dark"] .dash-gallery .dash-board[data-style="clay"] {
          --wash: var(--tp-night-danger-wash);
          --accent: var(--tp-night-danger);
        }
        .tf[data-zen-theme="dark"] .dash-gallery .dash-board[data-style="plain"] {
          --paper: var(--tp-night-sunken);
          --wash: var(--tp-night-ground);
          --accent: var(--tp-night-ink);
        }
        .tf .dash-gallery .dash-board .dash-block .dash-task :is(span, small) {
          font-size: max(18px, 1rem);
        }
      `}</style>
      <h2 className="sr-only" aria-live="polite">
        {board.name}
      </h2>
      {!board.blocks.some((b) => (libraryOn && b.settings.view) || data[b.source].length) ? (
        <div>
          <Button onClick={() => go(screens[first])}>
            {steps[first]}
          </Button>
        </div>
      ) : (
        <div className={"dash-layout " + board.layout}>
          {visible.map((block, i) => (
            <div
              className="dash-block"
              data-kind={block.kind}
              key={i + block.source + (block.settings.view ?? "")}
            >
              <h3>
                {libraryOn && block.settings.view
                  ? views[block.settings.view][0]
                  : block.kind === "progress" && block.source === "week"
                    ? gallery.weekProgress
                    : block.kind === "progress" && block.source === "launch"
                      ? gallery.launchProgress
                      : block.kind === "checklist" && block.source === "late"
                        ? gallery.lateTasks
                        : block.kind === "chart" && block.source === "minutes"
                          ? gallery.dailyFocus
                          : labels[block.source]}
              </h3>
              {libraryOn && block.settings.view ? (
                <Artifact
                  preview={preview}
                  view={block.settings.view}
                  limit={block.settings.limit}
                  items={data[block.source]}
                  state={
                    offline ? "offline" : failed?.has(block.source) && !data[block.source].length ? "error" : "ready"
                  }
                />
              ) : data[block.source].length ? (
                <Contents block={block} items={data[block.source]} />
              ) : (
                <p>{w.none}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const choices = Object.entries(sources).flatMap(([kind, list]) =>
  list.map(
    (source) =>
      ({
        kind,
        source,
        settings: { limit: kind === "artifact" ? 1 : 5 },
      }) as Block
  )
);
function blockName(b: Block) {
  if (libraryOn && b.settings.view) return views[b.settings.view][0];
  return kinds[b.kind] + " · " + labels[b.source];
}
type Edit = Draft & { saved?: Saved; proposal?: Pending };
function Editor({
  edit,
  set,
  busy,
  save,
  close,
}: {
  edit: Edit;
  set: (e: Edit) => void;
  busy: boolean;
  save: () => void;
  close: (reject: boolean) => void;
}) {
  const form = useId();
  const [choice, pick] = useState("0");
  const { current: d, past } = edit;
  const change = (fields: Partial<Dashboard>) =>
    set({ ...edit, ...revise(edit, { ...d, ...fields }) });
  const valid = !!checked(d);
  return (
    <fieldset disabled={busy} className="grid min-w-0 gap-4">
      {edit.proposal && (
        <legend>{edit.proposal.origin === "coach" ? w.suggested : w.external}</legend>
      )}
      <HelpFirst>
        <form id={form} className="grid gap-4" onSubmit={(event) => {
          event.preventDefault();
          if (valid && !busy) save();
        }}>
          <Field
            name="goal" label={w.name}
            value={d.name}
            maxLength={60}
            onChange={(e) => change({ name: e.target.value })}
          />
          <Field
            name="doneWhen" label={w.purpose}
            value={d.purpose}
            maxLength={150}
            onChange={(e) => change({ purpose: e.target.value })}
          />
        </form>
      </HelpFirst>
      <Select
        label={w.layout}
        value={d.layout}
        items={{ stack: w.stack, columns: w.columns }}
        onChange={(e) => change({ layout: e.target.value === "stack" ? "stack" : "columns" })}
      />
      <ol className="grid gap-3">
        {d.blocks.map((b, i) => (
          <li
            key={i}
            className="flex flex-wrap items-center gap-2 border-b border-(--tp-line) pb-3"
          >
            <strong className="mr-auto">
              {i + 1}. {blockName(b)}
            </strong>
            {i > 0 && (
              <Button
                aria-label={w.up + " " + labels[b.source]}
                onClick={() => change({ blocks: move(d.blocks, i, -1) })}
              >
                {w.up}
              </Button>
            )}
            {i < d.blocks.length - 1 && (
              <Button
                aria-label={w.down + " " + labels[b.source]}
                onClick={() => change({ blocks: move(d.blocks, i, 1) })}
              >
                {w.down}
              </Button>
            )}
            {d.blocks.length > 1 && (
              <Button
                aria-label={w.remove + " " + labels[b.source]}
                onClick={() => change({ blocks: d.blocks.filter((_, n) => n !== i) })}
              >
                {w.remove}
              </Button>
            )}
          </li>
        ))}
      </ol>
      {d.blocks.length < 12 && (
        <div className="flex flex-wrap items-end gap-3">
          <Select
            label={w.select}
            items={Object.fromEntries(choices.map((b, i) => [i, blockName(b)]))}
            value={choice}
            onChange={(e) => pick(e.target.value)}
          />
          <Button onClick={() => change({ blocks: [...d.blocks, choices[Number(choice)]] })}>
            {w.add}
          </Button>
        </div>
      )}
      {!valid && <p role="alert">{w.invalid}</p>}
      <div className="flex flex-wrap gap-2">
        {valid && (
          <Button className="primary" type="submit" form={form}>
            {edit.proposal ? w.accept : w.save}
          </Button>
        )}
        {!!past.length && (
          <Button onClick={() => set({ ...edit, ...revise(edit) })}>{w.undo}</Button>
        )}
        <Button onClick={() => close(false)}>{w.discard}</Button>
        {edit.proposal && <Button onClick={() => close(true)}>{w.reject}</Button>}
      </div>
      <h3>{w.preview}</h3>
    </fieldset>
  );
}

type Extra = Pick<Inputs, "calendar_events" | "flow_items" | "agents" | "approvals">;
const empty: Library = { boards: [], pending: [], artifacts: [] };
export function Dashboards({ children }: { children: ReactNode }) {
  const { uid, client, rows, cal, day, prefs, mock } = useFlow();
  const [browse, openGallery] = useState(false);
  const [offline, disconnect] = useState(false);
  useEffect(() => {
    const change = () => disconnect(!navigator.onLine);
    change();
    window.addEventListener("online", change);
    window.addEventListener("offline", change);
    return () => {
      window.removeEventListener("online", change);
      window.removeEventListener("offline", change);
    };
  }, []);
  const [extra, loaded] = useState<Extra>();
  const [lib, library] = useState<Library>(empty);
  const draft = usePlannerText("dashboard", "", "", {
    selected: "", style: "", name: "", purpose: "", layout: "", blocks: "", saved: "", proposal: "", requestId: "", attempted: "",
  });
  const [selected, select] = useState(draft.fields.selected || "0");
  const [edit, showEdit] = useState<Edit | undefined>(() => {
    const f = draft.fields;
    if (!f.blocks) return;
    try {
      // The text may still be incomplete. Validate the structure separately.
      const shape = checked({ name: "Draft", purpose: "Draft", style: f.style || undefined, layout: f.layout, blocks: JSON.parse(f.blocks) });
      if (!shape) return;
      const saved = f.saved ? JSON.parse(f.saved) : undefined;
      const proposal = f.proposal ? JSON.parse(f.proposal) : undefined;
      if (saved && !checked(saved.definition)) return;
      if (proposal && !checked(proposal.definition)) return;
      return { current: { ...shape, name: f.name, purpose: f.purpose }, past: [], saved, proposal };
    } catch {
      return;
    }
  });
  function set(next?: Edit) {
    if (!next) {
      draft.clear();
      reportSave("");
    } else {
      const { name, purpose, layout, blocks } = next.current;
      draft.change({
        selected, style: next.current.style ?? "", name, purpose, layout, blocks: JSON.stringify(blocks),
        saved: next.saved ? JSON.stringify(next.saved) : "",
        proposal: next.proposal ? JSON.stringify(next.proposal) : "",
      });
    }
    showEdit(next);
  }
  const [busy, wait] = useState(false);
  const [saveError, reportSave] = useState("");
  const [failed, setFailed] = useState<Set<Source>>();
  const [error, warn] = useState(false);
  const [rev, refresh] = useState(0);
  const [undo, remember] = useState<{ op: "delete" | "restore" | "undo"; row: Saved }>();
  useEffect(() => {
    let live = true;
    if (rev) warn(false);
    async function read() {
      const sources = await Promise.allSettled([
        client.list(uid, "calendar_events"),
        client.list(uid, "flow_items"),
        mock ? [] : callFlow<{ agents: Inputs["agents"] }>("updates", "map").then((r) => r.agents),
        mock ? [] : roomsApi({ op: "needs_you" }).then((r) => r.items as Inputs["approvals"]),
        mock ? empty : callFlow<Library>("dashboards", "list"),
      ]);
      if (!live) return;
      const [events, cards, map, needs, storage] = sources;
      const calendar_events = events.status === "fulfilled" ? events.value : [];
      const flow_items = cards.status === "fulfilled" ? cards.value : [];
      const agents = map.status === "fulfilled" ? map.value : [];
      const approvals = needs.status === "fulfilled" ? needs.value : [];
      const saved = storage.status === "fulfilled" ? storage.value : empty;
      const failures = new Set<Source>();
      if (events.status === "rejected") failures.add("events");
      if (cards.status === "rejected") failures.add("cards");
      if (map.status === "rejected") failures.add("agents");
      if (needs.status === "rejected" || storage.status === "rejected") failures.add("approvals");
      if (storage.status === "rejected") failures.add("artifacts");
      setFailed(failures);
      warn(sources.some((r) => r.status === "rejected"));
      if (!mock && storage.status === "fulfilled")
        library({
          ...saved,
          boards: saved.boards.filter((b) => checked(b.definition)),
          pending: saved.pending.filter((p) => checked(p.definition)),
        });
      loaded({ calendar_events, flow_items, agents, approvals });
    }
    void read().catch(() => {
      if (live) warn(true);
    });
    return () => {
      live = false;
    };
  }, [uid, client, mock, rev]);
  const saved = lib.boards.find((b) => b.id === selected);
  const base = saved?.definition ?? templates[Number(selected)] ?? templates[0];
  const [preview, previewStyle] = useState<{ id: string; style: Dashboard["style"] }>();
  const current = preview?.id === selected ? { ...base, style: preview.style } : base;
  const style = (edit?.current ?? current).style ?? "indigo";
  const root = useRef<HTMLDivElement>(null);
  const changeStyle = useEffectEvent((next: Dashboard["style"]) => {
    if (edit) set({ ...edit, current: { ...edit.current, style: next } });
    else previewStyle({ id: selected, style: next });
  });
  // The gallery owns the picker. Bind only the control above this board,
  // restoring its selection when a saved layout or unfinished draft opens.
  useLayoutEffect(() => {
    const picker = root.current?.closest(".dash-gallery")
      ?.querySelector<HTMLSelectElement>(":scope > label select");
    if (!picker) return;
    if (picker.value !== style) {
      picker.value = style;
      picker.dispatchEvent(new Event("change", { bubbles: true }));
    }
    const change = () => changeStyle(picker.value as Dashboard["style"]);
    picker.addEventListener("change", change);
    return () => picker.removeEventListener("change", change);
  }, [style]);
  const choices = [...templates.map((d, i) => ({ id: String(i), definition: d })), ...lib.boards];
  const index = Math.max(
    0,
    choices.findIndex((b) => b.id === selected)
  );
  const strip = useRef<HTMLDivElement>(null);
  const [count, resize] = useState(1);
  useEffect(() => {
    const node = strip.current;
    if (!node || !extra || edit || browse) return;
    const observer = new ResizeObserver(([entry]) =>
      resize(Math.min(3, Math.max(1, Math.floor(entry.contentRect.width / 270))))
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [extra, edit, browse]);
  const start = Math.min(Math.floor(index / count) * count, choices.length - count);
  function turn(by: number) {
    select(choices[(index + by + choices.length) % choices.length].id);
  }
  async function act(op: string, work: () => Promise<void>) {
    wait(true);
    reportSave("");
    warn(false);
    try {
      await work();
    } catch (failure) {
      const code = reason(failure);
      if (!edit) warn(true);
      else if (op === "reject") reportSave("Couldn’t decline the dashboard suggestion. Try again.");
      else if (code === "stale" || code === "conflict" || code === "missing")
        reportSave("Dashboard not saved. The saved version changed. Copy your draft before reopening it.");
      else if (code === "validation")
        reportSave("Dashboard not saved. Check the name, purpose and blocks.");
      else if (code === "forbidden" || code === "session" || code === "approval")
        reportSave("Dashboard not saved. Check your sign-in and access.");
      else reportSave("Couldn’t confirm the dashboard save. Check your connection. Your draft is still here.");
    } finally {
      wait(false);
    }
  }
  const pendingAdd = usePlannerText("dashboard-add", "", "", { requestId: "", attempted: "" });
  async function createCopy(definition: Dashboard): Promise<Saved> {
    // Only an identical gallery Add is a retry. Never give its receipt to the editor.
    if (!edit) {
      const attempted = JSON.stringify(definition);
      const previous = pendingAdd.fields;
      const requestId = previous.attempted === attempted && previous.requestId
        ? previous.requestId : crypto.randomUUID();
      pendingAdd.change({ requestId, attempted });
      try {
        const row = await callFlow<Saved>("dashboards", "save", { definition, requestId });
        pendingAdd.clear();
        return row;
      } catch (failure) {
        // Only a stale receipt proves this request can no longer recover the copy.
        if (reason(failure) === "stale") pendingAdd.clear();
        throw failure;
      }
    }
    // Old drafts contain one definition. Keep all possible creates until
    // we have an exact receipt, then pin subsequent writes to that board.
    const requestId = draft.fields.requestId || crypto.randomUUID();
    const prior = draft.fields.attempted ? JSON.parse(draft.fields.attempted) : [];
    const same = (a: Dashboard, b: Dashboard) =>
      JSON.stringify(checked(a)) === JSON.stringify(checked(b));
    async function update(row: Saved) {
      draft.change({ requestId, attempted: JSON.stringify({ row, pending: definition }) });
      return callFlow<Saved>("dashboards", "save", { id: row.id, version: row.version, definition });
    }
    if (prior.row) {
      const { boards } = await callFlow<Library>("dashboards", "list");
      const latest = boards.find((b) => b.id === prior.row.id);
      if (latest && checked(latest.definition)) {
        if (latest.version === prior.row.version && same(latest.definition, prior.row.definition))
          return update(latest);
        if (latest.version === prior.row.version + 1 && same(latest.definition, prior.pending))
          return same(latest.definition, definition) ? latest : update(latest);
      }
      return fail("stale");
    }
    const attempts: Dashboard[] = Array.isArray(prior) ? prior : [prior];
    const candidates = attempts.filter((d) => checked(d) && !same(d, definition));
    draft.change({ requestId, attempted: JSON.stringify([...candidates, definition]) });
    const create = (definition: Dashboard) =>
      callFlow<Saved>("dashboards", "save", { definition, requestId });
    try {
      return await create(definition);
    } catch (failure) {
      if (reason(failure) !== "stale") throw failure;
      for (const candidate of candidates.reverse()) {
        let receipt: Saved;
        try {
          receipt = await create(candidate);
        } catch (error) {
          if (reason(error) === "stale") continue;
          throw error;
        }
        if (!receipt.id || receipt.version !== 1 || !same(receipt.definition, candidate)) throw failure;
        return update(receipt);
      }
      throw failure;
    }
  }
  function write(
    op: "save" | "accept" | "undo" | "delete" | "restore",
    old?: Saved,
    reverting = false
  ) {
    const definition = edit?.current ?? old?.definition ?? (op === "save" ? current : undefined);
    if (!definition) return;
    const input = old ? { id: old.id, version: old.version } : {};
    const args =
      op === "accept"
        ? { proposal: edit?.proposal?.id, definition }
        : op === "save"
          ? { ...input, definition }
          : input;
    void act(op, async () => {
      const row = mock
        ? {
            id: old?.id ?? crypto.randomUUID(),
            version: (old?.version ?? 0) + 1,
            definition: op === "undo" && old ? old.definition : definition,
          }
        : op === "save" && !old
          ? await createCopy(definition)
          : await callFlow<Saved>("dashboards", op, args);
      const boards = lib.boards.filter((b) => b.id !== row.id);
      if (op !== "delete") boards.unshift(row);
      library({ ...lib, boards, pending: lib.pending.filter((p) => p.id !== edit?.proposal?.id) });
      previewStyle(undefined);
      select(op === "delete" ? "0" : row.id);
      set(undefined);
      remember(
        reverting
          ? undefined
          : {
              op: op === "delete" ? "restore" : row.version === 1 ? "delete" : "undo",
              row: mock && old && op === "save" ? { ...row, definition: old.definition } : row,
            }
      );
    });
  }
  function suggest() {
    void act("coach", async () => {
      await callFlow("dashboards", "coach", { template: Number(selected) });
      refresh((n) => n + 1);
    });
  }
  function close(reject: boolean) {
    if (!reject) return set(undefined);
    void act("reject", async () => {
      await callFlow("dashboards", "reject", { proposal: edit?.proposal?.id });
      library({ ...lib, pending: lib.pending.filter((p) => p.id !== edit?.proposal?.id) });
      set(undefined);
    });
  }
  if (libraryOn && browse)
    return (
      <div ref={root} className="dashboards" lang="en">
        <Gallery
          name={current.name}
          full={current.blocks.length >= 12}
          close={() => openGallery(false)}
          add={(block) => {
            const base = saved ? current : { ...current, name: w.copied(current.name) };
            set({
              ...revise({ current: base, past: [] }, { ...base, blocks: [...base.blocks, block] }),
              saved,
            });
            openGallery(false);
          }}
        />
      </div>
    );
  return (
    <div ref={root} className="dashboards" lang="en">
      {saveError && <div role="alert">{saveError}</div>}
      {error && (
        <div role="alert">
          {w.error} <Button onClick={() => refresh((n) => n + 1)}>{w.retry}</Button>
        </div>
      )}
      {mock && <small>{w.offline}</small>}
      {!extra ? (
        !error && <Loading />
      ) : (
        <>
          {!edit && (
            <fieldset disabled={busy} className="grid min-w-0 gap-3">
              <div className="dash-switch">
                <h2>{w.title}</h2>
                <span>
                  {index + 1} {gallery.of} {choices.length}
                </span>
                <Button aria-label={gallery.previous} onClick={() => turn(-1)}>
                  <ChevronLeft />
                </Button>
                <Button aria-label={gallery.next} onClick={() => turn(1)}>
                  <ChevronRight />
                </Button>
              </div>
              <div className="dash-strip" ref={strip}>
                {choices.slice(start, start + count).map(({ id, definition: d }) => (
                  <Button key={id} aria-pressed={selected === id} onClick={() => select(id)}>
                    <strong>
                      {d.name}
                      {selected === id && <Check aria-hidden="true" />}
                    </strong>
                    <span>{d.purpose}</span>
                  </Button>
                ))}
              </div>
              <div className="dash-tools">
                {libraryOn && <Button onClick={() => openGallery(true)}>Artifact gallery</Button>}
                {!saved && (
                  <Button className="primary" onClick={() => write("save")}>Add dashboard</Button>
                )}
                <Button
                  className={saved ? "primary" : undefined}
                  onClick={() =>
                    set({ current: { ...current, name: w.copied(current.name) }, past: [] })
                  }
                >
                  <Copy />
                  {w.copy}
                </Button>
                {saved ? (
                  <>
                    <Button onClick={() => set({ current, past: [], saved })}>{w.edit}</Button>
                    <Button onClick={() => write("delete", saved)}>{w.delete}</Button>
                  </>
                ) : (
                  !mock && (
                    <Button onClick={suggest}>
                      <Sparkles />
                      {w.coach}
                    </Button>
                  )
                )}
                {undo && (
                  <Button onClick={() => write(undo.op, undo.row, true)}>
                    {undo.op === "restore" ? w.restore : w.undoSave}
                  </Button>
                )}
              </div>
              {lib.boards
                .filter((b) => b.undoable && b.id !== undo?.row.id)
                .map((b) => (
                  <Button
                    key={b.id}
                    onClick={() => write(b.version === 1 ? "delete" : "undo", b, true)}
                  >
                    {w.undoSave} · {b.definition.name}
                  </Button>
                ))}
              {!!lib.pending.length && <h3>{labels.approvals}</h3>}
              {lib.pending.map((p) => (
                <Button
                  key={p.id}
                  onClick={() => set({ current: p.definition, past: [], proposal: p })}
                >
                  {w.review} · {p.origin === "coach" ? w.suggested : p.agent || w.external} ·{" "}
                  {p.target
                    ? accessWords.change +
                      " " +
                      (lib.boards.find((b) => b.id === p.target)?.definition.name ??
                        accessWords.inactive)
                    : accessWords.create}{" "}
                  · {p.definition.name}
                </Button>
              ))}
            </fieldset>
          )}
          {edit?.proposal?.target && (
            <strong>
              {accessWords.change}{" "}
              {lib.boards.find((b) => b.id === edit.proposal?.target)?.definition.name ??
                accessWords.inactive}
            </strong>
          )}
          {edit && (
            <Editor
              edit={edit}
              busy={busy}
              set={set}
              save={() => write(edit.proposal ? "accept" : "save", edit.saved)}
              close={close}
            />
          )}
          <Board
            key={selected}
            preview={!!edit}
            failed={failed}
            offline={offline}
            board={edit?.current ?? current}
            data={collect(
              {
                ...rows,
                ...extra,
                artifacts: lib.artifacts,
                approvals: [
                  ...lib.pending.map((p) => ({
                    text: p.definition.name,
                    from: p.agent ?? w.suggested,
                  })),
                  ...extra.approvals,
                ],
              },
              day,
              cal,
              prefs.weekStartsOn
            )}
          />
        </>
      )}
      {!mock && !edit && (
        <DashboardAccess
          key={selected}
          board={saved}
          boards={lib.boards}
          onSaved={(row) => {
            library((last) => ({
              ...last,
              boards: last.boards.map((b) => b.id === row.id && b.version < row.version ? row : b),
            }));
            remember((last) => last?.row.id === row.id && last.row.version < row.version ? undefined : last);
          }}
        />
      )}
      <details open>
        <summary>{w.stats}</summary>
        {children}
      </details>
    </div>
  );
}
