// "Bring yourself in": three boxes, one list to look through, one press to save and one press to take it back.
import { type DragEvent, memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Area, Button, Field, Select, To, useFlow } from "@/components/flow/ui";
import { fail, uuid } from "../insforge/flow/contract";
import { words as dateWords } from "../time/words";
import { callSelf, type Import, type Mine } from "./client";
import { type Box, type Candidate, firstLines, importCalls, MAX_LINES, parts, reviewMemories, reviewSkills, reviewWords, type Source, untickOld, wordsAfter } from "./review";
import { MAX_WORDS_TOTAL } from "./split";
import { type Doc, FileError, readFile } from "./zip";

const BOXES: { box: Box; title: string; hint: string; label: string; example: string }[] = [
  { box: "memories", title: "Memories", hint: "Facts about you. An export from another assistant works too.", label: "Paste your memories", example: "- I have no calls before 11:00" },
  { box: "words", title: "My words and rules", hint: "One on each line. The coach always gets these.", label: "Paste your words and rules", example: "the cave = my quiet desk upstairs\nNever tell me to hurry" },
  { box: "skills", title: "Skills", hint: "Ways of working the coach may use as advice. A skill can never do something by itself.", label: "Paste one skill", example: "# Slow start\nBegin with one small thing." },
];
const EMPTY: Mine = { words: [], used: 0, limit: MAX_WORDS_TOTAL, imports: [], left: [] };
const number = (n: number) => n.toLocaleString("en");
const some = (n: number, one: string, more: string) => (n ? [`${number(n)} ${n === 1 ? one : more}`] : []);
const inside = (i: Pick<Import, "memories" | "words" | "skills">) =>
  [...some(i.memories, "memory", "memories"), ...some(i.words, "word or rule", "words and rules"), ...some(i.skills, "skill", "skills")].join(", ") || "nothing new";

const short = (text: string) => (text.length > 60 ? `${text.slice(0, 59).trimEnd()}…` : text);
/** What stays after an import was taken back. The words of an old chat are not a part of the import. */
const OLD_CHATS = "An old chat that repeats one of these lines may still turn up in search.";
const tooMany = (n: number) => `Undoing this would bring back ${number(n)} ${n === 1 ? "character" : "characters"} too many. Remove a word or a rule first.`;

/** Never a rule that is left out without a word. */
export function LeftOutNote({ mine: { left, words, used, limit } }: { mine: Mine }) {
  if (!left) return words.length ? <p role="alert">I couldn’t check your words just now, so the coach may answer without them. Reload to try again.</p> : null;
  const names = (why: "full" | "old") => left.filter((one) => one.why === why).map((one) => `“${short(one.text)}”`).join(", ");
  const [full, old] = [names("full"), names("old")];
  return (
    <>
      {full && (
        <p role="alert">
          Your words take {number(used)} of {number(limit)} characters, so the coach doesn’t get all of them. Left out: <bdi>{full}</bdi>. Remove some to make room.
        </p>
      )}
      {old && (
        <p role="alert">
          The coach doesn’t get <bdi>{old}</bdi>, because it repeats something you changed or forgot.
        </p>
      )}
    </>
  );
}

/** What the person already has here. It loads again after each save. */
function useMine() {
  const { rows } = useFlow();
  const [mine, set] = useState<Mine>(EMPTY);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!rows.memories) return;
    let live = true;
    callSelf<Mine>("mine").then(
      (out) => {
        if (!live) return;
        set(out);
        setFailed(false);
      },
      () => live && setFailed(true)
    );
    return () => {
      live = false;
    };
  }, [rows.memories]);
  return { mine, failed };
}

// The list can have 2,000 lines, so a tick draws its own line again and no other one.
const One = memo(function One({ item, day, change }: { item: Candidate; day: (iso: string) => string; change: (id: string) => void }) {
  return (
    <li>
      <label>
        <input type="checkbox" disabled={item.duplicate || !item.fits} checked={item.selected} onChange={() => change(item.id)} />
        <span>
          <bdi>{item.content}</bdi>
          {(item.note || item.day) && <small>{[item.day && `noted ${day(item.day)}`, item.note].filter(Boolean).join(" · ")}</small>}
        </span>
      </label>
    </li>
  );
});

type RowsProps = { list: Candidate[]; day: (iso: string) => string; change: (id: string) => void };
const same = (a: RowsProps, b: RowsProps) =>
  a.day === b.day && a.change === b.change && a.list.length === b.list.length && a.list.every((c, i) => c === b.list[i]);
const Part = memo(function Part({ list, day, change }: RowsProps) {
  return list.map((item) => <One key={item.id} item={item} day={day} change={change} />);
}, same);
const PART = 100;
/** The first lines are there at once, and the rest of a long list a moment later. */
function Rows({ list, day, change }: RowsProps) {
  const most = useDeferredValue(Number.POSITIVE_INFINITY, 2 * PART);
  const all = [];
  for (let at = 0; at < Math.min(list.length, most); at += PART)
    all.push(<Part key={at} list={list.slice(at, at + PART)} day={day} change={change} />);
  return <ul>{all}</ul>;
}

/** So many lines that are here already are one line of text, until the person asks for them. */
const MANY = 200;
function Lines({ list, day, change }: RowsProps) {
  const [open, setOpen] = useState(false);
  const here = list.filter((c) => c.here && c.note === "You already have this");
  if (here.length <= MANY) return <Rows list={list} day={day} change={change} />;
  return (
    <>
      <p>
        You already have {number(here.length)} of these lines. The ticked ones belong to this import too, so they stay when you undo an older one.
      </p>
      <Button aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Hide them" : "Show them"}
      </Button>
      {open && <Rows list={here} day={day} change={change} />}
      <Rows list={list.filter((c) => !c.here)} day={day} change={change} />
    </>
  );
}

export function BringIn() {
  const { rows, run, cal, memoryReview: review, setMemoryReview: show } = useFlow();
  const { mine, failed } = useMine();
  const [text, write] = useState<Record<Box, string>>({ memories: "", words: "", skills: "" });
  const [files, setFiles] = useState<Record<Box, Doc[]>>({ memories: [], words: [], skills: [] });
  const [source, setSource] = useState<Source>("other");
  const [problem, warn] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, finish] = useState<Import>();
  const pending = useRef<string>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const reviewing = review.length > 0;
  const day = useMemo(() => dateWords(cal.timeZone).day, [cal.timeZone]);
  const toggle = useCallback((id: string) => show((all) => all.map((c) => (c.id === id ? { ...c, selected: !c.selected } : c))), [show]);
  // The list takes the place of the boxes, so the focus goes to it.
  useEffect(() => {
    if (reviewing) heading.current?.focus();
  }, [reviewing]);

  async function add(box: Box, chosen: File[]) {
    warn("");
    for (const file of chosen) {
      try {
        const pack = uuid();
        const docs = (await readFile(file)).map((doc) => ({ ...doc, pack }));
        setFiles((all) => ({ ...all, [box]: [...all[box], ...docs] }));
      } catch (error) {
        warn(`${file.name}: ${error instanceof FileError ? error.message : "This file can’t be read."}`);
      }
    }
  }
  const drop = (box: Box) => (event: DragEvent) => {
    const chosen = Array.from(event.dataTransfer.files);
    if (!chosen.length) return;
    event.preventDefault();
    void add(box, chosen);
  };
  async function look() {
    warn("");
    setBusy(true);
    finish(undefined);
    const all = (box: Box) => [text[box], ...files[box].map((doc) => doc.text)].join("\n\n");
    const pasted = text.skills.trim() ? [{ name: "", text: text.skills }] : [];
    const whole = [
      ...reviewWords(all("words"), source, mine.words),
      ...reviewSkills([...pasted, ...files.skills], source),
      ...reviewMemories(all("memories"), source, rows.memories),
    ];
    const { list: shown, more } = firstLines(whole);
    let list = shown;
    try {
      const facts = list.filter((c) => c.box === "memories");
      const back = new Set<string>();
      let at = 0;
      for (const lines of parts(facts.map((c) => c.content), MAX_LINES)) {
        const { old } = await callSelf<{ old: number[] }>("known", { lines });
        for (const i of old) back.add(facts[at + i].id);
        at += lines.length;
      }
      if (back.size) list = untickOld(list, back);
      if (!list.length) warn("There is nothing here to split yet. Paste some lines or choose a file.");
      else if (more) warn(`Only the first ${number(MAX_LINES)} new lines are shown. Save them, then bring in the same text or files again for the rest.`);
      show(list);
    } catch {
      warn("I couldn’t check your list just now. Nothing is lost. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }
  function clear() {
    show([]);
    write({ memories: "", words: "", skills: "" });
    setFiles({ memories: [], words: [], skills: [] });
    pending.current = undefined;
  }
  const kept = review.filter((c) => c.selected);
  const size = wordsAfter(mine.words, review);
  const full = size > mine.limit;
  const save = () =>
    run(async () => {
      // The same import again after a failure, so nothing is saved twice.
      pending.current ??= uuid();
      const id = pending.current;
      let last: Omit<Import, "createdAt"> = { id, memories: 0, words: 0, skills: 0 };
      for (const call of importCalls(id, review)) {
        const out = await callSelf<Omit<Import, "createdAt"> & { full?: boolean }>("import", call);
        if (out.full) {
          warn("Your words are full, so nothing was saved. Take some out and save again.");
          return fail("validation");
        }
        last = out;
      }
      clear();
      finish({ ...last, createdAt: Date.now() });
    });
  async function undo(id: string) {
    try {
      const { over } = await callSelf<{ over?: number }>("undo", { id });
      // Not a failure of the screen: nothing changed, and this one line says what helps.
      if (over) return warn(tooMany(over));
      run(async () => {
        warn("");
        if (pending.current === id) pending.current = undefined;
        finish(undefined);
      });
    } catch (error) {
      run(async () => {
        throw error;
      });
    }
  }

  return (
    <div className="self-in">
      <To screen="memory" />
      {problem && <p role="alert">{problem}</p>}
      {done && (
        <section className="self-done">
          <output>Saved {inside(done)}. The coach can use them now.</output>
          <div className="line">
            <To screen="today" className="primary">Plan my day</To>
            <Button onClick={() => undo(done.id)}>Undo this import</Button>
          </div>
          <small>{OLD_CHATS}</small>
        </section>
      )}
      {!reviewing ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void look();
          }}
        >
          <p className="quiet">Paste, or drop .md, .txt or .zip files. You see every line before anything is saved.</p>
          {BOXES.map(({ box, title, hint, label, example }) => (
            <section key={box} className="self-box" aria-label={title} onDragOver={(e) => e.preventDefault()} onDrop={drop(box)}>
              <h2>{title}</h2>
              <p className="quiet">{hint}</p>
              <Area
                label={label}
                name={box === "memories" ? "sourceText" : box}
                rows={4}
                placeholder={example}
                value={text[box]}
                onChange={(e) => write({ ...text, [box]: e.target.value })}
              />
              <Field
                type="file"
                multiple
                accept=".md,.txt,.zip"
                label={`Or choose files for ${title.toLowerCase()}`}
                onChange={(e) => {
                  const chosen = Array.from(e.target.files ?? []);
                  e.target.value = "";
                  void add(box, chosen);
                }}
              />
              {files[box].length > 0 && (
                <p className="self-files">
                  {files[box].length === 1 ? "1 file is ready" : `${files[box].length} files are ready`}{" "}
                  <Button onClick={() => setFiles({ ...files, [box]: [] })}>Take out</Button>
                </p>
              )}
              {box === "words" && (
                <small>
                  {number(mine.used)} of {number(mine.limit)} characters used{mine.used >= mine.limit ? ". It is full." : ""}
                </small>
              )}
            </section>
          ))}
          <Select
            label="Where are the memories from?"
            name="source"
            value={source}
            onChange={(e) => setSource(e.target.value as Source)}
            items={{ other: "Other", chatgpt: "ChatGPT", claude: "Claude", grok: "Grok" }}
          />
          <Button className="primary" type="submit" disabled={busy}>
            {busy ? "Making the list…" : "Show me the list"}
          </Button>
        </form>
      ) : (
        <section className="self-list">
          <h2 ref={heading} tabIndex={-1}>
            Keep what is right
          </h2>
          <p className="quiet">Nothing is saved yet. Untick what you don’t want.</p>
          {review.some((c) => c.word) && (
            <p role={full ? "alert" : undefined}>
              Your words would take {number(size)} of {number(mine.limit)} characters.
              {full && " That is full. Untick some, or remove old ones first."}
            </p>
          )}
          <div className="line">
            <Button className="primary" disabled={!kept.length || full} onClick={save}>
              Save {number(kept.length)}
            </Button>
            <Button
              onClick={() => {
                warn("");
                show([]);
              }}
            >
              Back
            </Button>
            <Button
              onClick={() => {
                warn("");
                clear();
              }}
            >
              Discard
            </Button>
          </div>
          {BOXES.map(({ box, title }) => {
            const list = review.filter((c) => c.box === box);
            const on = list.filter((c) => c.selected).length;
            return (
              list.length > 0 && (
                <details key={box} open>
                  <summary>
                    {title} · {number(on)} of {number(list.length)}
                  </summary>
                  <Button onClick={() => show(review.map((c) => (c.box === box ? { ...c, selected: !on && c.fits && !c.duplicate } : c)))}>
                    {on ? "Untick all" : "Tick all"}
                  </Button>
                  <Lines list={list} day={day} change={toggle} />
                </details>
              )
            );
          })}
        </section>
      )}
      {failed && <p role="alert">Your words and earlier imports didn’t load. Reload to see them.</p>}
      <LeftOutNote mine={mine} />
      {mine.words.length > 0 && (
        <details className="self-words">
          <summary>
            My words and rules now · {number(mine.used)} of {number(mine.limit)} characters
          </summary>
          <ul>
            {mine.words.map(({ id, word, meaning }) => (
              <li key={id}>
                <span dir="auto">{word === null ? meaning : <><b>{word}</b> = {meaning}</>}</span>
                <Button aria-label={`Remove ${word ?? meaning}`} onClick={() => run(() => callSelf("remove_word", { id }))}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {mine.imports.length > 0 && (
        <details className="self-imports">
          <summary>Earlier imports</summary>
          <p className="quiet">Undo takes back only what that import brought. Lines you changed since then stay. {OLD_CHATS}</p>
          <ul>
            {mine.imports.map((item) => (
              <li key={item.id}>
                <span>
                  {dateWords(cal.timeZone).when(item.createdAt)}: {inside(item)}
                </span>
                <Button onClick={() => undo(item.id)}>Undo</Button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
