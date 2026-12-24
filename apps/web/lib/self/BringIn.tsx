// "Bring yourself in": three boxes, one list to look through, one press to save and one press to take it back.
import { type DragEvent, useEffect, useRef, useState } from "react";
import { Area, Button, Field, Select, To, useFlow } from "@/components/flow/ui";
import { fail, uuid } from "../insforge/flow/contract";
import { words as dateWords } from "../time/words";
import { callSelf, type Import, type Mine } from "./client";
import { type Box, type Candidate, importCalls, MAX_LINES, parts, reviewMemories, reviewSkills, reviewWords, type Source, wordsAfter } from "./review";
import { MAX_WORDS_TOTAL } from "./split";
import { type Doc, FileError, readFile } from "./zip";

const BOXES: { box: Box; title: string; hint: string; label: string; example: string }[] = [
  { box: "memories", title: "Memories", hint: "Facts about you. An export from another assistant works too.", label: "Paste your memories", example: "- I have no calls before 11:00" },
  { box: "words", title: "My words and rules", hint: "One on each line. The coach always gets these.", label: "Paste your words and rules", example: "the cave = my quiet desk upstairs\nNever tell me to hurry" },
  { box: "skills", title: "Skills", hint: "Ways of working the coach may use as advice. A skill can never do something by itself.", label: "Paste one skill", example: "# Slow start\nBegin with one small thing." },
];
const EMPTY: Mine = { words: [], used: 0, limit: MAX_WORDS_TOTAL, imports: [] };
const number = (n: number) => n.toLocaleString("en");
const some = (n: number, one: string, more: string) => (n ? [`${number(n)} ${n === 1 ? one : more}`] : []);
const inside = (i: Pick<Import, "memories" | "words" | "skills">) =>
  [...some(i.memories, "memory", "memories"), ...some(i.words, "word or rule", "words and rules"), ...some(i.skills, "skill", "skills")].join(", ") || "nothing new";

/** What the person already has here. It loads again after each save. */
function useMine() {
  const { mock, rows } = useFlow();
  const [mine, set] = useState<Mine>(EMPTY);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (mock || !rows.memories) return;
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
  }, [mock, rows.memories]);
  return { mine, failed };
}

function One({ item, change }: { item: Candidate; change: () => void }) {
  const { cal } = useFlow();
  return (
    <li>
      <label>
        <input type="checkbox" disabled={item.duplicate || !item.fits} checked={item.selected} onChange={change} />
        <span>
          <bdi>{item.content}</bdi>
          {(item.note || item.day) && <small>{[item.day && `noted ${dateWords(cal.timeZone).day(item.day)}`, item.note].filter(Boolean).join(" · ")}</small>}
        </span>
      </label>
    </li>
  );
}

export function BringIn() {
  const { mock, rows, run, create, cal, memoryReview: review, setMemoryReview: show } = useFlow();
  const { mine, failed } = useMine();
  const [text, write] = useState<Record<Box, string>>({ memories: "", words: "", skills: "" });
  const [files, setFiles] = useState<Record<Box, Doc[]>>({ memories: [], words: [], skills: [] });
  const [source, setSource] = useState<Source>("other");
  const [problem, warn] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, finish] = useState<Import>();
  const pending = useRef<string>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const boxes = mock ? BOXES.slice(0, 1) : BOXES;
  const reviewing = review.length > 0;
  // The list takes the place of the boxes, so the focus goes to it.
  useEffect(() => {
    if (reviewing) heading.current?.focus();
  }, [reviewing]);

  async function add(box: Box, chosen: File[]) {
    warn("");
    for (const file of chosen) {
      try {
        const docs = await readFile(file);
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
    let list = [
      ...reviewMemories(all("memories"), source, rows.memories),
      ...reviewWords(all("words"), source, mine.words),
      ...reviewSkills([...pasted, ...files.skills], source),
    ];
    const cut = list.length > MAX_LINES;
    list = list.slice(0, MAX_LINES);
    try {
      if (!mock) {
        const facts = list.filter((c) => c.box === "memories");
        for (const part of parts(facts, 500)) {
          const { old } = await callSelf<{ old: number[] }>("known", { lines: part.map((c) => c.content) });
          const back = new Set(old.map((i) => part[i].id));
          list = list.map((c) => (back.has(c.id) && c.selected ? { ...c, selected: false, note: "you changed or forgot this before" } : c));
        }
      }
      if (!list.length) warn("There is nothing here to split yet. Paste some lines or choose a file.");
      else if (cut) warn(`This list stops at ${number(MAX_LINES)} lines. Bring in the rest after this.`);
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
      if (mock) {
        for (const { id, content, source: from } of kept)
          await create("memories", { content, source: from, sector: "general", salience: 1, decayRate: 0, lastAccessed: Date.now(), accessCount: 0, importedAt: Date.now() }, id);
        return clear();
      }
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
  const undo = (id: string) =>
    run(async () => {
      await callSelf("undo", { id });
      if (pending.current === id) pending.current = undefined;
      finish(undefined);
    });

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
          {boxes.map(({ box, title, hint, label, example }) => (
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
              {!mock && (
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
              )}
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
          {!mock && review.some((c) => c.word) && (
            <p role={full ? "alert" : undefined}>
              Your words would take {number(size)} of {number(mine.limit)} characters.
              {full && " That is full. Untick some, or remove old ones first."}
            </p>
          )}
          <div className="line">
            <Button className="primary" disabled={!kept.length || full} onClick={save}>
              Save {number(kept.length)}
            </Button>
            <Button onClick={() => show([])}>Back</Button>
            <Button onClick={clear}>Discard</Button>
          </div>
          {boxes.map(({ box, title }) => {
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
                  <ul>
                    {list.map((item) => (
                      <One key={item.id} item={item} change={() => show(review.map((c) => (c.id === item.id ? { ...c, selected: !c.selected } : c)))} />
                    ))}
                  </ul>
                </details>
              )
            );
          })}
        </section>
      )}
      {failed && <p role="alert">Your words and earlier imports didn’t load. Reload to see them.</p>}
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
          <p className="quiet">Undo takes back only what that import brought. Lines you changed since then stay.</p>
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
