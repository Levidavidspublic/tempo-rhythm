import { parseTempoBlocks, projectPageText } from "@tempo/utils";
import { FileText, LayoutTemplate } from "lucide-react";
import { useState } from "react";
import Markdown from "react-markdown";
import { newTaskBlock, tempoFence } from "@/lib/editor/markdown-model";
import { fail, type Period, type Row, reason } from "@/lib/insforge/flow/contract";
import { isoMonday, shift, week } from "@/lib/insforge/flow/dates";
import { emptyPage, independent, toggleBlock } from "@/lib/insforge/flow/markdown";
import { templatePageDraft } from "@/lib/template-pages";
import {
  Area,
  Button,
  Empty,
  Field,
  Form,
  Links,
  Missing,
  Remove,
  Select,
  To,
  useFlow,
  value,
} from "./ui";

type Note = Row<"notes">;
export function Prose({
  body,
  change,
  tick,
}: {
  body: string;
  change?: (body: string) => void;
  tick?: (id: string) => void;
}) {
  return (
    <div className="stack">
      {parseTempoBlocks(body).map((s, i) => {
        if (s.kind === "broken")
          return (
            <p key={i}>
              This block needs repair. Its original content will be kept.
            </p>
          );
        if (s.kind === "markdown")
          return change ? (
            <Area
              key={i}
              label="Markdown"
              value={s.source}
              onChange={(e) =>
                change(
                  body.slice(0, s.start) +
                    e.target.value +
                    (s.end < body.length && !e.target.value.endsWith("\n") ? "\n" : "") +
                    body.slice(s.end)
                )
              }
            />
          ) : (
            <div key={i} className="prose" dir="auto">
              <Markdown
                skipHtml
                disallowedElements={["img", "a"]}
                unwrapDisallowed
                components={{ h1: ({ children }) => <h2>{children}</h2> }}
              >
                {s.source}
              </Markdown>
            </div>
          );
        const b = s.block;
        if (b.type === "page-meta") return null;
        if (b.type === "template")
          return (
            <h3 key={b.id} dir="auto">
              {b.data.name}
            </h3>
          );
        return (
          <label key={b.id} dir="auto">
            <input
              type="checkbox"
              checked={b.data.status === "done"}
              disabled={!tick}
              onChange={() => tick?.(b.id)}
            />
            {b.data.title}
          </label>
        );
      })}
    </div>
  );
}
export function MarkdownEditor({
  note,
  period,
  date,
}: {
  note?: Note;
  period?: "daily" | "weekly";
  date?: string;
}) {
  const { update, create, run, go, remove, client, uid } = useFlow();
  const [title, name] = useState(note?.title ?? date ?? "");
  const [body, set] = useState(() => {
    const source = note?.body ?? "";
    const last = parseTempoBlocks(source).at(-1);
    return last?.kind === "valid" ? source + "\n" : source;
  });
  const [saved, markSaved] = useState({ title, body });
  const [preview, show] = useState(false);
  const [inline, write] = useState("");
  const [winner, found] = useState<Note>();
  if (winner)
    return (
      <>
        <p>
          A page already exists. Open it to review your draft.
        </p>
        <To screen="page" id={winner._id} />
        <Prose body={body} />
      </>
    );
  async function save(next: string) {
    if (!title.trim()) return fail("validation");
    if (note) return update("notes", note._id, { body: next, title });
    try {
      return await create("notes", {
        title,
        body: next.trim() ? next : emptyPage(period ?? "plain", date),
        date,
        pageType: period,
        periodType: period,
      });
    } catch (e) {
      if (reason(e) !== "conflict") throw e;
      const other = (await client.list(uid, "notes")).find(
        (n) => n.pageType === period && n.date === date
      );
      if (!other) throw e;
      found(other);
    }
  }
  return (
    <>
      <div className="editor-head">
        <Field
          label="Title"
          required
          value={title}
          onChange={(e) => name(e.target.value)}
        />
        <div className="line">
          <Button aria-pressed={preview} onClick={() => show(!preview)}>
            {preview ? "Edit" : "Preview"}
          </Button>
          <Button
            className="primary"
            onClick={() =>
              run(
                () => save(body),
                () => markSaved({ title, body })
              )
            }
          >
            Save page
          </Button>
        </div>
      </div>
      {(title !== saved.title || body !== saved.body) && <output>Unsaved changes</output>}
      <Prose
        body={body}
        change={preview ? undefined : set}
        tick={(id) =>
          run(async () => {
            const next = toggleBlock(body, id);
            await save(next);
            markSaved({ title, body: next });
            set((current) => (current === body ? next : current));
          })
        }
      />
      {!preview && (
        <div className="line">
          <Field
            label="Inline task"
            maxLength={500}
            value={inline}
            onChange={(e) => write(e.target.value)}
          />
          <Button
            disabled={!inline.trim()}
            onClick={() => {
              set(`${body}\n${tempoFence(newTaskBlock(inline.trim()))}\n`);
              write("");
            }}
          >
            Insert
          </Button>
        </div>
      )}
      {note && !period && note.pageType !== "project" && (
        <div className="line">
          <Button
            onClick={() =>
              run(() =>
                create("templates", { name: title, body, periodType: note.periodType ?? "none" })
              )
            }
          >
            Save as template
          </Button>
          <Button
            className="remove"
            onClick={() =>
              run(
                () => remove("notes", note._id),
                () => go("notes")
              )
            }
          >
            Remove
          </Button>
        </div>
      )}
    </>
  );
}
function PeriodPage({ period }: { period: "daily" | "weekly" }) {
  const { id, day, rows } = useFlow();
  const [date, set] = useState(period === "weekly" ? (isoMonday(id) ?? week(day)) : day);
  const diff = period === "weekly" ? 7 : 1;
  const note = rows.notes.find((n) => n.pageType === period && n.date === date);
  return (
    <>
      <div className="line period-nav">
        <Button onClick={() => set(shift(date, -diff))}>Previous</Button>
        <bdi>{date}</bdi>
        <Button onClick={() => set(shift(date, diff))}>Next</Button>
      </div>
      <MarkdownEditor key={date} note={note} date={date} period={period} />
    </>
  );
}
export function Pages() {
  const { screen, rows, id, remove, create, day, go, run, update } = useFlow();
  const [query, set] = useState("");
  if (screen === "daily" || screen === "weekly") return <PeriodPage period={screen} />;
  if (screen === "page") {
    const note = rows.notes.find((n) => n._id === id);
    return note ? <MarkdownEditor note={note} /> : <Missing back="notes" />;
  }
  if (screen !== "journal" && screen !== "notes") return <Templates />;
  const journal = screen === "journal";
  const notes = rows.notes
    .filter(
      (n) =>
        (!journal || n.pageType === "journal") &&
        `${n.title} ${projectPageText(n.body).searchText}`
          .toLocaleLowerCase()
          .includes(query.trim().toLocaleLowerCase())
    )
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.updatedAt - a.updatedAt);
  return (
    <>
      {journal ? (
        <Form
          className="paper"
          label="Add reflection"
          submit={async (d) =>
            go(
              "page",
              await create("notes", {
                title: value(d, "title") || day,
                date: day,
                pageType: "journal",
                body: value(d, "body"),
              })
            )
          }
        >
          <Field label="Title" name="title" placeholder={day} />
          <Area required name="body" label="Reflection" />
        </Form>
      ) : (
        <Links primary="newPage" to={["newPage", "daily", "weekly", "journal", "templates"]} />
      )}
      <Field
        type="search"
        label="Search pages"
        value={query}
        onChange={(e) => set(e.target.value)}
      />
      {!notes.length && <Empty />}
      {notes.map((n) => (
        <div className="row note-row" key={n._id}>
          <To className="grow text" screen="page" id={n._id}>
            <FileText size={20} aria-hidden="true" />
            <span>
              <bdi>{n.title}</bdi>
              <small dir="auto">{projectPageText(n.body).searchText.slice(0, 90)}</small>
            </span>
          </To>
          {journal ? (
            <small>{n.date}</small>
          ) : (
            <>
              <Button
                aria-pressed={!!n.pinned}
                onClick={() => run(() => update("notes", n._id, { pinned: !n.pinned }))}
              >
                {n.pinned ? "Unpin" : "Pin"}
              </Button>
              <Remove onClick={() => remove("notes", n._id)} />
            </>
          )}
        </div>
      ))}
    </>
  );
}
function Templates() {
  const { screen, rows, id, draft, setDraft, go, day, create, run } = useFlow();
  const [title, name] = useState("");
  const [text, set] = useState("");
  if (screen === "sketch")
    return (
      <>
        <Area
          label="One heading per line"
          value={text}
          onChange={(e) => set(e.target.value)}
        />
        <Button
          className="primary"
          disabled={!text.trim()}
          onClick={() => {
            setDraft(
              text
                .split("\n")
                .filter((s) => s.trim())
                .map((s) => `## ${s.trim()}`)
                .join("\n\n")
            );
            go("builder");
          }}
        >
          Open builder
        </Button>
      </>
    );
  if (screen === "builder") return <Builder draft={draft} />;
  if (screen === "editor") {
    const template = rows.templates.find((r) => r._id === id);
    return template ? (
      <Builder template={template} draft={template.body} />
    ) : (
      <Missing back="templates" />
    );
  }
  const library = [
    {
      _id: "daily",
      name: "Daily check-in",
      body: "## {{weekday}} · {{date}}\n\nOne small priority",
    },
    {
      _id: "weekly",
      name: "Weekly reset",
      body: "## Week {{week}}\n\nWhat can wait?",
    },
    {
      _id: "reflection",
      name: "Reflection",
      body: "## {{date}}\n\nWhat helped?",
    },
    ...rows.flow_items.filter((m) => m.enabled).map((m) => ({ ...m, name: m.title })),
    ...rows.templates,
  ];
  if (screen === "run") {
    const template = library.find((r) => r._id === id);
    if (!template) return <Missing back="templates" />;
    const page = templatePageDraft(template, { title, isoDate: day });
    return (
      <>
        <Field
          label="Page title"
          placeholder={page.title}
          value={title}
          onChange={(e) => name(e.target.value)}
        />
        <Prose body={page.body} />
        <Button
          className="primary"
          onClick={() =>
            run(async () =>
              go(
                "page",
                await create("notes", {
                  title: page.title,
                  body: independent(page.body),
                  pageType: "plain",
                })
              )
            )
          }
        >
          Create page
        </Button>
      </>
    );
  }
  return (
    <>
      {screen === "newPage" ? (
        <Form
          className="line"
          label="Start blank"
          submit={async (d) =>
            go(
              "page",
              await create("notes", {
                title: value(d, "title"),
                body: emptyPage("plain"),
                pageType: "plain",
              })
            )
          }
        >
          <Field name="title" required label="Title" />
        </Form>
      ) : (
        <Links primary="builder" to={["builder", "sketch", "modules"]} />
      )}
      <h2>Preview a template</h2>
      <div className="collection">
        {library.map((item) => (
          <section className="template-tile" key={item._id}>
            <To className="text tile-title" screen="run" id={item._id}>
              <LayoutTemplate size={20} aria-hidden="true" />
              <bdi>{item.name}</bdi>
            </To>
            <p className="quiet" dir="auto">
              {projectPageText(item.body).searchText.slice(0, 120)}
            </p>
            {"periodType" in item && <To screen="editor" id={item._id} />}
          </section>
        ))}
      </div>
    </>
  );
}
function Builder({ draft, template }: { draft: string; template?: Row<"templates"> }) {
  const { create, update, remove, go, setDraft, run, day } = useFlow();
  const [body, set] = useState(draft);
  const [name, title] = useState(template?.name ?? "");
  const [preview, show] = useState(false);
  const done = () => {
    setDraft("");
    go("templates");
  };
  return (
    <>
      <Form
        className="builder"
        after={done}
        submit={(d) => {
          if (!body.trim()) return fail("validation");
          const data = { name, body, periodType: value(d, "period") as Period };
          return template ? update("templates", template._id, data) : create("templates", data);
        }}
      >
        <Field
          label="Name"
          value={name}
          onChange={(e) => title(e.target.value)}
          required
        />
        <Select
          label="Period"
          name="period"
          defaultValue={template?.periodType}
          items={{
            none: "None",
            daily: "Daily",
            weekly: "Weekly",
            monthly: "Monthly",
          }}
        />
        <Button onClick={() => show(!preview)}>
          {preview ? "Edit" : "Preview"}
        </Button>
        <Prose
          body={
            preview
              ? templatePageDraft({ name, body }, { title: name, isoDate: day }).body
              : body
          }
          change={preview ? undefined : set}
        />
        {!preview && <BlockMenu body={body} set={set} />}
      </Form>
      {template && (
        <Button
          className="remove"
          onClick={() => run(() => remove("templates", template._id), done)}
        >
          Remove
        </Button>
      )}
    </>
  );
}

// The builder works on the draft only. Preserve opaque or damaged fences verbatim.
function BlockMenu({ body, set }: { body: string; set: (body: string) => void }) {
  const parts = parseTempoBlocks(body).flatMap((segment) => {
    if (segment.kind !== "markdown") {
      const editable = segment.kind === "valid" && segment.block.type !== "page-meta";
      return [{ source: segment.source, editable, label: "Tempo block" }];
    }
    const chunks = /```|~~~/.test(segment.source)
      ? [segment.source]
      : segment.source.split(/(?=^#{1,6} )/m);
    return chunks.map((source) => ({
      source,
      editable: !!source.trim(),
      label: source.trim().split("\n")[0].slice(0, 48),
    }));
  });
  const indices = parts.flatMap((part, index) => (part.editable ? [index] : []));
  if (!indices.length) return null;
  function change(index: number, delta: number) {
    const sources = parts.map((p) => p.source);
    const here = indices[index],
      there = indices[index + delta];
    if (delta === 0) {
      if (!confirm("Remove this block from the draft?")) return;
      sources[here] = "";
    } else {
      if (there === undefined) return;
      [sources[here], sources[there]] = [sources[there], sources[here]];
      for (const i of [here, there]) {
        if (i < parts.length - 1 && !sources[i].endsWith("\n")) sources[i] += "\n";
      }
    }
    set(sources.join(""));
  }
  return (
    <details className="block-menu">
      <summary>Arrange blocks</summary>
      {indices.map((i, index) => (
        <div className="row" key={i}>
          <bdi className="grow">{parts[i].label}</bdi>
          <Button disabled={!index} onClick={() => change(index, -1)}>
            Move up
          </Button>
          <Button disabled={index === indices.length - 1} onClick={() => change(index, 1)}>
            Move down
          </Button>
          <Button className="remove" onClick={() => change(index, 0)}>
            Delete
          </Button>
        </div>
      ))}
    </details>
  );
}
