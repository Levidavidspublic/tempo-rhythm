import { projectPageText } from "@tempo/utils";
import { ArrowUpRight, CheckSquare, FileText } from "lucide-react";
import { useState } from "react";
import { week } from "@/lib/insforge/flow/dates";
import { Prose } from "./Pages";
import { isAuth, routes, type Screen, screens } from "./routes";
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

export function Explore() {
  const { screen, t, lang, id, rows, account } = useFlow();
  const [query, set] = useState("");
  const [period, choose] = useState("week");
  if (screen === "study") return <Study />;
  if (screen === "modules" || screen === "preview") return <Modules />;
  if (screen === "empty")
    return (
      <>
        <section>
          <p>
            {t(
              "No tasks yet? Capture one line and choose what to keep.",
              "אין משימות? אפשר לכתוב שורה ולבחור מה לשמור."
            )}
          </p>
          <To className="primary" screen="dump" />
        </section>
        <section>
          <p>{t("Start a blank page or use a template.", "אפשר לפתוח דף ריק או לבחור תבנית.")}</p>
          <To screen="newPage" />
        </section>
        <section>
          <p>{t("Add a habit to check off today.", "אפשר להוסיף הרגל ולסמן אותו היום.")}</p>
          <To screen="habits" />
        </section>
      </>
    );
  if (screen === "insights" || screen === "activity")
    return <Stats period={period} choose={choose} />;
  const match = (s: string) => s.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  const search = (
    <Field
      label={t("Search", "חיפוש")}
      type="search"
      value={query}
      onChange={(e) => set(e.target.value)}
    />
  );
  if (screen === "command") {
    const list = screens.filter(
      (s) =>
        !isAuth(s) &&
        s !== "onboarding" &&
        s !== "command" &&
        !routes[s].path.includes(":") &&
        (s !== "approvals" || account.access?.isAdmin) &&
        match(routes[s][lang])
    );
    return (
      <>
        {search}
        <div className="tiles palette-list">
          {list.map((s) => (
            <To key={s} screen={s}>
              {routes[s][lang]}
              <ArrowUpRight size={16} aria-hidden="true" />
            </To>
          ))}
        </div>
        {!list.length && <Empty />}
      </>
    );
  }
  if (screen === "search") {
    const results = [
      ...rows.tasks.map((task) => ({
        screen: "tasks" as const,
        id: task._id,
        title: task.title,
        text: task.description ?? "",
      })),
      ...rows.notes.map((n) => ({
        screen: "page" as const,
        id: n._id,
        title: n.title,
        text: projectPageText(n.body).searchText,
      })),
    ].filter((r) => match(r.title) || match(r.text));
    return (
      <>
        {search}
        {results.length ? (
          results.map((r) => (
            <To className="result" key={r.id} screen={r.screen} id={r.id}>
              {r.screen === "tasks" ? (
                <CheckSquare size={19} aria-hidden="true" />
              ) : (
                <FileText size={19} aria-hidden="true" />
              )}
              <span>
                <bdi>{r.title}</bdi>
                <small dir="auto">{r.text.slice(0, 100)}</small>
              </span>
            </To>
          ))
        ) : (
          <Empty />
        )}
      </>
    );
  }
  const catalog = [
    {
      slug: "reading-list",
      title: t("Reading list", "רשימת קריאה"),
      description: t("Group your reading notes.", "קיבוץ דפי קריאה."),
      permissions: t("Read notes", "קריאת דפים"),
    },
    {
      slug: "week-view",
      title: t("Week at a glance", "מבט שבועי"),
      description: t("Show the week’s events together.", "הצגת אירועי השבוע יחד."),
      permissions: t("Read calendar", "קריאת לוח השנה"),
    },
    {
      slug: "quiet-clock",
      title: t("Quiet clock", "שעון שקט"),
      description: t("A simple clock for breaks.", "שעון פשוט להפסקות."),
      permissions: t("None", "ללא"),
    },
  ];
  if (screen === "plugin") {
    const entry = catalog.find((r) => r.slug === id);
    return entry ? (
      <section>
        <h2>{entry.title}</h2>
        <p>{entry.description}</p>
        <h3>{t("Requested permissions", "הרשאות מבוקשות")}</h3>
        <p>{entry.permissions}</p>
        <p>{t("Example only. Installation is unavailable.", "דוגמה בלבד. אין אפשרות התקנה.")}</p>
        <To screen="marketplace" />
      </section>
    ) : (
      <Missing back="marketplace" />
    );
  }
  const shown = catalog.filter((c) => match(`${c.title} ${c.description}`));
  return (
    <>
      {search}
      {shown.map((c) => (
        <To className="result" key={c.slug} screen="plugin" id={c.slug}>
          <span>
            {c.title}
            <small>{c.description}</small>
          </span>
        </To>
      ))}
      {!shown.length && <Empty />}
    </>
  );
}
function Modules() {
  const { rows, id, device, toggle, create, update, remove, run, go, t } = useFlow();
  const item = rows.flow_items.find((r) => r._id === id);
  const [body, set] = useState(item?.body ?? "");
  if (id && !item) return <Missing back="modules" />;
  return (
    <>
      <label>
        <input type="checkbox" checked={device.plainMode} onChange={() => toggle("plainMode")} />
        {t("Plain mode", "מצב פשוט")}
      </label>
      <Form
        className="paper"
        label={item ? t("Approve outline", "אישור המתווה") : t("Preview draft", "תצוגה מקדימה")}
        submit={async (d) => {
          const title = value(d, "title");
          if (item) {
            await update("flow_items", id, { body, title, enabled: true });
            go("modules");
          } else
            go(
              "preview",
              await create("flow_items", { title, body, enabled: false, kind: "module" })
            );
        }}
      >
        <Field
          required
          name="title"
          label={t("Name", "שם")}
          defaultValue={item?.title}
          maxLength={200}
        />
        <Area
          label={t("Markdown outline", "מתווה Markdown")}
          required
          value={body}
          onChange={(e) => set(e.target.value)}
          maxLength={20000}
        />
        {item && <Prose body={body} />}
      </Form>
      {item ? (
        <Button
          onClick={() =>
            run(
              () => remove("flow_items", id),
              () => go("modules")
            )
          }
        >
          {t("Discard", "ויתור")}
        </Button>
      ) : (
        <>
          {!rows.flow_items.length && <Empty />}
          {rows.flow_items.map((m) => (
            <div key={m._id} className="row">
              <To className="text grow" screen="preview" id={m._id}>
                <bdi>{m.title}</bdi>
              </To>
              {m.enabled ? (
                <Button onClick={() => run(() => update("flow_items", m._id, { enabled: false }))}>
                  {t("Turn off", "כיבוי")}
                </Button>
              ) : (
                <small>{t("Off", "כבוי")}</small>
              )}
            </div>
          ))}
          <Links to={["templates", "marketplace"]} />
        </>
      )}
    </>
  );
}
function Study() {
  const { rows, create, update, remove, t } = useFlow();
  const [reveal, set] = useState("");
  const [edit, select] = useState("");
  const [scores, score] = useState<Record<string, boolean>>({});
  const current = rows.flow_items.find((c) => c._id === edit);
  function rate(id: string, success: boolean) {
    score({ ...scores, [id]: success });
    set("");
  }
  return (
    <>
      <Form
        key={edit}
        clear
        after={() => {
          select("");
          set("");
        }}
        label={current ? t("Save", "שמירה") : t("Add card", "הוספת כרטיס")}
        submit={(d) => {
          const fields = { title: value(d, "title"), body: value(d, "body") };
          return current
            ? update("flow_items", edit, fields)
            : create("flow_items", { ...fields, kind: "card", enabled: true });
        }}
      >
        <Field
          label={t("Question", "שאלה")}
          name="title"
          maxLength={200}
          required
          defaultValue={current?.title}
        />
        <Area
          label={t("Answer", "תשובה")}
          name="body"
          required
          maxLength={20000}
          defaultValue={current?.body}
        />
      </Form>
      {!rows.flow_items.length && <Empty />}
      {rows.flow_items.map((c) => (
        <section className="study-card" key={c._id}>
          <h2 dir="auto">{c.title}</h2>
          {c._id in scores && (
            <small>
              {scores[c._id] ? t("Remembered", "זכרתי") : t("Practice again", "לתרגל שוב")}
            </small>
          )}
          {reveal === c._id ? (
            <>
              <p dir="auto">{c.body}</p>
              <div className="line">
                <Button onClick={() => rate(c._id, true)}>{t("I knew it", "ידעתי")}</Button>
                <Button onClick={() => rate(c._id, false)}>{t("Again", "שוב")}</Button>
              </div>
            </>
          ) : (
            <Button onClick={() => set(c._id)}>{t("Reveal", "הצגת תשובה")}</Button>
          )}
          <div className="line">
            <Button onClick={() => select(c._id)}>{t("Edit", "עריכה")}</Button>
            <Remove onClick={() => remove("flow_items", c._id)} />
          </div>
        </section>
      ))}
    </>
  );
}
function Stats({ period, choose }: { period: string; choose: (s: string) => void }) {
  const { screen, rows, day, cal, t, prefs } = useFlow();
  const start =
    period === "week"
      ? week(day, prefs.weekStartsOn)
      : period === "day"
        ? day
        : `${day.slice(0, 7)}-01`;
  const during = (ms: number) => cal.date(ms) >= start && cal.date(ms) <= day;
  const activity: { screen: Screen; id: string; title: string; updatedAt: number }[] = [];
  function add(
    row: { _id: string; updatedAt: number },
    title: string,
    screen: Screen,
    id = row._id
  ) {
    activity.push({ screen, title, id, updatedAt: row.updatedAt });
  }
  for (const r of rows.tasks) add(r, r.title, "tasks");
  for (const r of rows.notes) add(r, r.title, "page");
  for (const r of rows.habits) add(r, r.name, "habit");
  for (const r of rows.habit_check_ins)
    add(
      r,
      rows.habits.find((h) => h._id === r.habitId)?.name ?? t("Check-in", "סימון"),
      "habit",
      r.habitId
    );
  for (const r of rows.goals) add(r, r.title, "goal");
  for (const r of rows.focus_blocks) add(r, r.label ?? t("Focus", "מיקוד"), "tracking");
  if (screen === "activity")
    return activity.length ? (
      activity
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map((r, i) => (
          <To className="result" key={i} screen={r.screen} id={r.id}>
            <bdi>{r.title}</bdi>
            <small dir="ltr">
              {cal.date(r.updatedAt)} · {cal.time(r.updatedAt)}
            </small>
          </To>
        ))
    ) : (
      <Empty />
    );
  const goals = rows.goals.filter((g) => during(g.updatedAt));
  const stats = [
    [
      t("Tasks done", "משימות שהושלמו"),
      rows.tasks.filter((r) => r.completedAt != null && during(r.completedAt)).length,
    ],
    [
      t("Habit check-ins", "סימוני הרגלים"),
      rows.habit_check_ins.filter((r) => r.localDate >= start && r.localDate <= day).length,
    ],
    [t("Pages edited", "דפים שנערכו"), rows.notes.filter((r) => during(r.updatedAt)).length],
    [
      t("Focus minutes", "דקות מיקוד"),
      Math.round(
        rows.focus_blocks
          .filter((r) => during(r.startedAtMs))
          .reduce((a, r) => a + r.durationMs, 0) / 60000
      ),
    ],
    [
      t("Average goal progress", "התקדמות ממוצעת במטרות"),
      Math.round(goals.reduce((a, g) => a + (g.progressPercent ?? 0), 0) / (goals.length || 1)) +
        "%",
    ],
  ];
  return (
    <>
      <Select
        label={t("Period", "תקופה")}
        value={period}
        onChange={(e) => choose(e.target.value)}
        items={{
          day: t("Today", "היום"),
          week: t("This week", "השבוע"),
          month: t("This month", "החודש"),
        }}
      />
      {!activity.some((r) => during(r.updatedAt)) ? (
        <Empty />
      ) : (
        <div className="tiles stats">
          {stats.map(([label, n]) => (
            <section key={label}>
              <strong className="feature">{n}</strong>
              {label}
            </section>
          ))}
        </div>
      )}
      <Links to={["activity", "progress"]} />
    </>
  );
}
