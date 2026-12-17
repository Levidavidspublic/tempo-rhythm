import { useState } from "react";
import { type Fields, fail, type Row, reason, ulid, uuid } from "@/lib/insforge/flow/contract";
import { shift } from "@/lib/insforge/flow/dates";
import { Area, Button, Empty, Field, Form, Select, To, useFlow, value } from "./ui";
import { Mascot } from "./Zen";

type Source = NonNullable<Fields["memories"]["source"]>;
const normalize = (line: string) =>
  line.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase();
export function candidates(raw: string, source: Source, memories: { content: string }[]) {
  const known = new Set(memories.map((m) => normalize(m.content)));
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((content) => {
      const key = normalize(content),
        duplicate = known.has(key);
      known.add(key);
      return {
        id: uuid(),
        content,
        source,
        duplicate,
        selected: !duplicate && content.length <= 2000,
      };
    });
}
function memory(content: string, source: Source | null): Fields["memories"] {
  if (!content.trim() || content.length > 2000) fail("validation");
  return {
    content,
    source,
    sector: "general",
    salience: 1,
    decayRate: 0,
    lastAccessed: Date.now(),
    accessCount: 0,
    importedAt: source ? Date.now() : null,
  };
}
function exportLocal(rows: Row<"memories">[]) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([rows.map((r) => `- ${r.content}`).join("\n")], { type: "text/markdown" })
  );
  a.download = "tempo-memory.md";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function Memories() {
  const {
    rows,
    screen,
    t,
    create,
    remove,
    run,
    update,
    memoryReview: review,
    setMemoryReview: show,
  } = useFlow();
  const [q, set] = useState("");
  const [count, report] = useState("");
  async function batch<T>(items: T[], action: (x: T) => Promise<unknown>) {
    let done = 0;
    try {
      for (const item of items) {
        try {
          await action(item);
          done++;
        } catch (e) {
          if (["session", "approval", "forbidden", "unconfirmed", "rate-limit"].includes(reason(e)))
            throw e;
        }
      }
    } finally {
      report(`${t("Completed ", "הושלמו ") + done} / ${items.length}`);
    }
  }
  if (screen === "importMemory")
    return (
      <>
        <To screen="memory" />
        <output>{count}</output>
        {!review.length ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              show(
                candidates(
                  value(data, "sourceText"),
                  value(data, "source") as Source,
                  rows.memories
                )
              );
              e.currentTarget.reset();
            }}
          >
            <Select
              label={t("Source", "מקור")}
              name="source"
              items={{
                chatgpt: "ChatGPT",
                claude: "Claude",
                grok: "Grok",
                other: t("Other", "אחר"),
              }}
            />
            <Area required label={t("One memory per line", "זיכרון בכל שורה")} name="sourceText" />
            <Button className="primary" type="submit">
              {t("Review", "בדיקה")}
            </Button>
          </form>
        ) : (
          <>
            {review.map((item) => (
              <label key={item.id}>
                <input
                  type="checkbox"
                  disabled={item.duplicate || item.content.length > 2000}
                  checked={item.selected}
                  onChange={() =>
                    show(review.map((x) => (x === item ? { ...x, selected: !x.selected } : x)))
                  }
                />
                <bdi>{item.content}</bdi> · {item.source}{" "}
                {item.duplicate
                  ? t("(duplicate)", "(כפול)")
                  : item.content.length > 2000
                    ? t("(too long)", "(ארוך מדי)")
                    : ""}
              </label>
            ))}
            <Button
              className="primary"
              disabled={!review.some((x) => x.selected)}
              onClick={() =>
                run(async () => {
                  const selected = review.filter((x) => x.selected);
                  let done = 0;
                  try {
                    for (const item of selected) {
                      // A reload after an unconfirmed write may already contain this ID.
                      const saved = rows.memories.find((row) => row._id === item.id);
                      if (saved) {
                        if (saved.content !== item.content || saved.source !== item.source)
                          fail("conflict");
                      } else {
                        await create("memories", memory(item.content, item.source), item.id);
                      }
                      done++;
                      show((current) => current.filter((entry) => entry.id !== item.id));
                    }
                    show([]);
                  } finally {
                    report(`${t("Completed ", "הושלמו ") + done} / ${selected.length}`);
                  }
                })
              }
            >
              {t("Keep selected", "שמירת הבחירה")}
            </Button>
            <Button onClick={() => show([])}>{t("Discard", "ויתור")}</Button>
          </>
        )}
      </>
    );
  const filtered = rows.memories.filter((m) => normalize(m.content).includes(normalize(q)));
  return (
    <>
      <Form
        clear
        className="line"
        label={t("Remember", "שמירה")}
        submit={(d) => create("memories", memory(value(d, "content"), null))}
      >
        <Field required maxLength={2000} name="content" label={t("New memory", "זיכרון חדש")} />
      </Form>
      <div className="line">
        <To screen="importMemory" />
        <Button onClick={() => exportLocal(rows.memories)}>
          {t("Export Markdown", "ייצוא Markdown")}
        </Button>
        <Button
          disabled={!rows.memories.length}
          onClick={() => {
            if (confirm(t("Forget all memories?", "לשכוח את כל הזיכרונות?")))
              run(() => batch(rows.memories, (m) => remove("memories", m._id)));
          }}
        >
          {t("Forget all", "שכחת הכול")}
        </Button>
      </div>
      <output>{count}</output>
      <Field
        type="search"
        label={t("Search", "חיפוש")}
        value={q}
        onChange={(e) => set(e.target.value)}
      />
      {!filtered.length && <Empty />}
      {filtered.map((m) => (
        <section key={m._id}>
          <Form
            primary={false}
            submit={(d) => update("memories", m._id, { content: value(d, "text") })}
          >
            <Area
              label={t("Memory", "זיכרון")}
              required
              name="text"
              maxLength={2000}
              defaultValue={m.content}
            />
          </Form>
          <Button
            onClick={() => {
              if (confirm(t("Forget this memory?", "לשכוח את הזיכרון?")))
                run(() => remove("memories", m._id));
            }}
          >
            {t("Forget", "שכחה")}
          </Button>
        </section>
      ))}
    </>
  );
}
export function Reminders() {
  const { t, rows, answers, answer, cal, day, go } = useFlow();
  return (
    <>
      {rows.nags.map((n) => {
        const phrase = n.phrases?.find((p) => p.status === "accepted");
        if (!n.enabled || !phrase || (answers[n._id]?.until ?? 0) > Date.now()) return null;
        return (
          <section key={n._id}>
            <p dir="auto">{phrase.text}</p>
            <div className="line">
              <Button
                onClick={() => {
                  answer(n._id, { answer: "now", until: cal.at(shift(day, 1)) });
                  go("tracking");
                }}
              >
                {t("Do now", "עכשיו")}
              </Button>
              <Button
                onClick={() => answer(n._id, { answer: "snooze", until: Date.now() + 600000 })}
              >
                {t("In 10 minutes", "בעוד 10 דקות")}
              </Button>
              <Button
                onClick={() => answer(n._id, { answer: "notToday", until: cal.at(shift(day, 1)) })}
              >
                {t("Not today", "לא היום")}
              </Button>
            </div>
          </section>
        );
      })}
    </>
  );
}
function Nags() {
  const { rows, t, run, create, remove, update } = useFlow();
  return (
    <>
      <Form
        clear
        label={t("Review phrase", "בדיקת הניסוח")}
        submit={(d) => {
          const text = value(d, "phrase");
          if (!text || /\p{Extended_Pictographic}/u.test(text)) return fail("validation");
          return create("nags", {
            label: value(d, "label"),
            enabled: false,
            phrases: [{ id: `phr_${ulid()}`, text, source: "user", status: "proposed" }],
          });
        }}
      >
        <Field required name="label" maxLength={60} label={t("Label", "כותרת")} />
        <Field
          required
          name="phrase"
          label={t("Your words, without emoji", "במילים שלך, ללא אימוג׳י")}
        />
      </Form>
      <Reminders />
      {!rows.nags.length && <Empty />}
      {rows.nags.map((n) => (
        <section key={n._id}>
          <h2 dir="auto">{n.label}</h2>
          {n.phrases?.map((p) => (
            <div key={p.id}>
              <p dir="auto">{p.text}</p>
              {p.status === "proposed" && (
                <Button
                  onClick={() =>
                    run(() =>
                      update("nags", n._id, {
                        phrases: n.phrases?.map((x) =>
                          x.id === p.id ? { ...x, status: "accepted" } : x
                        ),
                      })
                    )
                  }
                >
                  {t("Accept wording", "אישור הניסוח")}
                </Button>
              )}
            </div>
          ))}
          <div className="line">
            <Button
              disabled={!n.phrases?.some((p) => p.status === "accepted")}
              onClick={() => run(() => update("nags", n._id, { enabled: !n.enabled }))}
            >
              {n.enabled ? t("Pause", "השהיה") : t("Enable", "הפעלה")}
            </Button>
            <Button onClick={() => run(() => remove("nags", n._id))}>{t("Remove", "הסרה")}</Button>
          </div>
        </section>
      ))}
    </>
  );
}
export function crisis(input: string) {
  return /suicid|kill (myself|me)|end (my life|it all)|self[ -]?harm|hurt(ing)? myself|want to die|don['’]?t want to live|להתאבד|אובדנ|התאבדות|למות|לפגוע בעצמי|לשים קץ לחיי|להרוג את עצמי|לא רוצה לחיות/i.test(
    normalize(input)
  );
}
function Coach() {
  const { rows, t, run, create, update, day, cal, client, uid } = useFlow();
  const settings = rows.coach_settings[0];
  const [dial, set] = useState(settings?.dial ?? 5);
  const [text, write] = useState("");
  const [proposal, review] = useState("");
  const [panic, ground] = useState(false);
  const [voice, panel] = useState(false);
  const [ids, renew] = useState<string[]>([]);
  if (crisis(text))
    return (
      <section role="alert">
        <h2>{t("Help is available", "יש עזרה זמינה")}</h2>
        <p>
          {t(
            "If you are in danger or thinking of hurting yourself, contact your local emergency number now. Reach out to someone you trust. In Israel, call 101 for an emergency or 1201 for emotional support.",
            "בסכנה או במחשבות על פגיעה עצמית, יש לפנות עכשיו לשירותי החירום ולשתף אדם קרוב. בישראל אפשר להתקשר ל־101 בחירום או לער״ן ב־1201 לתמיכה נפשית."
          )}
        </p>
        <Button
          onClick={() => {
            write("");
            review("");
          }}
        >
          {t("Clear text", "ניקוי הטקסט")}
        </Button>
      </section>
    );
  if (panic)
    return (
      <section className="hero">
        <Mascot pose="resting" />
        <h2>{t("Feel the ground beneath your feet.", "להרגיש את הרצפה מתחת לכפות הרגליים.")}</h2>
        <p>
          {t(
            "For ten seconds, name one thing you can see.",
            "במשך עשר שניות, לתת שם לדבר אחד שנמצא מולך."
          )}
        </p>
        <Button onClick={() => ground(false)}>{t("Return", "חזרה")}</Button>
      </section>
    );
  return (
    <div className="coach-layout">
      <div className="stack">
        <div className="coach-turn">
          <Mascot />
          <p>
            {t(
              "Live replies need provider setup. You can review a local action here.",
              "מענה חי דורש חיבור לספק. אפשר לבדוק כאן פעולה מקומית."
            )}
          </p>
        </div>
        <div className="line">
          <Button onClick={() => ground(true)}>{t("I feel overwhelmed", "יש לי עומס")}</Button>
          <Button onClick={() => panel(!voice)}>{t("Voice", "שיחה קולית")}</Button>
          <To screen="history" />
        </div>
        {voice && (
          <section className="voice">
            <p>
              {t(
                "Voice is unavailable until a provider is approved. No microphone is in use.",
                "שיחה קולית דורשת ספק מאושר. המיקרופון אינו בשימוש."
              )}
            </p>
            <Button className="link" onClick={() => panel(false)}>
              {t("Use text", "מעבר לטקסט")}
            </Button>
            <To screen="tracking" />
          </section>
        )}
        <div className="composer stack">
          {" "}
          <Area
            label={t("Draft an action", "טיוטת פעולה")}
            value={text}
            onChange={(e) => {
              write(e.target.value);
              review("");
            }}
          />
          {!proposal ? (
            <div className="line">
              {Object.entries({
                tasks: t("Plan tasks", "תכנון משימות"),
                notes: t("Note", "דף"),
                templates: t("Template", "תבנית"),
              }).map(([key, label]) => (
                <Button
                  className={key === "tasks" ? "primary" : undefined}
                  key={key}
                  disabled={!text.trim()}
                  onClick={() => {
                    renew(text.split("\n").map(() => uuid()));
                    review(key);
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
          ) : (
            <section>
              <h2>
                {t("Review", "בדיקה")} ·{" "}
                {proposal === "tasks"
                  ? t("Tasks", "משימות")
                  : proposal === "notes"
                    ? t("Note", "דף")
                    : t("Template", "תבנית")}
              </h2>
              <p dir="auto">{text}</p>
              <Button
                className="primary"
                onClick={() =>
                  run(
                    async () => {
                      if (crisis(text)) return fail("validation");
                      const lines = text
                        .trim()
                        .split("\n")
                        .map((s) => s.trim())
                        .filter(Boolean);
                      if (proposal === "tasks")
                        return client.addPlan(
                          uid,
                          lines.map((title, i) => ({ id: ids[i], title, dueAt: cal.at(day) }))
                        );
                      if (proposal === "notes")
                        return create(
                          "notes",
                          { title: lines[0], body: text, pageType: "plain" },
                          ids[0]
                        );
                      return create(
                        "templates",
                        { name: lines[0], body: text, periodType: "none" },
                        ids[0]
                      );
                    },
                    () => {
                      review("");
                      write("");
                    }
                  )
                }
              >
                {t("Accept and save", "אישור ושמירה")}
              </Button>
              <Button onClick={() => review("")}>{t("Cancel", "ביטול")}</Button>
            </section>
          )}
        </div>
      </div>{" "}
      <section className="coach-panel">
        <h2>{t("Coach intensity", "עוצמת האימון")}</h2>
        <Mascot pose={dial < 4 ? "leaning" : "steady"} />
        <Field
          label={`${t("Coach intensity", "עוצמת האימון")} · ${dial}`}
          type="range"
          min={0}
          max={10}
          value={dial}
          onChange={(e) => set(Number(e.target.value))}
        />
        <div className="line">
          <Button onClick={() => set(Math.max(0, dial - 2))}>
            {t("Bad day", "יום קשה")} · {dial} → {Math.max(0, dial - 2)}
          </Button>
          <Button
            onClick={() =>
              run(() =>
                settings
                  ? update("coach_settings", settings._id, { dial })
                  : create("coach_settings", { dial })
              )
            }
          >
            {t("Save dial", "שמירת העוצמה")}
          </Button>
        </div>
      </section>
    </div>
  );
}
export function Personal() {
  const { screen, rows, t, mock } = useFlow();
  const [id, set] = useState("");
  if (screen === "coach")
    return mock ? (
      <Coach />
    ) : (
      <p>
        {t(
          "Live replies and voice are off during the beta.",
          "מענה חי ושיחה קולית אינם זמינים בגרסת הבטא."
        )}
      </p>
    );
  if (screen === "nags") return <Nags />;
  if (screen !== "history") return <Memories />;
  const messages = rows.messages
    .filter((m) => m.conversationId === id)
    .sort((a, b) => a.createdAt - b.createdAt);
  return (
    <>
      <To screen="coach" />
      {!rows.conversations.length ? (
        <Empty />
      ) : (
        rows.conversations.map((c) => (
          <Button key={c._id} aria-pressed={id === c._id} onClick={() => set(c._id)}>
            <bdi>{c.title || t("Conversation", "שיחה")}</bdi>
          </Button>
        ))
      )}
      {id && !messages.length && <Empty />}
      {messages.map((m) => (
        <section key={m._id}>
          <small>
            {m.role === "user"
              ? t("You", "אתם")
              : m.role === "assistant"
                ? t("Coach", "אימון")
                : t("System", "מערכת")}
          </small>
          <p dir="auto">{m.content}</p>
        </section>
      ))}
    </>
  );
}
