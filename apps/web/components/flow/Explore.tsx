import { useRemovalRows } from "./Removal";
import { dashboardStyle, styles } from "../../lib/dashboards/styles";
import { Dashboards } from "./Dashboards";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { searchItems } from "./shell/search";
import { ArrowUpRight, CheckSquare, FileText } from "lucide-react";
import { Activity, lazy, Suspense, useContext, useEffect, useMemo, useRef, useState } from "react";
import { week } from "@/lib/insforge/flow/dates";
import { StartHere } from "@/components/help/StartHere";
import { Help, useHelpGate } from "@/components/coach-crisis/Help";
import { Drafts, Prose } from "./Pages";
import { isAuth, routes, type Screen, screens } from "./routes";
import {
  Area,
  Button,
  Empty,
  Field,
  Form,
  Links,
  Missing,
  Select,
  To,
  useFlow,
  value,
} from "./ui";

const gamesOn = process.env.NEXT_PUBLIC_TEMPO_PART_GAMES === "1";
const Games = gamesOn ? lazy(() => import("../parts/games/StudyGames")) : null;
const Lecture = process.env.NEXT_PUBLIC_TEMPO_PART_LECTURE === "1"
  ? lazy(() => import("../parts/lecture/Lecture"))
  : null;
function DashboardGallery({ children }: { children: React.ReactNode }) {
  const [style, choose] = useState("indigo");
  const paint = dashboardStyle({ style });
  return (
    <div className="dash-gallery">
      <label className="flex flex-wrap items-center gap-3 mb-4">
        Dashboard style
        <select value={style} onChange={(event) => choose(event.target.value)}>
          {Object.entries(styles).map(([key, item]) => (
            <option key={key} value={key}>{item.name}</option>
          ))}
        </select>
      </label>
      <style>{`
        .tf .dash-gallery { min-width: 0; }
        .tf .dash-gallery > label, .tf .dash-gallery > label select {
          font-size: max(18px, 1rem); max-width: 100%; min-height: 44px;
        }
        .tf .dash-gallery :focus-visible { outline: 3px solid var(--tp-accent); outline-offset: 3px; }
        .tf .dash-gallery .dash-board {
          --wash: ${paint.wash}; --paper: ${paint.paper}; --accent: ${paint.accent};
          --tp-ink: ${paint.ink}; --tp-ink-muted: var(--tp-ink);
          --tp-paper: var(--paper); --tp-sunken: var(--wash);
          --tp-accent: var(--accent); --tp-hover: var(--wash); --tp-accent-wash: var(--wash);
          color: var(--tp-ink); background: ${paint.texture}; background-color: var(--paper);
          padding: clamp(14px, 2cqw, 28px); border-radius: ${paint.radius};
          overflow-wrap: anywhere;
        }
        .tf .dash-gallery .dash-block:first-child {
          background: var(--wash); box-shadow: ${paint.light}; border-radius: ${paint.radius};
          padding: clamp(14px, 2.3cqw, 32px);
        }
        .tf .dash-gallery .dash-block h3 {
          font-family: ${paint.letters}; color: var(--tp-accent);
          border-bottom: ${paint.line} currentColor; padding-bottom: .35em;
          font-size: max(18px, 1.15rem);
        }
        .tf .dash-gallery .dash-block:first-child h3 { font-size: max(22px, 1.5rem); }
        .tf .dash-gallery .dash-block :is(label, p, li, small, summary, article) {
          color: var(--tp-ink); font-size: max(18px, 1rem);
        }
        .tf .dash-gallery .dash-board [role="checkbox"] {
          border: 2px solid var(--accent); background: var(--paper);
        }
        .tf .dash-gallery .dash-board [role="checkbox"][aria-checked="true"] {
          color: var(--paper); background: var(--accent);
        }
        .tf .dash-gallery .dash-meter { background: var(--wash); outline: 1px solid var(--accent); }
        @media (prefers-reduced-motion: no-preference) {
          .tf .dash-gallery .dash-meter > div { transition: width ${paint.motion}; }
        }
        @media (prefers-reduced-motion: reduce) {
          .tf .dash-gallery *, .tf .dash-gallery *::before, .tf .dash-gallery *::after {
            animation: none !important; transition: none !important;
          }
        }
      `}</style>
      <Dashboards>{children}</Dashboards>
    </div>
  );
}

export function Explore() {
  const { screen, id, account } = useFlow();
  const input = useRef<HTMLInputElement>(null);
  const drafts = useContext(Drafts);
  const scope = "form:search:" + screen;
  const [query, setQuery] = useState(() => drafts?.searches?.get(scope) ?? "");
  function changeSearch(value: string) {
    setQuery(value);
    if (value) drafts?.searches?.set(scope, value);
    else drafts?.searches?.delete(scope);
    drafts?.flush();
  }
  const gate = useHelpGate();
  const [closed, dismiss] = useState(false);
  const [period, choose] = useState("week");
  if (screen === "study" && id === "lecture" && Lecture)
    return <Suspense fallback={<p>Opening lesson…</p>}><Lecture key={account.user.id} owner={account.user.id} /></Suspense>;
  if (screen === "study")
    return process.env.NEXT_PUBLIC_TEMPO_PART_BOARD === "1" ? <StudyWithBoard /> : <Study />;
  if (screen === "modules" || screen === "preview") return <Modules />;
  if (screen === "empty")
    return (
      <>
        <StartHere />
        <h2>Try one thing</h2>
        <div className="tiles">
          <div className="stack">
            <p>Capture a thought and choose what to keep.</p>
            <To className="primary" screen="dump" />
          </div>
          <div className="stack">
            <p>Start a blank page or use a template.</p>
            <To screen="newPage" />
          </div>
          <div className="stack">
            <p>Add a habit to check off today.</p>
            <To screen="habits" />
          </div>
        </div>
      </>
    );
  if (screen === "insights") return <DashboardGallery><Stats period={period} choose={choose} /></DashboardGallery>;
  if (screen === "activity")
    return <Stats period={period} choose={choose} />;
  const match = (s: string) => s.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  const warning = query ? gate.read(query) : null;
  const search = (
    <>
    <Field
      ref={input}
      label="Search"
      type="search"
      placeholder={screen === "search" ? "Find a task or page" : undefined}
      value={query}
      onChange={(e) => {
        gate.reset();
        dismiss(false);
        changeSearch(e.target.value);
      }}
    />
    {warning && closed && <Help folded line={warning.line} />}
    </>
  );
  if (warning && !closed) return (
    <>
      {search}
      <Help typing line={warning.line} hint={warning.hint} close={() => {
        gate.close(warning);
        dismiss(true);
        input.current?.focus();
      }} />
    </>
  );
  function clearSearch() {
    changeSearch("");
    input.current?.focus();
  }
  if (screen === "search") return <>{search}<SearchResults query={query} clear={clearSearch} /></>;
  if (screen === "command") {
    const list = screens.filter(
      (s) =>
        !isAuth(s) &&
        s !== "onboarding" &&
        s !== "command" &&
        !routes[s].path.includes(":") &&
        (s !== "approvals" || account.access?.isAdmin) &&
        match(routes[s].en)
    );
    return (
      <>
        {search}
        <div className="tiles palette-list">
          {list.map((s) => (
            <To key={s} screen={s}>
              {routes[s].en}
              <ArrowUpRight size={16} aria-hidden="true" />
            </To>
          ))}
        </div>
        {!list.length && <Empty action={{ label: "Clear search", onClick: clearSearch }}>Try another screen name.</Empty>}
      </>
    );
  }
  const catalog = [
    {
      slug: "reading-list",
      title: "Reading list",
      description: "Group your reading notes.",
      permissions: "Read notes",
    },
    {
      slug: "week-view",
      title: "Week at a glance",
      description: "Show the week’s events together.",
      permissions: "Read calendar",
    },
    {
      slug: "quiet-clock",
      title: "Quiet clock",
      description: "A simple clock for breaks.",
      permissions: "None",
    },
  ];
  if (screen === "plugin") {
    const entry = catalog.find((r) => r.slug === id);
    return entry ? (
      <section>
        <h2>{entry.title}</h2>
        <p>{entry.description}</p>
        <h3>Requested permissions</h3>
        <p>{entry.permissions}</p>
        <p>Example only. Installation is unavailable.</p>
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
function SearchResults({ query, clear }: { query: string; clear: () => void }) {
  const { rows, go } = useFlow();
  const items = useMemo(() => searchItems(rows), [rows]);
  const results = items.filter((item) => item.matches(query));
  return (
    <>
      {!items.length ? (
        <Empty action={{ label: "New page", onClick: () => go("newPage") }}>
          Write a page to find it here later.
        </Empty>
      ) : !results.length ? (
        <Empty action={{ label: "Clear search", onClick: clear }}>Try a different word from a task or page.</Empty>
      ) : (
        <>
          <h2>{query.trim() ? "Matches" : "Recent"}</h2>
          {results.map((r) => (
            <To className="result" key={r.screen + r.id} screen={r.screen} id={r.id}>
              {r.screen === "tasks" ? (
                <CheckSquare size={19} aria-hidden="true" />
              ) : (
                <FileText size={19} aria-hidden="true" />
              )}
              <span>
                <bdi>{r.title}</bdi>
                {r.text && <small dir="auto">{r.text.slice(0, 100)}</small>}
              </span>
              <small className="ms-auto">{r.screen === "tasks" ? "Task" : "Page"}</small>
            </To>
          ))}
        </>
      )}
    </>
  );
}

function Modules() {
  const { rows, id, device, toggle, create, update, remove, run, go } = useFlow();
  const item = rows.flow_items.find((r) => r._id === id);
  const [body, set] = useState(item?.body ?? "");
  if (id && !item) return <Missing back="modules" />;
  return (
    <>
      <Label>
        <Checkbox checked={device.plainMode} onCheckedChange={() => toggle("plainMode")} />
        Plain mode
      </Label>
      {!item && !rows.flow_items.length && (
        <p>Give your outline a name and preview it before turning it on.</p>
      )}
      <Form
        label={item ? "Approve outline" : "Preview draft"}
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
          label="Name"
          defaultValue={item?.title}
          maxLength={200}
        />
        <div className={item ? "grid gap-6 lg:grid-cols-2" : "stack"}>
          <Area
            label="Markdown outline"
            required
            value={body}
            onChange={(e) => set(e.target.value)}
            maxLength={20000}
          />
          {item && (
            <Card>
              <CardContent className="stack">
                <h2>Preview</h2>
                <Prose body={body} />
              </CardContent>
            </Card>
          )}
        </div>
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
          Discard
        </Button>
      ) : (
        <>
          {!!rows.flow_items.length && <h2>Your outlines</h2>}
          {rows.flow_items.map((m) => (
            <div key={m._id} className="row">
              <To className="text grow" screen="preview" id={m._id}>
                <bdi>{m.title}</bdi>
              </To>
              {m.enabled ? (
                <Button onClick={() => run(() => update("flow_items", m._id, { enabled: false }))}>
                  Turn off
                </Button>
              ) : (
                <small>Off</small>
              )}
            </div>
          ))}
          <Links to={["templates", "marketplace"]} />
        </>
      )}
    </>
  );
}
function StudyWithBoard() {
  const { account, mock } = useFlow();
  const [drawing, showDrawing] = useState(false);
  const [Board] = useState(() =>
    process.env.NEXT_PUBLIC_TEMPO_PART_BOARD === "1" ? lazy(() => import("@/components/parts/board/Board").then(({ Board }) => ({ default: Board }))) : null
  );
  return <>
    <Button onClick={() => showDrawing(!drawing)}>{drawing ? "Back to cards" : "Open board"}</Button>
    {drawing && Board && <Suspense fallback={<p>Opening the board…</p>}>
      <Board owner={account.user.id} practice={mock} />
    </Suspense>}
    <div hidden={drawing}><Study /></div>
  </>;
}

function Study() {
  const { id, go, reload, rows, create, update, run } = useFlow();
  const draw = useRemovalRows("flow_items");
  const [reveal, set] = useState("");
  const [edit, select] = useState("");
  const [scores, score] = useState<Record<string, boolean>>({});
  const playing = id === "games" && !!Games;
  const wasPlaying = useRef(playing);
  useEffect(() => {
    if (wasPlaying.current && !playing) reload?.();
    wasPlaying.current = playing;
  }, [playing, reload]);
  const current = rows.flow_items.find((c) => c._id === edit);
  function rate(id: string, success: boolean) {
    const saved = () => {
      score(previous => ({ ...previous, [id]: success }));
      set(current => current === id ? "" : current);
    };
    if (gamesOn) run(() => update("flow_items", id, { enabled: success }), saved);
    else saved();
  }
  const cards = draw(rows.flow_items, (c, remove) => (
    <Card key={c._id}>
      <CardContent className="stack">
        <h2 dir="auto">{c.title}</h2>
        {gamesOn && !c.enabled && <p>Practice again</p>}
        {(!gamesOn || c.enabled) && c._id in scores && (
          <small>
            {scores[c._id] ? "Remembered" : "Practice again"}
          </small>
        )}
        {reveal === c._id ? (
          <>
            <p className="whitespace-pre-wrap" dir="auto">{c.body}</p>
            <div className="line">
              <Button onClick={() => rate(c._id, true)}>I knew it</Button>
              <Button onClick={() => rate(c._id, false)}>Again</Button>
            </div>
          </>
        ) : (
          <Button onClick={() => set(c._id)}>Reveal</Button>
        )}
        <div className="line">
          <Button onClick={() => select(c._id)}>Edit</Button>
          {remove}
        </div>
      </CardContent>
    </Card>
  ));
  return (
    <>
      {playing && Games && <Suspense fallback={<output>Opening games…</output>}><Games /></Suspense>}
      <Activity mode={playing ? "hidden" : "visible"}>
      {gamesOn && <a className="tp-btn" href="/study/games" onClick={event => {
        if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        event.preventDefault();
        go("study", "games");
      }}>Small games</a>}
      {Lecture && <a href="/study/lecture">Listen to a lesson</a>}
      {!rows.flow_items.length && <p>Write a question and answer for your first card.</p>}
      <div className={rows.flow_items.length ? "grid items-start gap-6 lg:grid-cols-2" : "stack"}>
        <Form
          key={edit}
          clear
          after={() => {
            select("");
            set("");
          }}
          label={current ? "Save" : "Add card"}
          submit={(d) => {
            const fields = { title: value(d, "title"), body: value(d, "body") };
            return current
              ? update("flow_items", edit, fields)
              : create("flow_items", { ...fields, kind: "card", enabled: true });
          }}
        >
          <Field
            label="Question"
            name="title"
            maxLength={200}
            required
            defaultValue={current?.title}
          />
          <Area
            label="Answer"
            name="body"
            required
            maxLength={20000}
            defaultValue={current?.body}
          />
        </Form>
        {!!cards.length && (
          <div className="stack">
            <h2>Practice</h2>
            {cards}
          </div>
        )}
      </div>
      </Activity>
    </>
  );
}
function Stats({ period, choose }: { period: string; choose: (s: string) => void }) {
  const { screen, rows, day, cal, prefs, go } = useFlow();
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
      rows.habits.find((h) => h._id === r.habitId)?.name ?? "Check-in",
      "habit",
      r.habitId
    );
  for (const r of rows.goals) add(r, r.title, "goal");
  for (const r of rows.focus_blocks) add(r, r.label ?? "Focus", "tracking");
  if (screen === "activity") {
    if (!activity.length) return <Empty>Add a task in Tasks to see your latest changes here.</Empty>;
    const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });
    const days = new Map<string, typeof activity>();
    for (const item of activity.sort((a, b) => b.updatedAt - a.updatedAt)) {
      const key = cal.date(item.updatedAt);
      const group = days.get(key) ?? [];
      group.push(item);
      days.set(key, group);
    }
    return Array.from(days, ([key, items]) => (
      <div key={key} className="grid">
        <h2>
          <time dateTime={key}>{key === day ? "Today" : date.format(new Date(key))}</time>
        </h2>
        {items.map((r, i) => (
          <To className="result" key={i} screen={r.screen} id={r.id}>
            <bdi>{r.title || routes[r.screen].en}</bdi>
            <small dir="ltr">
              <time dateTime={new Date(r.updatedAt).toISOString()}>{cal.time(r.updatedAt)}</time>
            </small>
          </To>
        ))}
      </div>
    ));
  }
  const goals = rows.goals.filter((g) => during(g.updatedAt));
  const stats = [
    [
      "Tasks done",
      rows.tasks.filter((r) => r.completedAt != null && during(r.completedAt)).length,
    ],
    [
      "Habit check-ins",
      rows.habit_check_ins.filter((r) => r.localDate >= start && r.localDate <= day).length,
    ],
    ["Pages edited", rows.notes.filter((r) => during(r.updatedAt)).length],
    [
      "Focus minutes",
      Math.round(
        rows.focus_blocks
          .filter((r) => during(r.startedAtMs))
          .reduce((a, r) => a + r.durationMs, 0) / 60000
      ),
    ],
    [
      "Average goal progress",
      Math.round(goals.reduce((a, g) => a + (g.progressPercent ?? 0), 0) / (goals.length || 1)) +
        "%",
    ],
  ];
  return (
    <>
      <Select
        label="Period"
        value={period}
        onChange={(e) => choose(e.target.value)}
        items={{
          day: "Today",
          week: "This week",
          month: "This month",
        }}
      />
      {!activity.some((r) => during(r.updatedAt)) ? (
        <Empty action={{ label: "Open tasks", onClick: () => go("tasks") }}>
          Finish a task to see it counted here.
        </Empty>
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
