"use client";
import { Fragment, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Area, Button, Field, useFlow } from "@/components/flow/ui";
import { HelpDoor } from "@/components/coach-crisis/HelpDoor";
import { Drafts, openDrafts } from "@/components/flow/Pages";
import { Help, useHelpGate, type Warning } from "@/components/coach-crisis/Help";
import {
  describe,
  explain,
  profileNote,
  profileTitle,
  savedStyle,
  type StyleEngine,
} from "@/lib/parts/style/tools";
import { Compare, type Passage } from "./Selection";

// Use the verified account's existing tab store. Practice stays in memory.
// Unedited suggestions follow the source. An explicit edit (including "") takes priority.
function useDraft(key: string, fallback = "", scope = "tempo:coach:style") {
  const drafts = useContext(Drafts)!;
  const [, refresh] = useState(0);
  const value = drafts.pages.get(scope)?.fields?.[key];
  function write(next?: string) {
    refresh((revision) => revision + 1);
    const fields = { ...drafts.pages.get(scope)?.fields };
    if (next === undefined) delete fields[key];
    else fields[key] = next;
    if (Object.keys(fields).length)
      drafts.pages.set(scope, {
        title: "",
        body: "",
        inline: "",
        base: { title: "", body: "" },
        fields,
      });
    else drafts.pages.delete(scope);
    drafts.flush();
  }
  return [value ?? fallback, write, value !== undefined] as const;
}

function Safety({ warning, close }: { warning: Warning | null; close: () => void }) {
  const reveal = useCallback((node: HTMLDivElement | null) => {
    if (!node?.parentElement) return;
    // A file picker or a warning can change the layout while the caret stays put.
    const observer = new ResizeObserver(() => {
      if (node.previousElementSibling?.contains(document.activeElement))
        node.scrollIntoView({ block: "nearest", behavior: "instant" });
    });
    observer.observe(node.parentElement);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="style-help" ref={reveal}>
      {warning ? (
        <Help typing hint={warning.hint} close={warning.hint ? close : undefined} />
      ) : (
        <HelpDoor />
      )}
    </div>
  );
}

// Reserve the same row below each field. Moving focus never shifts the form,
// and the one active help control cannot cover a word or a button.
function useSafety(warning: Warning | null, close: () => void) {
  const [active, focus] = useState(0);
  return {
    focus,
    slot(index: number) {
      return active === index ? (
        <Safety warning={warning} close={close} />
      ) : (
        <div className="style-space" />
      );
    },
  };
}

function Writer({ style }: { style: string }) {
  const [text, edit] = useDraft("words");
  const [undo, remember, canUndo] = useDraft("original");
  const [part, mark] = useState<Passage>();
  const range = useRef([0, 0]);
  const gate = useHelpGate();
  const warning = gate.read(text, [], text);
  const selectionGate = useHelpGate();
  return (
    <>
      <Area
        label="Your words"
        value={text}
        readOnly={!!part}
        onChange={(e) => {
          edit(e.target.value);
          range.current = [0, 0];
          remember(undefined);
        }}
        onSelect={(e) => {
          const { selectionStart: start, selectionEnd: end } = e.currentTarget;
          if (!part) range.current = [start, end];
        }}
      />
      {!part && <Safety warning={warning} close={() => gate.close(warning)} />}
      {!warning &&
        (part ? (
          <Compare
            sourceGate={part.text === text ? gate : selectionGate}
            passage={part}
            style={style}
            done={() => mark(undefined)}
          />
        ) : (
          <>
            <p>Mark a few words or use the whole text. Your draft stays in this tab.</p>
            <div className="style-line">
              <Button
                className="primary"
                disabledReason="Write a few words first."
                disabled={!text.trim()}
                onClick={() => {
                  const [a, b] = range.current;
                  const [start, end] = a < b && b <= text.length ? [a, b] : [0, text.length];
                  mark({
                    text: text.slice(start, end),
                    context: text,
                    replace: (next) => {
                      remember(text);
                      edit(text.slice(0, start) + next + text.slice(end));
                      range.current = [0, 0];
                      return true;
                    },
                  });
                }}
              >
                Compare wording
              </Button>
              {canUndo && (
                <Button
                  onClick={() => {
                    edit(undo);
                    remember(undefined);
                  }}
                >
                  Undo wording
                </Button>
              )}
            </div>
          </>
        ))}
    </>
  );
}

function Profile({ saved, id }: { saved: string; id?: string }) {
  const { create, update, remove, run } = useFlow();
  const [first, setFirst] = useDraft("first");
  const [second, setSecond] = useDraft("second");
  const [third, setThird] = useDraft("third");
  const examples = [first, second, third];
  const [style, edit] = useDraft("description", saved);
  const [before, keep, canRestore] = useDraft("before");
  const gate = useHelpGate();
  const warning = gate.read([...examples, style].join("\n"));
  const help = useSafety(warning, () => gate.close(warning));
  const samples = examples.map((s) => s.trim()).filter(Boolean);
  return (
    <>
      <p>Choose two or three things you wrote. Only the description goes into your Pages.</p>
      {examples.map((s, i) => (
        <Fragment key={i}>
          <Area
            onFocus={() => help.focus(i)}
            rows={2}
            label={"Example " + (i + 1) + (i === 2 ? " (optional)" : "")}
            value={s}
            onChange={(e) => [setFirst, setSecond, setThird][i](e.target.value)}
          />
          {help.slot(i)}
        </Fragment>
      ))}
      {!warning && samples.length >= 2 && (
        <Button
          onClick={() => {
            keep(style);
            edit(describe(samples));
          }}
        >
          Describe my style
        </Button>
      )}
      <Area
        label="Style description"
        onFocus={() => help.focus(3)}
        value={style}
        onChange={(e) => {
          edit(e.target.value);
          keep();
        }}
      />
      {help.slot(3)}
      <p>Try short, plain, direct, kind, formal or exclamation marks.</p>
      {id && <p>This edits the page “{profileTitle}”. Deleting your style removes that page.</p>}
      {!warning && (
        <div className="style-line">
          {canRestore && (
            <Button
              onClick={() => {
                edit(before);
                keep(undefined);
              }}
            >
              Undo description
            </Button>
          )}
          {style.trim() && style !== saved && (
            <Button
              className="primary"
              onClick={() =>
                run(() =>
                  id
                    ? update("notes", id, { body: profileNote(style).body })
                    : create("notes", profileNote(style)),
                )
              }
            >
              Save my style
            </Button>
          )}
          {id && (
            <Button
              onClick={() =>
                run(
                  () => remove("notes", id),
                  () => {
                    if (style === saved) edit();
                  },
                )
              }
            >
              Delete my style
            </Button>
          )}
        </div>
      )}
    </>
  );
}

type Reader = new () => {
  detect: (picture: ImageBitmap) => Promise<{ rawValue: string }[]>;
};
async function readFile(file: File, engine: Pick<StyleEngine, "readPhoto">) {
  if (file.size > 8 * 1024 * 1024) throw Error();
  if (file.type === "text/plain" || /\.txt$/i.test(file.name)) return file.text();
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw Error();
  return engine.readPhoto(file);
}
async function readPhoto(file: File) {
  const detector = (window as Window & { TextDetector?: Reader }).TextDetector;

  const picture = await createImageBitmap(file);
  try {
    if (detector) {
      const rows = await new detector().detect(picture).catch(() => []);
      const words = rows.map((row) => row.rawValue).join("\n");
      if (words.trim()) return words;
    }
    return (await import("@/lib/parts/style/print")).printedText(picture);
  } finally {
    picture.close();
  }
}

// Keep a small correction with its original draft. Compare against the original
// so replacing a letter one keystroke at a time cannot carry its task forward.
function smallEdit(original: string, next: string) {
  if (original === next) return true;
  if (original.match(/\d+/g)?.join() !== next.match(/\d+/g)?.join()) return false;
  const length = Math.max(original.length, next.length);
  const limit = Math.min(12, Math.floor(length / 4));
  if (Math.abs(original.length - next.length) > limit) return false;
  let start = 0;
  while (original[start] === next[start]) start++;
  let end = 0;
  while (
    end + start < Math.min(original.length, next.length) &&
    original.at(-1 - end) === next.at(-1 - end)
  ) end++;
  return length - start - end <= limit;
}

const letterPrefix = "tempo:coach:style:letter:";
function useAnswer(text: string) {
  const result = explain(text);
  const [original, remember] = useDraft("answerSource");
  const source = text.trim();
  const drafts = useContext(Drafts);
  const key =
    drafts?.pages.has(letterPrefix + source) || !smallEdit(original, source) ? source : original;
  const scope = letterPrefix + key;
  const [title, name, named] = useDraft("taskTitle", result.action?.quote ?? "", scope);
  const [date, when] = useDraft("date", result.day, scope);
  const [reply, edit, edited] = useDraft("reply", result.reply, scope);
  const [task, created] = useDraft("taskId", "", scope);
  return {
    result,
    title,
    name,
    date,
    when,
    reply,
    edit,
    task,
    created,
    saved: text ? [] : [...(drafts?.pages.keys() ?? [])]
      .filter((id) => id.startsWith(letterPrefix))
      .map((id) => id.slice(letterPrefix.length)),
    suggested: !named && !edited,
    remember: () => remember(key),
    startNew: () => remember(),
  };
}

function Answer({
  answer,
  blocked,
  help,
}: {
  answer: ReturnType<typeof useAnswer>;
  blocked: boolean;
  help: ReturnType<typeof useSafety>;
}) {
  const { run, create, remove, cal } = useFlow();
  const { result, title, name, date, when, reply, edit, task, created } = answer;
  const [notice, tell] = useState("");
  return (
    <>
      <h2>In the letter</h2>
      <p>Check each line against the original. Only you can add a task.</p>
      {result.health && <p>For health questions, ask your doctor or pharmacist.</p>}
      {result.law && <p>For legal questions, ask a lawyer or legal aid service.</p>}
      <dl>
        {result.fields.map(([label, entry]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {entry ? (
                <>
                  {result.summaries[label] && result.summaries[label] !== entry.quote && (
                    <p dir="auto">{result.summaries[label]}</p>
                  )}
                  <span>Line {entry.line}</span> <bdi>{entry.quote}</bdi>
                </>
              ) : label === "What is unclear" ? (
                "Check the names, dates and any missing steps."
              ) : (
                "I could not find this in the letter."
              )}
            </dd>
          </div>
        ))}
      </dl>

      <form
        className="style-tools"
        onSubmit={(e) => {
          e.preventDefault();
          if (blocked || !title.trim() || title.length > 200 || task) return;
          let id: string;
          run(
            async () => {
              id = await create("tasks", {
                title: title.trim(),
                priority: "medium",
                status: "todo",
                ...(date ? cal.onlyDay(date) : {}),
              });
            },
            () => {
              created(id);
              help.focus(2);
            },
          );
        }}
      >
        {task ? (
          <div>
            <output>Task added.</output>{" "}
            <Button
              type="button"
              onClick={() =>
                run(
                  () => remove("tasks", task),
                  () => created(undefined),
                )
              }
            >
              Undo task
            </Button>
          </div>
        ) : (
          <>
            <Field
              name="title"
              label="Task"
              onFocus={() => help.focus(1)}
              value={title}
              required
              maxLength={200}
              onChange={(e) => name(e.target.value)}
            />
            {help.slot(1)}
            <Field
              label="Due date"
              onFocus={() => help.focus(3)}
              type="date"
              value={date}
              onChange={(e) => when(e.target.value)}
            />
            {help.slot(3)}
            {!blocked && (
              <Button
                type="submit"
                className="primary"
                disabledReason={
                  title.length > 200 ? "Shorten the task to 200 characters." : "Write a task first."
                }
                disabled={!title.trim() || title.length > 200}
              >
                Add task{date ? " with date" : ""}
              </Button>
            )}
          </>
        )}
      </form>

      <Area
        label="Draft answer"
        onFocus={() => help.focus(2)}
        value={reply}
        onChange={(e) => {
          edit(e.target.value);
          tell("");
        }}
      />
      {help.slot(2)}
      {!blocked && (
        <Button
          disabledReason="Write your answer first."
          disabled={!reply.trim()}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(reply);
              tell("Copied. Nothing was sent.");
            } catch {
              tell("Select the draft and copy it on your device.");
            }
          }}
        >
          Copy answer
        </Button>
      )}
      <output>{notice}</output>
    </>
  );
}

function Letter() {
  const [text, edit] = useDraft("letter");
  const [busy, wait] = useState(false);
  const [error, fail] = useState(false);
  const [shown, show] = useDraft("explained");
  const [photo, preview] = useState("");
  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo);
    },
    [photo],
  );
  const answer = useAnswer(text);
  const gate = useHelpGate();
  const replyGate = useHelpGate();
  const taskGate = useHelpGate();
  const source = gate.read(text);
  const reply = replyGate.read(answer.reply, [], answer.title);
  // Same goal and history check as HelpFirst, shared with the typing notice.
  const goal = taskGate.read("", [answer.title], answer.title);
  const warnings = [source, reply, goal];
  const warning = shown ? warnings.find((w) => w && !w.hint) ?? source ?? reply ?? goal : source;
  const help = useSafety(warning, close);
  function close() {
    if (source?.hint) gate.close(source);
    // A suggested task quotes the same line. Never dismiss hidden user edits.
    if (shown || answer.suggested) {
      if (reply?.hint) replyGate.close(reply);
      if (goal?.hint) taskGate.close(goal);
    }
  }
  return (
    <>
      <p>
        Paste a letter or open a text file. On supported devices you can also use a photo. The file
        stays on this device.
      </p>
      {answer.saved.length > 0 && !busy && (
        <details>
          <summary>Previous letters in this tab</summary>
          {answer.saved.map((letter) => (
            <Button key={letter} onClick={() => edit(letter)}>
              {letter.slice(0, 80)}
            </Button>
          ))}
        </details>
      )}
      {!text && (
        <label>
          Open a photo or text file
          <input
            type="file"
            accept=".txt,image/png,image/jpeg,image/webp"
            disabled={busy}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              e.target.value = "";
              wait(true);
              fail(false);
              preview(
                file.size <= 8 * 1024 * 1024 && /^image\/(jpeg|png|webp)$/.test(file.type)
                  ? URL.createObjectURL(file)
                  : "",
              );
              try {
                const words = await readFile(file, { readPhoto });
                if (!words.trim() || words.length > 40000) throw Error();
                edit(words);
              } catch {
                fail(true);
              } finally {
                wait(false);
              }
            }}
          />
        </label>
      )}
      {photo && (
        <>
          <p>Check every word, number and date against the photo. The reader can make mistakes.</p>
          <img
            className="style-photo"
            alt="Your letter. Check the words below against this photo."
            src={photo}
          />
          <Button onClick={() => preview("")}>Remove photo</Button>
        </>
      )}
      {busy && <output>Reading on this device…</output>}
      {error && !text && (
        <p role="alert">
          {photo
            ? "This device could not read the photo. Copy the words from it or type them below."
            : "I could not read that file. Try a small text file or paste the words below."}
        </p>
      )}
      <Area
        label="Letter text"
        onFocus={() => help.focus(0)}
        rows={6}
        disabled={busy}
        value={text}
        onChange={(e) => {
          const next = e.target.value;
          const input = e.nativeEvent as InputEvent;
          if (!next.trim() || (input.inputType === "insertFromPaste" && input.data === next))
            answer.startNew();
          edit(next);
          show();
        }}
      />
      {help.slot(0)}
      {shown && !source ? (
        <Answer help={help} answer={answer} blocked={!!warning} />
      ) : (
        !warning && (
          <Button
            className="primary"
            disabledReason={busy ? "Reading the file…" : "Add the letter first."}
            disabled={!text.trim() || busy}
            onClick={() => {
              answer.remember();
              show("yes");
            }}
          >
            Explain the letter
          </Button>
        )
      )}
    </>
  );
}

const tabs = ["Say it better", "My own style", "Explain this letter"];
export default function Style() {
  const account = useContext(Drafts);
  const [practice] = useState(() => openDrafts(null));
  return (
    <Drafts.Provider value={account ?? practice}>
      <Tools />
    </Drafts.Provider>
  );
}

function Tools() {
  const { rows, failure, reload } = useFlow();
  const [tab, go] = useState(0);
  const profile = savedStyle(rows.notes);
  if (failure === "forbidden" || failure === "session")
    return <p role="alert">You need access to this workspace.</p>;
  return (
    <section
      className="style-tools"
      onFocusCapture={(e) => {
        if (!e.target.matches("textarea,input")) return;
        const row = e.target.closest("label")?.nextElementSibling;
        if (row?.matches(".style-help,.style-space"))
          row.scrollIntoView({ block: "nearest", behavior: "instant" });
      }}
    >
      <nav className="style-line" aria-label="Writing tools">
        {tabs.map((label, i) => (
          <Button key={label} aria-pressed={tab === i} onClick={() => go(i)}>
            {label}
          </Button>
        ))}
      </nav>
      {failure && (
        <p role="alert">
          Could not save or load. Check your connection.{" "}
          {reload && <Button onClick={reload}>Try again</Button>}
        </p>
      )}
      <div hidden={tab !== 0}>
        <Writer style={profile?.description ?? ""} />
      </div>
      <div hidden={tab !== 1}>
        <Profile id={profile?.id} saved={profile?.description ?? ""} />
      </div>
      <div hidden={tab !== 2}>
        <Letter />
      </div>
    </section>
  );
}
