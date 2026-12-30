"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Button, Field } from "@/components/flow/ui";
import { Help, useHelpGate } from "@/components/coach-crisis/Help";
import { callFlow } from "@/lib/insforge/flow/operations";
import { reason } from "@/lib/insforge/flow/contract";
import {
  accept,
  line,
  lineWords,
  permits,
  suggestions,
  validBook,
  validReview,
  type Answers,
  type Book,
  type Line,
  type Loaded,
  type Review,
} from "@/lib/parts/skills/engine";
import { boundary, fixedHelp, guard, stepGate } from "@/lib/parts/skills/safety";
import type { Skill } from "@/lib/parts/skills/library";
import type { Proposal } from "@/lib/parts/skills/report";
import { Answer, Editor, Limit, PrivateReport, useClearAnswers, useSkillDraft } from "./PrivateInput";
import "./skills.css";

const reportOn = process.env.NEXT_PUBLIC_TEMPO_SKILLS_REPORT === "1";
function failure(error: unknown) {
  switch (reason(error)) {
    case "session":
    case "forbidden":
    case "approval":
      return "This space needs an approved account. Sign in again.";
    case "stale":
      return "Your choices changed in another tab. Reload before saving.";
    default:
      return "I couldn’t reach your skills. Please try again.";
  }
}
function focus(node: HTMLHeadingElement | null) {
  node?.focus();
}
function Proof({ skill: s }: { skill: Skill }) {
  return (
    <>
      <p>
        {s.kind} · {s.minutes} min
      </p>
      <p>Written with sources, not yet checked by a professional.</p>
      <details>
        <summary>Evidence · {s.evidence}</summary>
        <p>{s.level}</p>
        {!/medicin|dose/i.test(s.evidence_note) && <p>{s.evidence_note}</p>}
        {s.sources.map((src) => (
          <a key={src.id} href={src.url} target="_blank" rel="noreferrer">
            {src.title} · {new URL(src.url).hostname}
          </a>
        ))}
      </details>
    </>
  );
}
function Description({ l, skills }: { l: Line; skills: Skill[] }) {
  return (
    <div dir="auto">
      <p>
        {l.kind} · {l.text}
      </p>
      {l.skill && (
        <>
          <p>Based on {skills.find((s) => s.id === l.skill)?.name}</p>
          {l.when && <p>When · {l.when}</p>}
          {l.steps.map((x) => (
            <p key={x}>{x}</p>
          ))}
          {l.never && <p>Never · {l.never}</p>}
        </>
      )}
      {l.date && (
        <p>
          {l.source} · {l.date}
        </p>
      )}
    </div>
  );
}
export default function Skills() {
  const [attempt, retry] = useState(0);
  const [stop, end] = useState("");
  const gate = useHelpGate();
  if (stop === fixedHelp)
    return <section className="practiceSession"><Help close={() => end("")} /></section>;
  return (
    <section className="practiceSession"
      onInputCapture={(e) => {
        const el = e.target;
        // Answer checks its own text and voice together, including ambiguous drafts.
        if (el instanceof HTMLInputElement && el.type !== "file") {
          const reason = gate.read(el.value) ? fixedHelp : boundary(el.value);
          end(reason === fixedHelp ? fixedHelp : "");
        }
      }}
    >
      <Space notice={stop} key={attempt} stop={end} reload={() => retry((n) => n + 1)} />
    </section>
  );
}
type EditDraft = { items: Proposal[]; index: number; version: number };
type Page =
  | "home"
  | "find"
  | "list"
  | "intro"
  | "practice"
  | "done"
  | "length"
  | "questions"
  | "review"
  | "report"
  | "saved"
  | "owner"
  | "quick";
function Space({ notice, stop, reload }: { notice: string; stop: (s: string) => void; reload: () => void }) {
  const [data, load] = useState<Loaded>();
  const [error, warn] = useState("");
  const [busy, lock] = useState(false);
  const [undo, remember] = useState<Book>();
  const [page, go] = useState<Page>("home");
  const [practice, start] = useState<{ s: Skill; mine?: Line; why: string }>();
  const [past, answer] = useState<string[]>([]);
  const clearAnswers = useClearAnswers();
  const [talk, setTalk] = useSkillDraft<{ answers: Answers; count: number; at: number } | undefined>("talk", undefined);
  const [edits, keep] = useSkillDraft<EditDraft[] | null>("edits", null);
  const [activeEdit, selectEdit] = useState(-1);
  const [pending, review] = useState<Proposal[]>([]);
  const [original, edit] = useState(-1);
  const [changing, change] = useState(false);
  const [note, say] = useState("");
  const [record, update] = useSkillDraft<Record<string, Review> | null>("reviewers", null);
  function clearReviewer(id: string) {
    const next = { ...record };
    delete next[id];
    update(Object.keys(next).length ? next : null);
  }
  const [quiet, silence] = useState(false);
  const hasReport = pending.some((p) => p.page);
  useEffect(() => {
    let live = true;
    callFlow<Loaded>("coach", "skills.read").then(
      (result) => {
        if (!live) return;
        load(result);
      },
      (e) => {
        if (live) warn(failure(e));
      }
    );
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!hasReport) return;
    const timer = setTimeout(
      () => {
        review([]);
        go("home");
        say("The report suggestions have expired.");
      },
      24 * 60 * 60 * 1000
    );
    return () => clearTimeout(timer);
  }, [hasReport]);
  if (!data)
    return error ? (
      <div role="alert">
        {error}
        <Button onClick={reload}>Try again</Button>
      </div>
    ) : (
      <output>Opening your skills…</output>
    );
  const { book, version, skills, owner, questions, reviews } = data;
  const list = skills.filter((s) => permits(book, s));
  const settings = book.lines.filter((l) => l.kind === "Setting").map((l) => l.text);
  const current = pending[0];
  const l = current?.line;
  function reset() {
    stop("");
    answer([]);
    review([]);
    edit(-1);
    change(false);
    start(undefined);
    say("");
    warn("");
    go("home");
  }
  async function save(
    next: Book,
    after: () => void,
    message = "Saved.",
    undoing = false,
    reviewData?: Record<string, Review>
  ) {
    if (busy) return;
    const reason = guard(next.lines.flatMap(lineWords));
    if (reason) return stop(reason);
    if (
      !validBook(
        next,
        skills.map((s) => s.id)
      )
    )
      return warn("Check the words and the space left. Use plain lines of at most 300 characters.");
    warn("");
    lock(true);
    try {
      const result = await callFlow<Loaded>(
        "coach",
        reviewData ? "skills.review" : "skills.save",
        reviewData ? { version, reviews: reviewData } : { version, book: next }
      );
      load(result);
      remember(undoing || reviewData ? undefined : book);
      after();
      say(message);
    } catch (e) {
      warn(failure(e));
    } finally {
      lock(false);
    }
  }
  function launch(s: Skill, why: string, mine?: Line) {
    const reason = guard([why, s.name, s.intro, s.when, ...(mine ? lineWords(mine) : [])]);
    if (reason) return stop(reason);
    if (!permits(book, s, mine)) return say("This is on your never list.");
    start({ s, mine, why });
    answer([]);
    say("");
    go("intro");
  }
  function propose(items: Proposal[], index = -1, editing = false) {
    const reason = guard(items.flatMap((p) => lineWords(p.line)));
    if (reason) return stop(reason);
    if (!items.length) {
      go("home");
      say("Nothing to save. You can try a skill instead.");
      return;
    }
    selectEdit(-1);
    review(items);
    edit(index);
    change(editing);
    say("");
    go("review");
  }
  function advance() {
    if (edits && activeEdit >= 0) {
      const remaining = edits.filter((_, i) => i !== activeEdit);
      keep(remaining.length ? remaining : null);
      selectEdit(-1);
    }
    change(false);
    edit(-1);
    warn("");
    review(pending.slice(1));
    if (pending.length === 1) {
      go("saved");
      if (current.page)
        say(
          "The report copy and unapproved lines are gone from this view. Only saved choices remain."
        );
    }
  }
  function revise(value: Line) {
    const items = [{ ...current, line: value }, ...pending.slice(1)];
    review(items);
    if (!hasReport) {
      const next = [...(edits ?? [])];
      const slot = activeEdit < 0 ? next.length : activeEdit;
      next[slot] = { items, index: original, version };
      selectEdit(slot);
      keep(next);
    }
  }
  function exportMine() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(book.lines, null, 2)], { type: "application/json" })
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "my-practices.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const action = (title: string, fn: () => void, lit = false) => (
    <Button className={lit ? "primary" : undefined} onClick={fn}>
      {title}
    </Button>
  );
  let title = "Coaching skills";
  let content: ReactNode;
  const read = settings.includes("Read questions aloud automatically");
  const listButtons = list.map((s) => (
    <Button key={s.id} onClick={() => launch(s, "You chose this skill.")}>
      {s.name}
    </Button>
  ));
  switch (page) {
    case "home": {
      const mine = book.lines.find(
        (x) => x.kind === "Skill" && list.some((s) => s.id === x.skill && permits(book, s, x))
      );
      const match = list.find((s) => s.id === mine?.skill);
      content = (
        <>
          <p>Self-help and coaching, not treatment.</p>
          <p>Written with sources, not yet checked by a professional.</p>
          {talk && action("Resume my questions", () => go("questions"), true)}
          {edits?.map((draft, i) => (
            <Button key={i} onClick={() => {
              selectEdit(i);
              review(draft.items);
              edit(draft.version === version ? draft.index : -1);
              change(true);
              go("review");
              if (draft.version !== version) say("Your choices changed. This will be a new line.");
            }}>
              {edits.length === 1 ? "Resume my edit" : `Resume my edit ${i + 1}`}
            </Button>
          ))}
          {quiet ? (
            action("Show choices", () => silence(false))
          ) : (
            <>
              {!talk &&
                mine &&
                match &&
                action(
                  "Try " + mine.text,
                  () => launch(match, "It fits the support you chose.", mine),
                  true
                )}
              {action("Find a skill", () => go("find"), !talk && !match)}
              {action("Browse skills", () => go("list"))}
              {!talk && action("My assessment", () => go("length"))}
              {reportOn && action("Read my report", () => go("report"))}
              {action("My choices", () => go("saved"))}
              {settings.includes("Offer quiet for today") &&
                action("Leave me alone today", () => silence(true))}
              {owner && action("Professional reviews", () => go("owner"))}
            </>
          )}
        </>
      );
      break;
    }
    case "find": {
      title = "What gets in the way first?";
      const q = questions[0];
      content = (
        <Answer
          scope="find"
          prompt={q.prompt}
          stop={stop}
          q={q}
          read={read}
          submit={(words) => {
            const item = suggestions({ 1: words }, 6, skills, book).find((x) => x.skill);
            const s = list.find((x) => x.id === item?.skill);
            if (s) launch(s, "You picked “" + words.join(" · ") + "”.");
            else {
              say("Choose a skill that fits you.");
              go("list");
            }
          }}
        />
      );
      break;
    }
    case "list":
      title = "Choose a skill";
      content = (
        <>
          {list.length ? listButtons : <p>All skills are hidden.</p>}
          {action("My choices", () => go("saved"))}
        </>
      );
      break;
    case "intro":
    case "practice":
    case "quick":
    case "done": {
      if (!practice) break;
      const { s, mine, why } = practice;
      title = mine?.text ?? s.name;
      const step = past.length;
      const prompt = s.questions[step];
      const alternate = (
        <div className="line">
          {action("Choose another", () => {
            answer([]);
            start(undefined);
            go("list");
          })}
          {action("Never this one", () =>
            save(
              { ...book, hidden: [...book.hidden, s.id] },
              () => {
                reset();
                go("list");
              },
              "Hidden from practice."
            )
          )}
        </div>
      );
      const finish = () => {
        clearAnswers(`practice:${s.id}:`);
        answer([]);
        go("done");
      };
      if (page === "intro")
        content = (
          <>
            <p>
              {why} {s.when}
            </p>
            <p>{s.intro}</p>
            {!/medicin|dose/i.test(s.when_not) && (
              <p>When to skip · {s.when_not}</p>
            )}
            {/medicin|dose/i.test(s.when_not) && <p>Skip this for health or safety decisions. Ask a qualified person.</p>}
            {mine && <Description l={mine} skills={skills} />}
            <Proof skill={s} />
            {action(
              "Begin",
              () => {
                const r = boundary(s.questions[0]);
                if (r) stop(r);
                else go("practice");
              },
              true
            )}
            {s.id !== "emotional-overwhelm" &&
              action("Two-minute version", () => {
                const r = boundary(s.quick);
                if (r) stop(r);
                else go("quick");
              })}
            {alternate}
          </>
        );
      if (page === "quick")
        content = (
          <>
            <p>{s.quick}</p>
            {action("Done", finish, true)}
            {alternate}
          </>
        );
      if (page === "practice")
        content = (
          <>
            {mine?.steps[step] && <p dir="auto">{mine.steps[step]}</p>}
            <Answer
              scope={`practice:${s.id}:${step}`}
              key={step}
              prompt={prompt}
              stop={stop}
              read={read}
              submit={(words) => {
                const value = words.join(" ");
                const reason = stepGate(s, step, value, past);
                if (reason) return stop(reason);
                if (step + 1 === s.questions.length) return finish();
                const reply = boundary(s.questions[step + 1]);
                if (reply) return stop(reply);
                answer([...past, value]);
              }}
            />
            {alternate}
          </>
        );
      if (page === "done") {
        title = "A place to pause";
        const tries = (book.unhelpful[s.id] ?? 0) + 1;
        content = (
          <>
            <p>Your practice words are gone.</p>
            {action("Done", reset, true)}
            {action("Save feedback · This didn’t help", () =>
              save(
                { ...book, unhelpful: { ...book.unhelpful, [s.id]: tries } },
                reset,
                tries === 3
                  ? "I’ll leave this one out. What would help instead? A person you trust may have ideas."
                  : "Thanks. You can choose another skill."
              )
            )}
          </>
        );
      }
      break;
    }
    case "length":
      title = "My assessment";
      content = (
        <>
          <p>A talk, not a test. No score or label. Only lines you say yes to are saved.</p>
          <p>Unfinished answers stay in this tab for up to two hours. You can pause and come back.</p>
          {[6, 15, 35].map((n, i) => (
            <Button
              key={n}
              className={i === 0 ? "primary" : undefined}
              onClick={() => {
                setTalk({ answers: {}, at: 0, count: n });
                go("questions");
              }}
            >
              {n} questions · about {[2, 6, 15][i]} min
            </Button>
          ))}
        </>
      );
      break;
    case "questions": {
      if (!talk) break;
      title = "Getting to know you";
      const { at, count, answers } = talk;
      const q = questions[at];
      content = (
        <>
          <Answer
            scope={`question:${q.id}`}
            key={q.id}
            q={q}
            prompt={q.prompt}
            read={read}
            stop={stop}
            submit={(words, privateWords) => {
              const reason = guard(words);
              if (reason) return stop(reason);
              const next = { ...answers, [q.id]: privateWords ?? words };
              if (at + 1 < count) setTalk({ at: at + 1, count, answers: next });
              else {
                clearAnswers("question:");
                setTalk(undefined);
                // Keep the entire answer during the talk, but never quote a limited line.
                const allowed: Answers = {};
                for (const [id, values] of Object.entries(next))
                  allowed[Number(id)] = values.filter((word) => !boundary(word));
                propose(suggestions(allowed, count, skills, book).map((line) => ({ line })));
              }
            }}
          />
          {action("You can stop here", reset)}
        </>
      );
      break;
    }
    case "report":
      title = "My private report";
      content = reportOn && <PrivateReport review={propose} stop={stop} />;
      break;
    case "review": {
      title = changing ? "Change this line" : "Does this fit?";
      const s = skills.find((x) => x.id === l.skill);
      const allowed = !s || permits(book, s, l);
      content = (
        <>
          {current.page && (
            <p>
              From page {current.page}. {current.old ? "Is this still true for you?" : ""}
            </p>
          )}
          {changing ? (
            <Editor
              line={l}
              skills={list}
              change={revise}
              finish={() => {
                const value = { ...l, steps: l.steps.filter((x) => x.trim()) };
                const reason = guard(lineWords(value));
                if (reason) return stop(reason);
                if (
                  !validBook(
                    accept(book, value, original),
                    skills.map((x) => x.id)
                  )
                )
                  return warn("Use a name and short, plain lines of up to 300 characters.");
                revise(value);
                warn("");
                change(false);
              }}
            />
          ) : (
            <>
              <Description l={l} skills={skills} />
              {s && <Proof skill={s} />}
              {!allowed && <p>This is on your never list. Pick another.</p>}
              {l.kind === "Setting" && (
                <p>This saves a preference for coaching. It leaves other app settings alone.</p>
              )}
              <div className="line">
                {allowed && action("Yes", () => save(accept(book, l, original), advance), true)}
                {action("Change", () => change(true))}
                {action("No", advance)}
              </div>
            </>
          )}
        </>
      );
      break;
    }
    case "saved":
      title = "My choices";
      content = (
        <>
          {!book.lines.length && <p>Nothing saved yet.</p>}
          {book.lines.map((item, i) => {
            const s = list.find((x) => x.id === item.skill);
            return (
              <section
                key={item.kind + item.date + item.text + item.skill}
                className="practiceRow"
                aria-label={item.text}
              >
                <Description l={item} skills={skills} />
                <div className="line">
                  {s &&
                    permits(book, s, item) &&
                    action("Try mine", () => launch(s, "You chose this support.", item))}
                  {action("Change", () => propose([{ line: item }], i, true))}
                  {action("Remove", () =>
                    save(
                      { ...book, lines: book.lines.filter((_, j) => i !== j) },
                      () => {},
                      "Removed."
                    )
                  )}
                </div>
              </section>
            );
          })}
          {!!list.length &&
            action("Write my own skill", () =>
              propose([{ line: line("Skill", "", list[0].id, "", "typed") }], -1, true)
            )}
          {!!book.lines.length && action("Export my skills", exportMine)}
          {skills
            .filter((s) => book.hidden.includes(s.id) || book.unhelpful[s.id])
            .map((s) => (
              <Button
                key={s.id}
                onClick={() => {
                  const rest = { ...book.unhelpful };
                  delete rest[s.id];
                  void save(
                    { ...book, unhelpful: rest, hidden: book.hidden.filter((x) => x !== s.id) },
                    () => {},
                    "Choice cleared."
                  );
                }}
              >
                {book.hidden.includes(s.id) || book.unhelpful[s.id] === 3
                  ? "Bring back "
                  : "Clear feedback · "}
                {s.name}
              </Button>
            ))}
        </>
      );
      break;
    case "owner":
      title = "Professional reviews";
      content = owner && (
        <>
          <p>Private review records. These do not publish an endorsement.</p>
          {skills.map((s) => {
            const r = record?.[s.id] ?? reviews[s.id] ?? { name: "", date: "" };
            return (
              <section key={s.id} aria-label={s.name} className="practiceRow">
                <h3>{s.name}</h3>
                <p>{reviews[s.id] ? "Review recorded" : "Not reviewed yet"}</p>
                <Field
                  label="Reviewer name"
                  autoComplete="off"
                  value={r.name}
                  onChange={(e) => update({ ...record, [s.id]: { ...r, name: e.target.value } })}
                />
                <Field
                  label="Date of review"
                  type="date"
                  value={r.date}
                  onChange={(e) => update({ ...record, [s.id]: { ...r, date: e.target.value } })}
                />
                {action("Save review", () => {
                  if (!validReview(r)) return warn("Enter a reviewer and a date up to today.");
                  void save(book, () => clearReviewer(s.id), "Review saved.", false, { ...reviews, [s.id]: r });
                })}
                {reviews[s.id] &&
                  action("Clear review", () => {
                    const remaining = { ...reviews };
                    delete remaining[s.id];
                    void save(book, () => clearReviewer(s.id), "Cleared.", false, remaining);
                  })}
              </section>
            );
          })}
        </>
      );
      break;
  }
  return (
    <section
      className="personalPractice practiceStack"
      aria-busy={busy}
      data-large={settings.includes("Bigger letters")}
      data-spaced={settings.includes("More space")}
    >
      <h2
        key={[page, past.length, talk?.at, pending.length, changing].join("-")}
        ref={focus}
        tabIndex={-1}
      >
        {title}
      </h2>
      {error && (
        <div role="alert">
          {error}
          <Button onClick={reload}>Reload choices</Button>
        </div>
      )}
      <output>{busy ? "Saving…" : note}</output>
      <div className="practiceStack" inert={busy}>
        {undo && action("Undo last save", () => save(undo, reset, "Undone.", true))}
        {content}
        {notice && <Limit text={notice} close={() => stop("")} />}
        {page !== "home" &&
          page !== "questions" &&
          page !== "done" &&
          action(["practice", "quick", "intro"].includes(page) ? "Stop" : "Back to skills", reset)}
      </div>
    </section>
  );
}
