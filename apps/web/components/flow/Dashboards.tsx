import { DashboardAccess } from "./DashboardAccess";
import { accessWords } from "../../lib/dashboards/words";
import { Label } from "../ui/label";
import { Progress } from "../ui/progress";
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
function weekday(d: string) {
  return new Date(d).toLocaleDateString("en", {
    weekday: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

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
          <Progress
            className="w-full"
            aria-label={labels[block.source]}
            value={done}
            max={items.length}
          />
        </div>
      );
    case "chart": {
      const max = Math.max(...items.map((i) => i.value ?? 0));
      return (
        <ul className="grid gap-2">
          {items.map((i) => (
            <li key={i.text} className="flex items-center gap-3">
              <span className="w-16 shrink-0">{weekday(i.text)}</span>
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
        <ol className="grid gap-3 md:grid-cols-7">
          {Array.from({ length: 7 }, (_, i) => {
            const date = shift(day, i);
            return (
              <li key={date} className="min-w-0 border-t border-(--tp-line) pt-2">
                <strong>{weekday(date)}</strong>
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
                  <Label
                    htmlFor={id + task._id}
                    className="flex min-h-11 cursor-pointer items-center gap-3 text-base"
                  >
                    <Checkbox
                      id={id + task._id}
                      checked={task.status === "done"}
                      onCheckedChange={() => run(() => tick(task))}
                    />
                    <span className={task.status === "done" ? "line-through" : ""}>{text}</span>
                    {detail && <small className="ml-auto shrink-0">{weekday(detail)}</small>}
                  </Label>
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

export function Board({ board, data }: { board: Dashboard; data: Data }) {
  const { go } = useFlow();
  const first = board.blocks[0].source;
  const visible = board.blocks.filter((b) => data[b.source].length || b.kind === "needs");
  return (
    <div lang="en" className="grid min-w-0 gap-5 wrap-anywhere">
      <header>
        <h2>{board.name}</h2>
        <p>{board.purpose}</p>
      </header>
      {!board.blocks.some((b) => data[b.source].length) ? (
        <div>
          <Button className="primary" onClick={() => go(screens[first])}>
            {steps[first]}
          </Button>
        </div>
      ) : (
        <div className={board.layout === "columns" ? "grid gap-6 md:grid-cols-2" : "grid gap-6"}>
          {visible.map((block, i) => (
            <div
              key={i + block.source}
              className={
                "grid min-w-0 content-start justify-items-stretch gap-3 " +
                (i === 0
                  ? "col-span-full rounded-3xl bg-(--tp-accent-wash) p-5 md:p-8"
                  : block.kind === "calendar"
                    ? "col-span-full"
                    : "")
              }
            >
              <h3>{labels[block.source]}</h3>
              {data[block.source].length ? (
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
      <Field
        label={w.name}
        value={d.name}
        maxLength={60}
        onChange={(e) => change({ name: e.target.value })}
      />
      <Field
        label={w.purpose}
        value={d.purpose}
        maxLength={150}
        onChange={(e) => change({ purpose: e.target.value })}
      />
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
          <Button className="primary" onClick={save}>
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
  const [extra, loaded] = useState<Extra>();
  const [lib, library] = useState<Library>(empty);
  const [selected, select] = useState("0");
  const [edit, set] = useState<Edit>();
  const [busy, wait] = useState(false);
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
  const current = saved?.definition ?? templates[Number(selected)] ?? templates[0];
  const options = Object.fromEntries([
    ...templates.map((d, i) => [String(i), d.name]),
    ...lib.boards.map((b) => [b.id, b.definition.name]),
  ]);
  async function act(work: () => Promise<void>) {
    wait(true);
    warn(false);
    try {
      await work();
    } catch {
      warn(true);
    } finally {
      wait(false);
    }
  }
  function write(
    op: "save" | "accept" | "undo" | "delete" | "restore",
    old?: Saved,
    reverting = false
  ) {
    const definition = edit?.current ?? old?.definition;
    if (!definition) return;
    const input = old ? { id: old.id, version: old.version } : {};
    const args =
      op === "accept"
        ? { proposal: edit?.proposal?.id, definition }
        : op === "save"
          ? { ...input, definition }
          : input;
    void act(async () => {
      const row = mock
        ? {
            id: old?.id ?? crypto.randomUUID(),
            version: (old?.version ?? 0) + 1,
            definition: op === "undo" && old ? old.definition : definition,
          }
        : await callFlow<Saved>("dashboards", op, args);
      const boards = lib.boards.filter((b) => b.id !== row.id);
      if (op !== "delete") boards.unshift(row);
      library({ ...lib, boards, pending: lib.pending.filter((p) => p.id !== edit?.proposal?.id) });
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
    void act(async () => {
      await callFlow("dashboards", "coach", { template: Number(selected) });
      refresh((n) => n + 1);
    });
  }
  function close(reject: boolean) {
    if (!reject) return set(undefined);
    void act(async () => {
      await callFlow("dashboards", "reject", { proposal: edit?.proposal?.id });
      library({ ...lib, pending: lib.pending.filter((p) => p.id !== edit?.proposal?.id) });
      set(undefined);
    });
  }
  return (
    <div className="grid min-w-0 gap-6" lang="en">
      <h2>{w.title}</h2>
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
              <Select
                label={w.choose}
                items={options}
                value={selected}
                onChange={(e) => select(e.target.value)}
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  onClick={() =>
                    set({ current: { ...current, name: w.copied(current.name) }, past: [] })
                  }
                >
                  {w.copy}
                </Button>
                {saved ? (
                  <>
                    <Button onClick={() => set({ current, past: [], saved })}>{w.edit}</Button>
                    <Button onClick={() => write("delete", saved)}>{w.delete}</Button>
                  </>
                ) : (
                  !mock && <Button onClick={suggest}>{w.coach}</Button>
                )}
                {undo && (
                  <Button onClick={() => write(undo.op, undo.row, true)}>
                    {undo.op === "restore" ? w.restore : w.undoSave}
                  </Button>
                )}
              </div>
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
            board={edit?.current ?? current}
            data={collect(
              { ...rows, ...extra, artifacts: lib.artifacts },
              day,
              cal,
              prefs.weekStartsOn
            )}
          />
        </>
      )}
      {!mock && !edit && <DashboardAccess key={selected} board={saved} boards={lib.boards} />}
      <details>
        <summary>{w.stats}</summary>
        {children}
      </details>
    </div>
  );
}
