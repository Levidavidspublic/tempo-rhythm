import { parseTempoBlocks, projectPageText } from "@tempo/utils";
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
  const { t } = useFlow();
  return (
    <div className="stack">
      {parseTempoBlocks(body).map((s, i) => {
        if (s.kind === "broken")
          return (
            <p key={i}>
              {t(
                "This block needs repair. Its original content will be kept.",
                "המקטע דורש תיקון. התוכן המקורי יישמר."
              )}
            </p>
          );
        if (s.kind === "markdown")
          return change ? (
            <Area
              key={i}
              label={t("Markdown", "טקסט Markdown")}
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
              <Markdown skipHtml disallowedElements={["img", "a"]} unwrapDisallowed>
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
  const { update, t, create, run, go, remove, client, uid } = useFlow();
  const [title, name] = useState(note?.title ?? date ?? "");
  const [body, set] = useState(() => {
    const source = note?.body ?? "";
    const last = parseTempoBlocks(source).at(-1);
    return last?.kind === "valid" ? source + "\n" : source;
  });
  const [preview, show] = useState(false);
  const [inline, write] = useState("");
  const [winner, found] = useState<Note>();
  if (winner)
    return (
      <>
        <p>
          {t(
            "A page already exists. Open it to review your draft.",
            "כבר קיים דף. אפשר לפתוח אותו ולבדוק את הטיוטה."
          )}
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
      <Field
        label={t("Title", "כותרת")}
        required
        value={title}
        onChange={(e) => name(e.target.value)}
      />
      <div className="line">
        <Button aria-pressed={preview} onClick={() => show(!preview)}>
          {preview ? t("Edit", "עריכה") : t("Preview", "תצוגה מקדימה")}
        </Button>
        <Button className="primary" onClick={() => run(() => save(body))}>
          {t("Save page", "שמירת דף")}
        </Button>
      </div>
      <Prose
        body={body}
        change={preview ? undefined : set}
        tick={(id) =>
          run(async () => {
            const next = toggleBlock(body, id);
            await save(next);
            set(next);
          })
        }
      />
      {!preview && (
        <div className="line">
          <Field
            label={t("Inline task", "משימה בדף")}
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
            {t("Insert", "הוספה")}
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
            {t("Save as template", "שמירה כתבנית")}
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
            {t("Remove", "הסרה")}
          </Button>
        </div>
      )}
    </>
  );
}
function PeriodPage({ period }: { period: "daily" | "weekly" }) {
  const { id, day, t, rows } = useFlow();
  const [date, set] = useState(period === "weekly" ? (isoMonday(id) ?? week(day)) : day);
  const diff = period === "weekly" ? 7 : 1;
  const note = rows.notes.find((n) => n.pageType === period && n.date === date);
  return (
    <>
      <div className="line">
        <Button onClick={() => set(shift(date, -diff))}>{t("Previous", "הקודם")}</Button>
        <bdi>{date}</bdi>
        <Button onClick={() => set(shift(date, diff))}>{t("Next", "הבא")}</Button>
      </div>
      <MarkdownEditor key={date} note={note} date={date} period={period} />
    </>
  );
}
export function Pages() {
  const { screen, rows, id, t, remove, create, day, go, run, update } = useFlow();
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
          label={t("Add reflection", "הוספת מחשבה")}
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
          <Field label={t("Title", "כותרת")} name="title" placeholder={day} />
          <Area required name="body" label={t("Reflection", "מחשבות")} />
        </Form>
      ) : (
        <Links to={["newPage", "daily", "weekly", "journal", "templates"]} />
      )}
      <Field
        type="search"
        label={t("Search pages", "חיפוש בדפים")}
        value={query}
        onChange={(e) => set(e.target.value)}
      />
      {!notes.length && <Empty />}
      {notes.map((n) => (
        <div className="row" key={n._id}>
          <To className="grow text" screen="page" id={n._id}>
            <bdi>{n.title}</bdi>
          </To>
          {journal ? (
            <small>{n.date}</small>
          ) : (
            <>
              <Button
                aria-pressed={!!n.pinned}
                onClick={() => run(() => update("notes", n._id, { pinned: !n.pinned }))}
              >
                {n.pinned ? t("Unpin", "ביטול נעיצה") : t("Pin", "נעיצה")}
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
  const { screen, rows, t, id, draft, setDraft, go, lang, day, create, run } = useFlow();
  const [title, name] = useState("");
  const [text, set] = useState("");
  if (screen === "sketch")
    return (
      <>
        <Area
          label={t("One heading per line", "כותרת בכל שורה")}
          value={text}
          onChange={(e) => set(e.target.value)}
        />
        <Button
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
          {t("Open builder", "מעבר לבנייה")}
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
      name: t("Daily check-in", "סיכום יומי"),
      body: t(
        "## {{weekday}} · {{date}}\n\nOne small priority",
        "## {{weekday}} · {{date}}\n\nדבר אחד שחשוב לי"
      ),
    },
    {
      _id: "weekly",
      name: t("Weekly reset", "פתיחת שבוע"),
      body: t("## Week {{week}}\n\nWhat can wait?", "## שבוע {{week}}\n\nמה יכול לחכות?"),
    },
    {
      _id: "reflection",
      name: t("Reflection", "מחשבה"),
      body: t("## {{date}}\n\nWhat helped?", "## {{date}}\n\nמה עזר?"),
    },
    ...rows.flow_items.filter((m) => m.enabled).map((m) => ({ ...m, name: m.title })),
    ...rows.templates,
  ];
  if (screen === "run") {
    const template = library.find((r) => r._id === id);
    if (!template) return <Missing back="templates" />;
    const page = templatePageDraft(template, { title, lang, isoDate: day });
    return (
      <>
        <Field
          label={t("Page title", "כותרת הדף")}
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
          {t("Create page", "יצירת דף")}
        </Button>
      </>
    );
  }
  return (
    <>
      {screen === "newPage" ? (
        <Form
          label={t("Start blank", "יצירת דף ריק")}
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
          <Field name="title" required label={t("Title", "כותרת")} />
        </Form>
      ) : (
        <Links to={["builder", "sketch", "modules"]} />
      )}
      <h2>{t("Preview a template", "תצוגה מקדימה של תבנית")}</h2>
      {library.map((item) => (
        <div className="row" key={item._id}>
          <To className="text grow" screen="run" id={item._id}>
            <bdi>{item.name}</bdi>
          </To>
          {"periodType" in item && <To screen="editor" id={item._id} />}
        </div>
      ))}
    </>
  );
}
function Builder({ draft, template }: { draft: string; template?: Row<"templates"> }) {
  const { t, create, update, remove, go, setDraft, run, lang, day } = useFlow();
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
        after={done}
        submit={(d) => {
          if (!body.trim()) return fail("validation");
          const data = { name, body, periodType: value(d, "period") as Period };
          return template ? update("templates", template._id, data) : create("templates", data);
        }}
      >
        <Field
          label={t("Name", "שם")}
          value={name}
          onChange={(e) => title(e.target.value)}
          required
        />
        <Select
          label={t("Period", "תקופה")}
          name="period"
          defaultValue={template?.periodType}
          items={{
            none: t("None", "ללא"),
            daily: t("Daily", "יומי"),
            weekly: t("Weekly", "שבועי"),
            monthly: t("Monthly", "חודשי"),
          }}
        />
        <Button onClick={() => show(!preview)}>
          {preview ? t("Edit", "עריכה") : t("Preview", "תצוגה מקדימה")}
        </Button>
        <Prose
          body={
            preview
              ? templatePageDraft({ name, body }, { title: name, isoDate: day, lang }).body
              : body
          }
          change={preview ? undefined : set}
        />
      </Form>
      {template && (
        <Button
          className="remove"
          onClick={() => run(() => remove("templates", template._id), done)}
        >
          {t("Remove", "הסרה")}
        </Button>
      )}
    </>
  );
}
