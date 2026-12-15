/**
 * Phone command palette and supporting views. See docs/design/zen/pack/screens.
 * Resolve selection ids against the signed-in account before reading a detail.
 */
import type { FunctionReturnType } from "convex/server";
import { useMutation, useQueries, useQuery } from "convex/react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Search as SearchIcon } from "lucide-react-native";
import { useSyncExternalStore, useRef, useState } from "react";
import { Linking, Platform, View } from "react-native";
import { AskFounder, Modules, Marketplace } from "@/components/v3/MoreScreens";
import { usePrefs } from "@/components/v3/prefs";
import {
  Button,
  Card,
  PageHeader,
  Row,
  SectionHead,
  T,
  TextField,
  TouchRow,
} from "@/components/v3/primitives";
import { MobileTopBar, Screen } from "@/components/v3/Shell";
import { useNow, useOffline, useTempoSession, useToday } from "@/components/v3/session";
import { QueryBoundary, StateLoading } from "@/components/v3/states";
import { api } from "@/convex/_generated/api";
import { dailyPageMeta } from "@/lib/v3/daily-page";
import { addDays, localIsoDate, longDay, weekdayOf } from "@/lib/v3/dates";
import { splitTempoFences } from "@/lib/v3/markdown";
import { UNDO_MS, undoCountdown } from "@/lib/v3/undo";
import {
  activityText,
  focusWindow,
  focusTitle,
  matchesBody,
  projectSelection,
  titles,
} from "@/lib/v3/explore";
import { isOpen } from "@/lib/v3/tasks";

type Panel = keyof typeof titles;
type Translate = (en: string, he: string) => string;
function useWords(): Translate {
  const { lang } = usePrefs();
  return (en, he) => (lang === "he" ? he : en);
}

function useGo() {
  const router = useRouter();
  return (view: Panel, id?: string) =>
    router.push({ pathname: "/explore", params: id ? { view, id } : { view } });
}

function Jump({ to, id, label }: { to: Panel; id?: string; label?: string }) {
  const go = useGo();
  const t = useWords();
  return (
    <TouchRow
      role="link"
      label={label ?? t(titles[to][0], titles[to][1])}
      onPress={() => go(to, id)}
    />
  );
}

function Empty() {
  const t = useWords();
  return (
    <T tone="muted" accessibilityLiveRegion="polite">
      {t("Nothing here yet.", "עדיין אין כאן פריטים.")}
    </T>
  );
}

function Loading() {
  const t = useWords();
  return <StateLoading label={t("Loading", "בטעינה")} />;
}

function useSave() {
  const t = useWords();
  const offline = useOffline();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function save(action: () => Promise<unknown>) {
    if (lock.current || offline) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      await action();
      setMessage(t("Saved", "נשמר"));
    } catch {
      setMessage(t("Couldn’t save. Try again.", "השמירה נכשלה. אפשר לנסות שוב."));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return {
    save,
    busy,
    disabled: busy || offline,
    status: message ? <T accessibilityLiveRegion="polite">{message}</T> : null,
  };
}

export default function ExploreScreen() {
  const t = useWords();
  const session = useTempoSession();
  const offline = useOffline();
  const params = useLocalSearchParams<{ view?: string; id?: string }>();
  const view = titlesKey(params.view);
  const id = typeof params.id === "string" ? params.id : undefined;
  return (
    <Screen keyboard contentStyle={{ width: "100%", maxWidth: 640, alignSelf: "center" }}>
      <MobileTopBar title="Tempo" start={{ kind: "back" }} />
      <PageHeader title={t(titles[view][0], titles[view][1])} />
      {offline && (
        <T accessibilityLiveRegion="polite">
          {t("Offline. Connect to save changes.", "אין חיבור. יש להתחבר כדי לשמור שינויים.")}
        </T>
      )}
      <QueryBoundary
        key={JSON.stringify([view, id, session.profile?._id])}
        fallback={(retry) => (
          <Button label={t("Couldn’t load. Retry", "הטעינה נכשלה. ניסיון נוסף")} onPress={retry} />
        )}
      >
        {session.ready ? (
          <PanelBody view={view} id={id} />
        ) : session.isLoading ? (
          <Loading />
        ) : (
          <Empty />
        )}
      </QueryBoundary>
    </Screen>
  );
}

function titlesKey(value?: string): Panel {
  return typeof value === "string" && Object.hasOwn(titles, value) ? (value as Panel) : "search";
}

type Selection = { view: Panel; id?: string };
function PanelBody({ view, id }: Selection) {
  const go = useGo();
  switch (view) {
    case "search":
      return <Search />;
    case "goals":
    case "progress":
      return <Goals view={view} id={id} />;
    case "projects":
    case "board":
    case "task":
    case "plan":
    case "insights":
      return <Tasks view={view} id={id} />;
    case "daily":
    case "weekly":
      return <Period weekly={view === "weekly"} />;
    case "dump":
      return <BrainDump />;
    case "memory":
      return <Memory />;
    case "importMemory":
      return <ImportMemory />;
    case "founder":
      return <AskFounder />;
    case "marketplace":
    case "plugin":
      return <Marketplace detail={view === "plugin"} id={id} go={go} />;
    case "modules":
    case "preview":
      return <Modules preview={view === "preview"} id={id} go={go} />;
    case "trial":
    case "family":
    case "billing":
      return <Billing view={view} />;
    case "page":
    case "sketch":
    case "builder":
    case "editor":
      return <Composer view={view} id={id} />;
    case "run":
      return <Templates />;
    case "activity":
      return <Activity />;
    case "notifications":
      return <Notifications />;
    case "profile":
      return <Profile />;
    case "preferences":
    case "privacy":
    case "alerts":
    case "push":
      return <Preferences view={view} />;
    case "reminders":
      return <Reminders />;
    case "history":
      return <History id={id} />;
    case "habits":
      return <Habits id={id} />;
    case "study":
      return <Study />;
  }
}

const destinations = [
  ["/today", "Today", "היום"],
  ["/tasks", "Tasks", "משימות"],
  ["/notes", "Notes", "דפים"],
  ["/coach", "Coach", "מאמן"],
  ["/capture", "Quick capture", "הוספה מהירה"],
  ["/calendar", "Calendar", "לוח שנה"],
  ["/journal", "Journal", "יומן"],
  ["/habits", "Habits", "הרגלים"],
  ["/routines", "Routines", "שגרות"],
  ["/templates", "Templates", "תבניות"],
  ["/tracking", "Tracking", "מעקב"],
  ["/settings", "Settings", "הגדרות"],
  ["/accessibility", "Accessibility", "נגישות"],
] as const;

// The shared row and input both follow the normalized native direction.
// Keeping the icon in flow avoids absolute start/end padding on web.
function SearchField(props: {
  label: string;
  placeholder: string;
  value: string;
  onChangeText: (text: string) => void;
}) {
  const { colors } = usePrefs();
  return (
    <Row style={{ alignItems: "center", gap: 8 }}>
      <SearchIcon size={18} color={colors.inkMuted} accessible={false} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <TextField {...props} user hideLabel autoCorrect={false} returnKeyType="search" />
      </View>
    </Row>
  );
}

function Search() {
  const router = useRouter();
  const t = useWords();
  const [input, setInput] = useState("");
  const query = input.trim().toLocaleLowerCase();
  const matches = (text: string) => text.toLocaleLowerCase().includes(query);
  const paths = destinations.filter(([, en, he]) => matches(en) || matches(he));
  const panels = (Object.keys(titles) as Panel[]).filter(
    (key) => !["search", "board", "preview", "plugin"].includes(key) && titles[key].some(matches)
  );
  return (
    <>
      <SearchField
        label={t(...titles.search)}
        placeholder={t("Tasks, pages or commands", "משימות, דפים או פעולות")}
        value={input}
        onChangeText={setInput}
      />
      {!!query && (
        <>
          <QueryBoundary
            key={"tasks-" + query}
            fallback={(retry) => (
              <Button label={t("Retry task search", "חיפוש משימות מחדש")} onPress={retry} />
            )}
          >
            <TaskMatches query={query} />
          </QueryBoundary>
          <QueryBoundary
            key={"pages-" + query}
            fallback={(retry) => (
              <Button label={t("Retry page search", "חיפוש דפים מחדש")} onPress={retry} />
            )}
          >
            <PageMatches query={query} />
          </QueryBoundary>
        </>
      )}
      {!!panels.length && (
        <Card>
          <SectionHead title={t("Commands", "פעולות")} />
          {panels.map((key) => (
            <Jump key={key} to={key} />
          ))}
        </Card>
      )}
      {!!paths.length && (
        <Card>
          {paths.map(([path, en, he]) => (
            <TouchRow key={path} label={t(en, he)} role="link" onPress={() => router.push(path)} />
          ))}
        </Card>
      )}
    </>
  );
}

function TaskMatches({ query }: { query: string }) {
  const t = useWords();
  const tasks = useQuery(api.tasks.list, {});
  if (!tasks) return <Loading />;
  const rows = tasks.filter((item) =>
    [item.title, item.description].some((text) => text?.toLocaleLowerCase().includes(query))
  );
  return (
    <Card>
      <SectionHead title={t("Tasks", "משימות")} count={String(rows.length)} />
      {!rows.length && <Empty />}
      {rows.map((item) => (
        <Jump key={item._id} to="task" id={item._id} label={item.title} />
      ))}
    </Card>
  );
}

// searchTitles has a server-side byte budget. Body matches are limited to
// the seven rail documents, each fetched by its own owner-checked query.
function PageMatches({ query }: { query: string }) {
  const t = useWords();
  const router = useRouter();
  const hits = useQuery(api.notes.searchTitles, { query, limit: 20 });
  const recent = useQuery(api.notes.listForRail, { limit: 7 });
  const requests = Object.fromEntries(
    (recent ?? []).map((note) => [
      note._id,
      { query: api.notes.getSafe, args: { noteId: note._id } },
    ])
  );
  const bodies: Record<string, FunctionReturnType<typeof api.notes.getSafe> | Error | undefined> =
    useQueries(requests);
  if (!hits || !recent) return <Loading />;
  const pages = new Map(hits.map((note) => [note._id, note]));
  let loading = false;
  for (const note of recent) {
    const doc = bodies[note._id];
    if (doc instanceof Error) throw doc;
    if (doc === undefined) loading = true;
    if (doc && matchesBody(doc.body, query)) pages.set(note._id, note);
  }
  return (
    <Card>
      <SectionHead title={t("Pages", "דפים")} count={String(pages.size)} />
      <T size="sm" tone="muted">
        {t(
          "Searches recent page titles and the contents of up to seven recent or pinned pages.",
          "החיפוש כולל כותרות אחרונות ותוכן של עד שבעה דפים אחרונים או מוצמדים."
        )}
      </T>
      {loading ? <Loading /> : !pages.size && <Empty />}
      {Array.from(pages.values(), (item) => (
        <TouchRow
          key={item._id}
          role="link"
          label={item.title || t("Untitled", "ללא שם")}
          onPress={() => router.push({ pathname: "/page/[id]", params: { id: item._id } })}
        />
      ))}
    </Card>
  );
}

function Goals({ view, id }: Selection) {
  const t = useWords();
  const items = useQuery(api.goals.list, {});
  const create = useMutation(api.goals.create);
  const update = useMutation(api.goals.update);
  const [title, setTitle] = useState("");
  const { save, disabled, status, busy } = useSave();
  if (!items) return <Loading />;
  const goal = items.find((item) => item._id === id);
  if (id && !goal) return <Empty />;
  return (
    <>
      {!id && view === "goals" && (
        <Card style={{ gap: 12 }}>
          <TextField
            editable={!busy}
            label={t("New goal", "מטרה חדשה")}
            user
            value={title}
            onChangeText={setTitle}
          />
          <Button
            label={t("Add goal", "הוספת מטרה")}
            disabled={disabled || !title.trim()}
            onPress={() =>
              save(async () => {
                await create({ title: title.trim() });
                setTitle("");
              })
            }
          />
          <Jump to="progress" />
        </Card>
      )}
      {status}
      {!items.length && <Empty />}
      {(goal ? [goal] : items).map((item) => (
        <Card key={item._id} style={{ gap: 12 }}>
          {goal ? (
            <T size="xl" user serif>
              {item.title}
            </T>
          ) : (
            <Jump to="goals" id={item._id} label={item.title} />
          )}
          <T tone="muted">
            {item.status === "completed"
              ? t("Completed", "הושלמה")
              : item.status === "active"
                ? t("Active", "פעילה")
                : t("Archived", "בארכיון")}
          </T>
          {!!item.description && <T user>{item.description}</T>}
          <Meter value={item.progressPercent} total={100} label={t("Progress", "התקדמות")} />
          {goal && (
            <Button
              disabled={disabled}
              label={
                item.status === "completed"
                  ? t("Reopen", "פתיחה מחדש")
                  : t("Mark complete", "סימון כהושלמה")
              }
              onPress={() =>
                save(() =>
                  update({
                    goalId: item._id,
                    status: item.status === "completed" ? "active" : "completed",
                    progressPercent: item.status === "completed" ? 0 : 100,
                  })
                )
              }
            />
          )}
        </Card>
      ))}
    </>
  );
}

function Meter({ value, total, label }: { value: number; total: number; label: string }) {
  const { colors, row } = usePrefs();
  return (
    <View style={{ gap: 6 }}>
      <T>
        {label} ·{" "}
        <T ltr mono>
          {value} / {total}
        </T>
      </T>
      <View
        style={{
          height: 8,
          borderRadius: 4,
          backgroundColor: colors.sunken,
          flexDirection: row,
        }}
      >
        <View
          style={{
            height: 8,
            borderRadius: 4,
            backgroundColor: colors.accent,
            width: total ? `${Math.min(100, (100 * value) / total)}%` : "0%",
          }}
        />
      </View>
    </View>
  );
}

function Tasks({ view, id }: Selection) {
  const t = useWords();
  const { lang } = usePrefs();
  const { iso, startMs, endMs } = useToday();
  const tasks = useQuery(api.tasks.list, {});
  const update = useMutation(api.tasks.update);
  const create = useMutation(api.tasks.create);
  const [title, setTitle] = useState<string>();
  const [project, setProject] = useState<string>();
  const [selectedId, setSelectedId] = useState<string>();
  const { save, disabled, status, busy } = useSave();
  if (!tasks) return <Loading />;
  if (view === "insights") {
    const days = Array.from({ length: 7 }, (_, i) => addDays(iso, i - 6));
    const counts = days.map(
      (day) =>
        tasks.filter((item) => item.completedAt && localIsoDate(new Date(item.completedAt)) === day)
          .length
    );
    const total = counts.reduce((a, b) => a + b, 0);
    return (
      <Card style={{ gap: 16 }}>
        <SectionHead
          title={t("Tasks completed in the last seven days", "משימות שהושלמו בשבעת הימים האחרונים")}
          count={String(total)}
        />
        {counts.map((count, i) => (
          <Meter key={days[i]} value={count} total={total} label={longDay(days[i], lang)} />
        ))}
      </Card>
    );
  }
  const task = tasks.find((item) => item._id === id);
  if (view === "task") {
    if (id && !task) return <Empty />;
    const name = title ?? task?.title ?? "";
    const selection = projectSelection(tasks, task, project, selectedId);
    const { group, projects, ambiguous, projectId } = selection;
    return (
      <Card style={{ gap: 16 }}>
        <TextField
          editable={!busy}
          label={t("Task", "משימה")}
          user
          value={name}
          onChangeText={setTitle}
        />
        <TextField
          editable={!busy}
          label={t("Project", "פרויקט")}
          user
          value={group}
          onChangeText={(value) => {
            setProject(value);
            setSelectedId(undefined);
          }}
        />
        {Array.from(projects, ([key, label]) => (
          <Button
            key={key}
            disabled={busy}
            variant="secondary"
            label={label}
            pressed={projectId === key}
            onPress={() => {
              setProject(label);
              setSelectedId(key);
            }}
          />
        ))}
        {ambiguous && <T>{t("Choose a project above.", "יש לבחור פרויקט מהרשימה.")}</T>}
        {task?.description && <T user>{task.description}</T>}
        <Button
          disabled={disabled || ambiguous || !name.trim()}
          label={t("Save task", "שמירת המשימה")}
          onPress={() =>
            save(async () => {
              if (task)
                await update({
                  taskId: task._id,
                  title: name.trim(),
                  ...selection.update,
                });
              else {
                await create({
                  title: name.trim(),
                  ...selection.create,
                });
                setTitle("");
                setProject("");
                setSelectedId(undefined);
              }
            })
          }
        />
        {status}
        <Jump to="reminders" />
      </Card>
    );
  }
  if (view === "plan") {
    return (
      <>
        {status}
        <PageHeader title={longDay(iso, lang)} />
        {!tasks.some(isOpen) && <Empty />}
        {tasks.filter(isOpen).map((item) => (
          <Card key={item._id} style={{ gap: 8 }}>
            <T user>{item.title}</T>
            {item.dueAt != null ? (
              <T tone="muted">{longDay(localIsoDate(new Date(item.dueAt)), lang)}</T>
            ) : (
              <Button
                disabled={disabled}
                variant="secondary"
                label={t("Add to today", "הוספה להיום")}
                onPress={() =>
                  save(() =>
                    update({
                      taskId: item._id,
                      dueAt: Math.max(startMs, endMs - 1),
                    })
                  )
                }
              />
            )}
          </Card>
        ))}
      </>
    );
  }
  const groups = new Map<string, string>();
  for (const item of tasks) {
    const key = item.projectId || item.projectName;
    if (key && (!groups.has(key) || item.projectName)) groups.set(key, item.projectName || key);
  }
  if (!id)
    return (
      <Card>
        {!groups.size && <Empty />}
        {Array.from(groups, ([key, name]) => (
          <Jump key={key} to="projects" id={key} label={name} />
        ))}
        <Jump to="task" label={t("Add a task to a project", "הוספת משימה לפרויקט")} />
      </Card>
    );
  if (!groups.has(id)) return <Empty />;
  const items = tasks.filter((item) => (item.projectId || item.projectName) === id);
  const columns = {
    todo: t("To do", "לביצוע"),
    ["in_progress"]: t("In progress", "בתהליך"),
    done: t("Done", "הושלם"),
  };
  const steps = ["todo", "in_progress", "done"] as const;
  return (
    <>
      <T user serif size="xl">
        {groups.get(id)}
      </T>
      {status}
      {view === "projects" ? (
        <Card>
          <Jump to="board" id={id} />
          {items.map((item) => (
            <Jump key={item._id} to="task" id={item._id} label={item.title} />
          ))}
        </Card>
      ) : (
        steps.map((step) => (
          <Card key={step} style={{ gap: 12 }}>
            <SectionHead title={columns[step]} />
            {items
              .filter((item) => item.status === step)
              .map((item) => (
                <View key={item._id} style={{ gap: 8 }}>
                  <Jump to="task" label={item.title} id={item._id} />
                  {steps
                    .filter((next) => next !== step)
                    .map((next) => (
                      <Button
                        key={next}
                        variant="secondary"
                        disabled={disabled}
                        label={columns[next]}
                        accessibilityLabel={`${item.title} · ${columns[next]}`}
                        onPress={() => save(() => update({ taskId: item._id, status: next }))}
                      />
                    ))}
                </View>
              ))}
          </Card>
        ))
      )}
    </>
  );
}

function Period({ weekly }: { weekly: boolean }) {
  const t = useWords();
  const { iso } = useToday();
  const { lang } = usePrefs();
  const [offset, setOffset] = useState(0);
  const date = addDays(iso, weekly ? offset * 7 - ((weekdayOf(iso) + 6) % 7) : offset);
  const pageType = weekly ? "weekly" : "daily";
  const note = useQuery(api.notes.getPeriodPage, { pageType, date });
  const ensure = useMutation(api.notes.ensurePeriodPage);
  const { save, disabled, status, busy } = useSave();
  const router = useRouter();
  const title = longDay(date, lang);
  return (
    <Card style={{ gap: 12 }}>
      <T size="xl" serif>
        {title}
      </T>
      {note === undefined ? (
        <Loading />
      ) : (
        <>
          {note && (
            <T user lines={8}>
              {note.title}
            </T>
          )}
          <Button
            disabled={!note && disabled}
            label={note ? t("Open page", "פתיחת הדף") : t("Create page", "יצירת דף")}
            onPress={() => {
              const open = (id: string) => router.push({ pathname: "/page/[id]", params: { id } });
              if (note) open(note._id);
              else
                save(async () =>
                  open(
                    await ensure({
                      date,
                      pageType,
                      title,
                      body: dailyPageMeta(date).replace(
                        '"pageType":"daily"',
                        `"pageType":"${pageType}"`
                      ),
                    })
                  )
                );
            }}
          />
          {status}
        </>
      )}
      <Button
        variant="secondary"
        disabled={busy}
        label={t("Previous", "הקודם")}
        onPress={() => setOffset(offset - 1)}
      />
      <Button
        variant="secondary"
        disabled={busy}
        label={t("Next", "הבא")}
        onPress={() => setOffset(offset + 1)}
      />
    </Card>
  );
}

function plainText(body: string) {
  return splitTempoFences(body)
    .flatMap((part) => (part.kind === "text" ? [part.source] : []))
    .join("\n")
    .trim();
}

function Composer({ view, id }: Selection) {
  const t = useWords();
  const router = useRouter();
  const addPage = useMutation(api.notes.create);
  const addTemplate = useMutation(api.templates.create);
  const edit = useMutation(api.templates.update);
  const template = useQuery(api.templates.list, view === "editor" ? { scope: "mine" } : "skip");
  const [name, setName] = useState<string>();
  const [draft, setDraft] = useState<string>();
  const { save, disabled, status, busy } = useSave();
  const page = view === "page";
  const current = template?.find((item) => item.templateId === id);
  if (view === "editor" && !template) return <Loading />;
  if (id && !current) return <Empty />;
  const title = name ?? current?.name ?? "";
  const body = draft ?? current?.body ?? "";
  const text =
    view === "sketch"
      ? body
          .split("\n")
          .filter((line) => line.trim())
          .map((line) => "## " + line.trim())
          .join("\n\n")
      : body;
  return (
    <>
      <TextField
        editable={!busy}
        label={t("Title", "כותרת")}
        value={title}
        user
        onChangeText={setName}
      />
      <TextField
        editable={!busy}
        label={
          view === "sketch" ? t("One section per line", "חלק אחד בכל שורה") : t("Content", "תוכן")
        }
        user
        multiline
        minHeight={140}
        value={body}
        onChangeText={setDraft}
      />
      {!page && !!body && (
        <Card>
          <SectionHead title={t("Preview", "תצוגה מקדימה")} />
          <T user>{plainText(text)}</T>
        </Card>
      )}
      <Button
        disabled={disabled || !title.trim() || (!page && !text.trim())}
        label={page ? t("Save page", "שמירת הדף") : t("Save template", "שמירת התבנית")}
        onPress={() =>
          save(async () => {
            if (page) {
              const noteId = await addPage({ title: title.trim(), body });
              router.replace({
                pathname: "/page/[id]",
                params: { id: noteId },
              });
            } else if (current)
              await edit({
                templateId:
                  current.templateId as import("@/convex/_generated/dataModel").Id<"templates">,
                name: title.trim(),
                body: text,
              });
            else {
              await addTemplate({
                name: title.trim(),
                body: text,
                periodType: "none",
              });
              router.replace("/templates");
            }
          })
        }
      />
      {status}
      {template &&
        !id &&
        template.map((item) => (
          <Jump key={item.templateId} label={item.name} id={item.templateId} to="editor" />
        ))}
      {page && <Jump to="run" />}
    </>
  );
}

function Templates() {
  const t = useWords();
  const templates = useQuery(api.templates.list, {});
  const apply = useMutation(api.templates.applyToNote);
  const router = useRouter();
  const { save, status, disabled } = useSave();
  if (!templates) return <Loading />;
  return (
    <>
      {status}
      <Jump to="builder" />
      {templates.map((item) => (
        <Card key={item.templateId} style={{ gap: 12 }}>
          <T size="lg" user>
            {item.name}
          </T>
          <T user>{item.description}</T>
          <Button
            variant="secondary"
            disabled={disabled}
            label={t("Use template", "שימוש בתבנית")}
            onPress={() =>
              save(async () => {
                const id = await apply({ templateId: item.templateId });
                router.replace({ pathname: "/page/[id]", params: { id } });
              })
            }
          />
        </Card>
      ))}
    </>
  );
}

type FeedItem = FunctionReturnType<typeof api.activity.list>[number];

function FocusTitle({
  item,
  blocks,
}: {
  item: FeedItem;
  blocks?: FunctionReturnType<typeof api.focusBlocks.listInRange>;
}) {
  const { title, caption } = focusTitle(item, blocks);
  return (
    <>
      {caption && <T tone="muted">{caption}</T>}
      <T user size="lg">
        {title}
      </T>
    </>
  );
}

function ActivityTitle({ item }: { item: FeedItem }) {
  // Only mounted for ambiguous Hebrew rows. No unbounded notebook reads.
  const note = useQuery(
    api.notes.getSafe,
    item.kind === "note" ? { noteId: item.id.slice("note:".length) } : "skip"
  );
  const habits = useQuery(api.habits.list, item.kind === "habit" ? {} : "skip");
  const blocks = useQuery(
    api.focusBlocks.listInRange,
    item.kind === "focus" ? focusWindow(item.occurredAt) : "skip"
  );
  if (item.kind === "focus") return <FocusTitle item={item} blocks={blocks} />;
  const confirmed = Boolean(
    (note && !note.title) ||
      (habits && !habits.some((h) => "/habits/" + h._id === item.href && h.deletedAt === undefined))
  );
  return (
    <T user size="lg">
      {activityText(item, "he", confirmed).title}
    </T>
  );
}

function Activity() {
  const { lang } = usePrefs();
  const t = useWords();
  const items = useQuery(api.activity.list, {});
  const [page, setPage] = useState(0);
  if (!items) return <Loading />;
  if (!items.length) return <Empty />;
  const last = Math.ceil(items.length / 7) - 1;
  const current = Math.min(page, last);
  return (
    <>
      {items.slice(current * 7, current * 7 + 7).map((item) => {
        const { action, title } = activityText(item, lang);
        const raw = (
          <T user size="lg">
            {title}
          </T>
        );
        return (
          <Card key={item.id}>
            <T tone="muted">
              {longDay(localIsoDate(new Date(item.occurredAt)), lang)} · {action}
            </T>
            {activityText(item, lang, true).title === title ? (
              raw
            ) : (
              <QueryBoundary
                fallback={() => (item.kind === "focus" ? <FocusTitle item={item} /> : raw)}
              >
                <ActivityTitle item={item} />
              </QueryBoundary>
            )}
          </Card>
        );
      })}
      {last > 0 && (
        <Row wrap style={{ gap: 8 }}>
          <Button
            variant="secondary"
            label={t("Newer activity", "פעילות מאוחרת יותר")}
            disabled={!current}
            onPress={() => setPage(current - 1)}
          />
          <Button
            variant="secondary"
            label={t("Older activity", "פעילות קודמת")}
            disabled={current === last}
            onPress={() => setPage(current + 1)}
          />
        </Row>
      )}
    </>
  );
}

function Notifications() {
  const t = useWords();
  const items = useQuery(api.notifications.list, {});
  const mark = useMutation(api.notifications.markRead);
  const all = useMutation(api.notifications.markAllRead);
  const { save, disabled, status } = useSave();
  if (!items) return <Loading />;
  return (
    <>
      <Jump to="alerts" />
      {items.some((item) => !item.readAt) && (
        <Button
          label={t("Mark all as read", "סימון הכול כנקרא")}
          disabled={disabled}
          onPress={() => save(() => all({}))}
        />
      )}
      {status}
      {!items.length && <Empty />}
      {items.map((item) => (
        <Card key={item._id} style={{ gap: 8 }}>
          <T user weight="600">
            {item.title}
          </T>
          <T user>{item.body}</T>
          {item.readAt ? (
            <T tone="muted">{t("Read", "נקרא")}</T>
          ) : (
            <Button
              variant="secondary"
              label={t("Mark as read", "סימון כנקרא")}
              disabled={disabled}
              onPress={() => save(() => mark({ notificationId: item._id }))}
            />
          )}
        </Card>
      ))}
    </>
  );
}

function Toggle({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
}) {
  const t = useWords();
  return (
    <Button
      block
      variant="secondary"
      accessibilityRole="switch"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      label={label + " · " + (checked ? t("On", "פעיל") : t("Off", "כבוי"))}
      disabled={disabled}
      pressed={checked}
      onPress={() => onChange(!checked)}
    />
  );
}

function Preferences({ view }: Selection) {
  const t = useWords();
  const router = useRouter();
  const now = useNow(60000, view === "privacy");
  const provider = useQuery(
    api.coach.webSearchStatus,
    view === "privacy" ? { utcDay: new Date(now).toISOString().slice(0, 10) } : "skip"
  );
  const prefs = useQuery(api.preferences.get, view === "push" ? "skip" : {});
  const update = useMutation(api.preferences.update);
  const { save, disabled, status } = useSave();
  const [failed, setFailed] = useState(false);
  if (view === "push")
    return (
      <Card style={{ gap: 16 }}>
        <T>
          {t(
            "Manage permission for notifications in your device settings.",
            "אפשר לנהל את הרשאות ההתראות בהגדרות המכשיר."
          )}
        </T>
        {Platform.OS !== "web" && !failed && (
          <Button
            label={t("Open settings", "פתיחת ההגדרות")}
            onPress={() => Linking.openSettings().catch(() => setFailed(true))}
          />
        )}
        {(failed || Platform.OS === "web") && (
          <T tone="muted">
            {t("Device settings aren’t available here.", "הגדרות המכשיר אינן זמינות כאן.")}
          </T>
        )}
        <Jump to="alerts" />
      </Card>
    );
  if (!prefs) return <Loading />;
  if (view === "preferences") {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return (
      <>
        <Card style={{ gap: 12 }}>
          <SectionHead title={t("First day of the week", "היום הראשון בשבוע")} />
          <Row
            wrap
            accessibilityRole="radiogroup"
            accessibilityLabel={t("Week starts on", "השבוע מתחיל ביום")}
            style={{ gap: 8 }}
          >
            {(
              [
                [6, t("Saturday", "שבת")],
                [0, t("Sunday", "ראשון")],
                [1, t("Monday", "שני")],
              ] as const
            ).map(([day, label]) => {
              const checked = prefs.weekStartsOn === day;
              return (
                <Button
                  key={day}
                  label={label}
                  variant={checked ? "ink" : "secondary"}
                  accessibilityRole="radio"
                  accessibilityState={{ checked }}
                  disabled={disabled}
                  onPress={() => {
                    if (!checked) save(() => update({ weekStartsOn: day }));
                  }}
                />
              );
            })}
          </Row>
          <T tone="muted">
            {t("Weekly notes always start on Monday.", "דפים שבועיים מתחילים תמיד ביום שני.")}
          </T>
          <SectionHead title={t("Account time zone", "אזור הזמן בחשבון")} />
          <T user>{prefs.timeZone}</T>
          {zone && zone !== prefs.timeZone && (
            <Button
              variant="secondary"
              disabled={disabled}
              label={t("Use device time zone", "שימוש באזור הזמן של המכשיר") + " · " + zone}
              onPress={() => save(() => update({ timeZone: zone }))}
            />
          )}
          {status}
        </Card>
        <Card>
          <TouchRow
            role="link"
            label={t("Language and appearance", "שפה ומראה")}
            onPress={() => router.push("/settings")}
          />
          <Jump to="alerts" />
          <Jump to="privacy" />
          <Jump to="founder" />
        </Card>
      </>
    );
  }
  return (
    <Card style={{ gap: 16 }}>
      {view === "alerts" ? (
        <>
          <Toggle
            checked={prefs.inAppNotifications}
            disabled={disabled}
            label={t("In-app notifications", "התראות באפליקציה")}
            onChange={(inAppNotifications) => save(() => update({ inAppNotifications }))}
          />
          <Toggle
            checked={prefs.emailReminders}
            disabled={disabled}
            label={t("Email reminders", "תזכורות בדוא״ל")}
            onChange={(emailReminders) => save(() => update({ emailReminders }))}
          />
          <Jump to="push" />
        </>
      ) : (
        <>
          <T>
            {t(
              "When enabled, the coach sends search terms to Mistral.",
              "כשהאפשרות פעילה, המאמן שולח את מילות החיפוש אל Mistral."
            )}
          </T>
          {!provider ? (
            <Loading />
          ) : (
            !provider.available && (
              <T>
                {t(
                  "Web search is unavailable. Your saved permission is shown below.",
                  "חיפוש באינטרנט אינו זמין. ההרשאה השמורה מוצגת למטה."
                )}
              </T>
            )
          )}
          <Toggle
            checked={prefs.coachWebSearch}
            disabled={disabled || (!prefs.coachWebSearch && !provider?.available)}
            label={t("Let the coach search the web", "לאפשר למאמן לחפש באינטרנט")}
            onChange={(coachWebSearch) => save(() => update({ coachWebSearch }))}
          />
          <TouchRow
            role="link"
            label={t("Account settings", "הגדרות חשבון")}
            onPress={() => router.push("/settings")}
          />
        </>
      )}
      {status}
    </Card>
  );
}

function Profile() {
  const { profile } = useTempoSession();
  const t = useWords();
  const [draft, setDraft] = useState<string>();
  const update = useMutation(api.users.updateMyProfile);
  const { save, disabled, status, busy } = useSave();
  const name = draft ?? profile?.fullName ?? "";
  if (!profile) return <Loading />;
  return (
    <Card style={{ gap: 12 }}>
      <TextField
        editable={!busy}
        label={t("Full name", "שם מלא")}
        user
        value={name}
        onChangeText={setDraft}
      />
      <Button
        disabled={disabled || !name.trim()}
        label={t("Save", "שמירה")}
        onPress={() => save(() => update({ fullName: name.trim() }))}
      />
      {status}
      <Jump to="privacy" />
      <Jump to="alerts" />
    </Card>
  );
}

function Reminders() {
  const t = useWords();
  const items = useQuery(api.nags.list, {});
  const create = useMutation(api.nags.create);
  const add = useMutation(api.nags.addPhrase);
  const toggle = useMutation(api.nags.setEnabled);
  const [name, setName] = useState("");
  const [draft, setDraft] = useState<Record<string, string>>({});
  const { save, disabled, status, busy } = useSave();
  if (!items) return <Loading />;
  return (
    <>
      <Card style={{ gap: 12 }}>
        <TextField
          editable={!busy}
          user
          label={t("New reminder", "תזכורת חדשה")}
          value={name}
          onChangeText={setName}
        />
        <Button
          label={t("Add reminder", "הוספת תזכורת")}
          disabled={disabled || !name.trim()}
          onPress={() =>
            save(async () => {
              await create({ label: name.trim() });
              setName("");
            })
          }
        />
      </Card>
      {status}
      {items.map((item) => {
        const phrases = item.phrases.filter((p) => p.status === "accepted");
        const text = draft[item._id] ?? "";
        return (
          <Card key={item._id} style={{ gap: 12 }}>
            <Toggle
              checked={item.enabled}
              label={item.label}
              disabled={disabled || (!item.enabled && !phrases.length)}
              onChange={(enabled) => save(() => toggle({ nagId: item._id, enabled }))}
            />
            {phrases.map((p) => (
              <T key={p.id} user>
                {p.text}
              </T>
            ))}
            <TextField
              editable={!busy}
              label={t("In your own words", "במילים שלך")}
              user
              value={text}
              onChangeText={(value) => setDraft({ ...draft, [item._id]: value })}
            />
            <Button
              variant="secondary"
              label={t("Add phrase", "הוספת משפט")}
              disabled={disabled || !text.trim()}
              onPress={() =>
                save(async () => {
                  await add({ source: "user", nagId: item._id, text: text.trim() });
                  setDraft((old) => ({ ...old, [item._id]: "" }));
                })
              }
            />
          </Card>
        );
      })}
    </>
  );
}

function History({ id }: { id?: string }) {
  const t = useWords();
  const items = useQuery(api.conversations.list, {});
  const thread = items?.find((item) => item._id === id);
  const messages = useQuery(api.messages.list, thread ? { conversationId: thread._id } : "skip");
  if (!items || (thread && !messages)) return <Loading />;
  if (!items.length || (id && !thread)) return <Empty />;
  if (!thread)
    return (
      <Card>
        {items.map((item) => (
          <Jump
            key={item._id}
            label={
              item.chatMode === "agent"
                ? item.title + t(" · Partial history", " · היסטוריה חלקית")
                : item.title
            }
            to="history"
            id={item._id}
          />
        ))}
      </Card>
    );
  const visible = messages?.filter((item) => item.role !== "system");
  return (
    <>
      <T user size="xl">
        {thread.title}
      </T>
      {thread.chatMode === "agent" ? (
        <T tone="muted">
          {t(
            "Only earlier messages are available here. Newer coach messages cannot be loaded on this device.",
            "רק הודעות מוקדמות זמינות כאן. לא ניתן לטעון הודעות חדשות של המאמן במכשיר הזה."
          )}
        </T>
      ) : (
        !visible?.length && <Empty />
      )}
      {visible?.map((item) => (
        <Card key={item._id}>
          <T tone="muted">{item.role === "user" ? t("You", "אני") : t("Coach", "מאמן")}</T>
          <T user>{item.content}</T>
        </Card>
      ))}
    </>
  );
}

function Habits({ id }: { id?: string }) {
  const t = useWords();
  const items = useQuery(api.habits.list, {});
  const item = items?.find((habit) => habit._id === id);
  if (!items) return <Loading />;
  if (!items.length || (id && !item)) return <Empty />;
  if (!item)
    return (
      <Card>
        {items.map((habit) => (
          <Jump key={habit._id} label={habit.name} to="habits" id={habit._id} />
        ))}
      </Card>
    );
  return (
    <Card style={{ gap: 12 }}>
      <T user size="xl" serif>
        {item.name}
      </T>
      <T>{item.cadence === "daily" ? t("Daily", "יומי") : t("Weekly", "שבועי")}</T>
      <Meter
        value={item.currentStreak}
        total={item.longestStreak}
        label={t("Current streak / longest", "רצף נוכחי לעומת הארוך ביותר")}
      />
    </Card>
  );
}

// No study service is present on integration. Keep practice private to this
// session, without writing cards to unrelated notes or claiming sync.
type Flashcard = { front: string; back: string; quality?: 0 | 3 | 4 | 5 };
function Study() {
  const t = useWords();
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [mode, setMode] = useState<"deck" | "review" | "quiz" | "stats">("deck");
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [score, setScore] = useState(0);
  const [choice, setChoice] = useState("");
  const card = cards[index];
  const answers = Array.from(new Set(cards.map((item) => item.back))).sort();
  const fresh = cards.filter((item) => item.quality === undefined).length;
  const learning = cards.filter((item) => item.quality === 0 || item.quality === 3).length;
  function start(next: typeof mode) {
    setMode(next);
    setIndex(0);
    setRevealed(false);
    setScore(0);
    setChoice("");
  }
  function advance() {
    setIndex(index + 1);
    setChoice("");
    setRevealed(false);
  }
  if (mode === "deck")
    return (
      <>
        <T tone="muted">
          {t(
            "Practice deck · Cards last until you leave Study.",
            "חפיסת תרגול · הכרטיסיות נשמרות עד היציאה מהלמידה."
          )}
        </T>
        <Card style={{ gap: 12 }}>
          <SectionHead title={t("Cards", "כרטיסיות")} count={String(cards.length)} />
          <TextField label={t("Question", "שאלה")} user value={front} onChangeText={setFront} />
          <TextField label={t("Answer", "תשובה")} user value={back} onChangeText={setBack} />
          <Button
            variant="secondary"
            label={t("Add card", "הוספת כרטיסייה")}
            disabled={!front.trim() || !back.trim()}
            onPress={() => {
              setCards([...cards, { front: front.trim(), back: back.trim() }]);
              setFront("");
              setBack("");
            }}
          />
        </Card>
        <Button
          label={t("Start review", "התחלת חזרה")}
          disabled={!cards.length}
          onPress={() => start("review")}
        />
        <Button
          label={t("Test", "מבחן")}
          variant="secondary"
          disabled={answers.length < 2}
          onPress={() => start("quiz")}
        />
        <TouchRow label={t("Study statistics", "נתוני למידה")} onPress={() => start("stats")} />
      </>
    );
  return (
    <>
      {mode === "stats" ? (
        <Card style={{ gap: 16 }}>
          <SectionHead title={t("Study statistics", "נתוני למידה")} />
          <Meter label={t("New", "חדשות")} value={fresh} total={cards.length} />
          <Meter label={t("Learning", "בלמידה")} value={learning} total={cards.length} />
          <Meter
            label={t("Reviewing", "בחזרה")}
            value={cards.length - fresh - learning}
            total={cards.length}
          />
          <T>
            {t(
              `You reviewed ${cards.length - fresh} of ${cards.length} cards.`,
              `עברת על ${cards.length - fresh} מתוך ${cards.length} כרטיסיות.`
            )}
          </T>
        </Card>
      ) : !card ? (
        <Card style={{ gap: 16 }}>
          <T accessibilityLiveRegion="polite" size="xl">
            {mode === "review"
              ? t("Session complete", "החזרה הסתיימה")
              : t(
                  `You scored ${score} of ${cards.length}`,
                  `ענית נכון על ${score} מתוך ${cards.length}`
                )}
          </T>
          <Button label={t("Try again", "ניסיון נוסף")} onPress={() => start(mode)} />
        </Card>
      ) : (
        <Card style={{ gap: 16 }}>
          <Meter
            label={mode === "quiz" ? t("Question", "שאלה") : t("Card", "כרטיסייה")}
            value={index + 1}
            total={cards.length}
          />
          <T accessibilityLiveRegion="polite" user size="xl" serif>
            {card.front}
          </T>
          {mode === "review" ? (
            revealed ? (
              <>
                <T accessibilityLiveRegion="polite" user>
                  {card.back}
                </T>
                {(
                  [
                    [0, t("Again", "שוב")],
                    [3, t("Hard", "קשה")],
                    [4, t("Good", "טוב")],
                    [5, t("Easy", "קל")],
                  ] as const
                ).map(([quality, label]) => (
                  <Button
                    key={quality}
                    label={label}
                    variant="secondary"
                    onPress={() => {
                      setCards(cards.map((item, i) => (i === index ? { ...item, quality } : item)));
                      advance();
                    }}
                  />
                ))}
              </>
            ) : (
              <Button label={t("Show answer", "הצגת תשובה")} onPress={() => setRevealed(true)} />
            )
          ) : (
            <>
              {answers.map((answer) => (
                <Button
                  key={answer}
                  label={answer}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: choice === answer }}
                  pressed={choice === answer}
                  variant="secondary"
                  disabled={revealed}
                  onPress={() => setChoice(answer)}
                />
              ))}
              {revealed ? (
                <>
                  <T accessibilityLiveRegion="polite">
                    {choice === card.back ? t("Correct", "נכון") : t("Not quite", "כמעט")}
                  </T>
                  <Button label={t("Next", "הבא")} onPress={advance} />
                </>
              ) : (
                <Button
                  label={t("Check", "בדיקה")}
                  disabled={!choice}
                  onPress={() => {
                    if (choice === card.back) setScore(score + 1);
                    setRevealed(true);
                  }}
                />
              )}
            </>
          )}
        </Card>
      )}
      <Button
        label={t("Back to deck", "חזרה לחפיסה")}
        variant="ghost"
        onPress={() => start("deck")}
      />
    </>
  );
}

function Billing({ view }: Selection) {
  const t = useWords();
  const plan = useQuery(api.users.getMyPlan, {});
  if (plan === undefined) return <Loading />;
  if (!plan) return <Empty />;
  const labels = {
    active: t("Active", "פעיל"),
    inactive: t("Inactive", "לא פעיל"),
    grace: t("Grace period", "תקופת חסד"),
    cancelled: t("Cancelled", "בוטל"),
  };
  const label =
    (
      {
        ["Free"]: t("Free", "חינם"),
        ["Trial"]: t("Trial", "תקופת ניסיון"),
        ["Founder"]: t("Founder", "מייסד"),
        "Beta tester": t("Beta tester", "בדיקות בטא"),
      } as Record<string, string>
    )[plan.label] ?? plan.label;
  return (
    <>
      <Card style={{ gap: 12 }}>
        <SectionHead title={t("Current plan", "המסלול הנוכחי")} />
        <T size="2xl" serif>
          {label}
        </T>
        <T>{labels[plan.status]}</T>
        <T tone="muted">
          {view === "trial"
            ? plan.plan === "trial"
              ? t(
                  "The end date isn’t available here. Check your original trial confirmation for the date and terms.",
                  "תאריך הסיום אינו זמין כאן. התאריך והתנאים מופיעים באישור ההצטרפות לתקופת הניסיון."
                )
              : t("This account isn’t on a trial plan.", "החשבון אינו במסלול ניסיון.")
            : view === "family"
              ? t(
                  "Family membership and invitations aren’t available here. Ask Amit about sharing a plan.",
                  "פרטי המשפחה והזמנות אינם זמינים כאן. אפשר לשאול את עמית על שיתוף מסלול."
                )
              : t("Plan changes aren’t available in this app.", "שינוי מסלול אינו זמין באפליקציה.")}
        </T>
      </Card>
      <Card>
        {view === "billing" ? (
          <>
            {plan.plan === "trial" && <Jump to="trial" />}
            <Jump to="family" />
          </>
        ) : (
          <Jump to="billing" />
        )}
        <Jump to="founder" />
      </Card>
    </>
  );
}

// The stack unmounts a panel on Back. Keep only IDs in memory, scoped
// to the account, and expire each entry even while no panel is mounted.
function createUndoStore<T>() {
  type Entry = { key: number; owner: string; at: number; value: T };
  let entries: Entry[] = [];
  let sequence = 0;
  const listeners = new Set<() => void>();
  function publish(next: Entry[]) {
    entries = next;
    for (const notify of listeners) notify();
  }
  function remove(key: number) {
    if (entries.some((entry) => entry.key === key))
      publish(entries.filter((entry) => entry.key !== key));
  }
  return {
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
    snapshot: () => entries,
    add(owner: string, value: T) {
      const key = ++sequence;
      publish([...entries, { key, owner, at: Date.now(), value }]);
      setTimeout(() => remove(key), UNDO_MS);
    },
    remove,
  };
}
const forgotten = createUndoStore<{
  memoryId: import("@/convex/_generated/dataModel").Id<"memories">;
}>();
const imported =
  createUndoStore<FunctionReturnType<typeof api.memoryImport.saveReviewed>["memoryIds"]>();

function useUndoQueue<T>(store: ReturnType<typeof createUndoStore<T>>) {
  const owner = useTempoSession().profile?._id;
  const entries = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot).filter(
    (entry) => entry.owner === owner
  );
  const now = useNow(1000, entries.length > 0);
  function add(value: T) {
    if (owner) store.add(owner, value);
  }
  function controls(
    label: string,
    disabled: boolean,
    save: ReturnType<typeof useSave>["save"],
    undo: (value: T) => Promise<unknown>
  ) {
    return entries.map((item) => {
      const remaining = undoCountdown(item.at, Math.max(item.at, now));
      if (!remaining) return null;
      return (
        <Button
          key={item.key}
          variant="secondary"
          label={`${label} · ${item.key} · ${remaining}`}
          disabled={disabled}
          onPress={() =>
            save(async () => {
              if (!undoCountdown(item.at, Date.now())) throw new Error("Expired");
              await undo(item.value);
              store.remove(item.key);
            })
          }
        />
      );
    });
  }
  return { add, controls };
}

function Memory() {
  const t = useWords();
  const [query, setQuery] = useState("");
  const term = query.trim();
  const items = useQuery(api.memory.list, term ? "skip" : {});
  const found = useQuery(api.memory.recall, term ? { query: term } : "skip");
  const matches = term ? found : items;
  const forget = useMutation(api.memory.forget);
  const restore = useMutation(api.memory.restore);
  const removed = useUndoQueue(forgotten);
  const { save, status, disabled } = useSave();
  return (
    <>
      <Jump to="importMemory" />
      <SearchField
        label={t("Search memory", "חיפוש בזיכרון")}
        value={query}
        onChangeText={setQuery}
        placeholder={t("Find a memory", "חיפוש זיכרון")}
      />
      {status}
      {removed.controls(t("Undo forget", "ביטול שכחה"), disabled, save, async (target) => {
        if (!(await restore(target)).success) throw new Error("Expired");
      })}
      {!matches ? <Loading /> : !matches.length && <Empty />}
      {matches?.map((item) => (
        <Card key={item._id}>
          <T user>{item.content}</T>
          <Button
            variant="dangerGhost"
            label={t("Forget", "לשכוח")}
            disabled={disabled}
            onPress={() =>
              save(async () => {
                await forget({ memoryId: item._id });
                removed.add({ memoryId: item._id });
              })
            }
          />
        </Card>
      ))}
    </>
  );
}

function ImportMemory() {
  const t = useWords();
  const commit = useMutation(api.memoryImport.saveReviewed);
  const forgetBatch = useMutation(api.memory.forgetAll);
  const imports = useUndoQueue(imported);
  const [source, setSource] = useState<"chatgpt" | "claude" | "other">("other");
  const [text, setText] = useState("");
  const [review, setReview] = useState<string[]>([]);
  const [result, setResult] = useState("");
  const { save, disabled, status, busy } = useSave();
  return (
    <>
      {review.length === 0 ? (
        <>
          <T>
            {t(
              "Paste one memory per line. Review before saving.",
              "הדבקת זיכרון אחד בכל שורה. אפשר לעבור על הרשימה לפני השמירה."
            )}
          </T>
          {(["chatgpt", "claude", "other"] as const).map((key) => (
            <Button
              key={key}
              variant="secondary"
              accessibilityRole="radio"
              pressed={source === key}
              accessibilityState={{ checked: source === key }}
              label={key === "other" ? t("Other", "אחר") : key === "chatgpt" ? "ChatGPT" : "Claude"}
              onPress={() => setSource(key)}
            />
          ))}
          <TextField
            editable={!busy}
            label={t("Memories", "זיכרונות")}
            multiline
            minHeight={120}
            value={text}
            user
            onChangeText={setText}
          />
          <Button
            label={t("Review", "בדיקה")}
            disabled={!text.trim()}
            onPress={() => {
              setResult("");
              setReview(
                Array.from(
                  new Set(
                    text
                      .split("\n")
                      .map((line) => line.trim())
                      .filter(Boolean)
                  )
                )
              );
            }}
          />
        </>
      ) : (
        <>
          {review.map((line, i) => (
            <Card key={line}>
              <T user>{line}</T>
              <Button
                variant="ghost"
                disabled={busy}
                label={t("Skip", "דילוג")}
                onPress={() => setReview(review.filter((_, j) => j !== i))}
              />
            </Card>
          ))}
          {review.length > 300 && (
            <T>{t("Choose up to 300 memories.", "אפשר לבחור עד 300 זיכרונות.")}</T>
          )}
          <Button
            label={t("Save reviewed memories", "שמירת הזיכרונות שנבדקו")}
            disabled={disabled || review.length > 300}
            onPress={() =>
              save(async () => {
                const { added, skipped, memoryIds } = await commit({ items: review, source });
                if (memoryIds.length) imports.add(memoryIds);
                setResult(
                  t(`Added ${added}, skipped ${skipped}`, `נוספו ${added}, דולגו ${skipped}`)
                );
                setReview([]);
                setText("");
              })
            }
          />
          <Button
            disabled={busy}
            label={t("Edit", "עריכה")}
            variant="ghost"
            onPress={() => setReview([])}
          />
        </>
      )}
      {status}
      {imports.controls(t("Undo import", "ביטול ייבוא"), disabled, save, async (memoryIds) => {
        if (!memoryIds.length) return;
        await forgetBatch({ memoryIds });
        setResult("");
      })}
      {!!result && <T accessibilityLiveRegion="polite">{result}</T>}
    </>
  );
}

// A local outline keeps unsubmitted thoughts on the phone. Only the tasks
// explicitly accepted here go to the planning mutation.
function BrainDump() {
  const t = useWords();
  const accept = useMutation(api.brain_dump.acceptPlan);
  const [body, setBody] = useState("");
  const [items, setItems] = useState<Parameters<typeof accept>[0]["items"]>([]);
  const { save, disabled, status, busy } = useSave();
  const urgencyLabels = {
    now: t("Now", "עכשיו"),
    soon: t("Soon", "בקרוב"),
    later: t("Later", "אחר כך"),
  };
  const lines = body
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return (
    <>
      {!items.length ? (
        <Card style={{ gap: 12 }}>
          <TextField
            editable={!busy}
            label={t("One thought per line", "מחשבה אחת בכל שורה")}
            user
            multiline
            minHeight={180}
            value={body}
            onChangeText={setBody}
          />
          <T tone="muted">
            {t(
              "Choose up to six tasks. Nothing is saved until you accept.",
              "עד שש משימות. שום דבר לא יישמר לפני אישור."
            )}
          </T>
          <Button
            label={t("Review plan", "בדיקת התוכנית")}
            disabled={!lines.length || lines.length > 6}
            onPress={() => setItems(lines.map((title) => ({ title, urgency: "soon" })))}
          />
        </Card>
      ) : (
        <>
          {items.map((item, i) => (
            <Card key={i} style={{ gap: 8 }}>
              <TextField
                editable={!busy}
                label={t("Task", "משימה")}
                user
                value={item.title}
                error={
                  item.title.trim().length > 200
                    ? t("Use 200 characters or fewer.", "עד 200 תווים.")
                    : undefined
                }
                onChangeText={(title) =>
                  setItems(items.map((row, j) => (i === j ? { ...row, title } : row)))
                }
              />
              {(["now", "soon", "later"] as const).map((urgency) => (
                <Button
                  key={urgency}
                  disabled={busy}
                  label={urgencyLabels[urgency]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: item.urgency === urgency }}
                  pressed={item.urgency === urgency}
                  variant="secondary"
                  onPress={() =>
                    setItems(items.map((row, j) => (i === j ? { ...row, urgency } : row)))
                  }
                />
              ))}
              <Button
                disabled={busy}
                label={t("Skip", "דילוג")}
                variant="ghost"
                onPress={() => setItems(items.filter((_, j) => j !== i))}
              />
            </Card>
          ))}
          <Button
            label={t("Accept plan", "אישור התוכנית")}
            disabled={
              disabled || items.some((item) => !item.title.trim() || item.title.trim().length > 200)
            }
            onPress={() =>
              save(async () => {
                await accept({ items });
                setItems([]);
                setBody("");
              })
            }
          />
        </>
      )}
      {status}
    </>
  );
}
