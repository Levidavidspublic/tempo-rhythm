// "Bring yourself in": three boxes, one list to look through, one press to save and one press to take it back.
import { type DragEvent, memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Area, Button, Field, Select, To, useFlow } from "@/components/flow/ui";
import { reason, uuid } from "../insforge/flow/contract";
import { words as dateWords } from "../time/words";
import { callSelf, type Import, type Mine, until } from "./client";
import { type Box, type Candidate, checked, checkedAgain, firstLines, importCalls, MAX_LINES, reviewMemories, reviewSkills, reviewWords, type Source, tick, toSave, wordsAfter } from "./review";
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
  const asked = useRef(0);
  /** Only the newest question counts, so an older answer that comes late changes nothing. */
  const refresh = useCallback(async (send?: typeof fetch) => {
    const n = ++asked.current;
    const out = await callSelf<Mine>("mine", {}, send);
    if (n !== asked.current) return;
    set(out);
    setFailed(false);
  }, []);
  useEffect(() => {
    if (!rows.memories) return;
    let live = true;
    refresh().catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [rows.memories, refresh]);
  return { mine, failed, refresh };
}

/** A list that takes longer than this for one answer gives up. The words stay in their boxes. */
const PATIENCE = 30_000;
/** A save of one part that takes longer than this counts as "no answer". */
const SAVE_PATIENCE = 60_000;
/**
 * The import that the list on the screen belongs to, once Save was pressed. The list outlives this screen, so this does too.
 * unclear: a request went out and its answer is not known, so nobody can say yet which lines are saved.
 */
let current: { id: string; turn: number; unclear: boolean } | undefined;
type Saving = Omit<Import, "createdAt"> & { full?: boolean; changed: number; yours: number };
const lines = (n: number) => `${number(n)} ${n === 1 ? "line" : "lines"}`;

// The list can have 2,000 lines, so a tick draws its own line again and no other one.
const One = memo(function One({ item, day, change }: { item: Candidate; day: (iso: string) => string; change: (id: string) => void }) {
  return (
    <li>
      <label>
        <input type="checkbox" disabled={item.duplicate || item.saved || !item.fits} checked={item.selected} onChange={() => change(item.id)} />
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
  const known = (c: Candidate) => c.here && c.note === "You already have this";
  const here = list.filter(known);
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
      <Rows list={list.filter((c) => !known(c))} day={day} change={change} />
    </>
  );
}

export function BringIn() {
  const { rows, run, cal, memoryReview: review, setMemoryReview: show } = useFlow();
  const { mine, failed, refresh } = useMine();
  const [text, write] = useState<Record<Box, string>>({ memories: "", words: "", skills: "" });
  const [files, setFiles] = useState<Record<Box, Doc[]>>({ memories: [], words: [], skills: [] });
  const [source, setSource] = useState<Source>("other");
  const [problem, warn] = useState("");
  /** The list is being made. The words, the files and the source stay as they are until it is there. */
  const [busy, setBusy] = useState(false);
  const asking = useRef<AbortController>(undefined);
  const [reading, setReading] = useState(0);
  const [more, setMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [unclear, setUnclear] = useState(() => review.length > 0 && !!current?.unclear);
  const [done, finish] = useState<Import & { yours: number }>();
  const shown = useRef(true);
  const submit = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const reviewing = review.length > 0;
  const day = useMemo(() => dateWords(cal.timeZone).day, [cal.timeZone]);
  const toggle = useCallback((id: string) => show((all) => tick(all, id)), [show]);
  // The list takes the place of the boxes, so the focus goes to it.
  useEffect(() => {
    if (reviewing) heading.current?.focus();
  }, [reviewing]);

  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
      asking.current?.abort();
      asking.current = undefined;
    };
  }, []);

  async function add(box: Box, chosen: File[]) {
    if (asking.current) return;
    warn("");
    setReading((n) => n + 1);
    for (const file of chosen) {
      try {
        const pack = uuid();
        const docs = (await readFile(file)).map((doc) => ({ ...doc, pack }));
        setFiles((all) => ({ ...all, [box]: [...all[box], ...docs] }));
      } catch (error) {
        warn(`${file.name}: ${error instanceof FileError ? error.message : "This file can’t be read."}`);
      }
    }
    setReading((n) => n - 1);
  }
  const drop = (box: Box) => (event: DragEvent) => {
    const chosen = Array.from(event.dataTransfer.files);
    if (!chosen.length) return;
    event.preventDefault();
    void add(box, chosen);
  };
  async function look() {
    // Also for a second press before the screen has drawn the first one.
    if (asking.current || reading) return;
    const ask = new AbortController();
    asking.current = ask;
    warn("");
    setBusy(true);
    finish(undefined);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(() => ask.abort(), PATIENCE);
    };
    const all = (box: Box) => [text[box], ...files[box].map((doc) => doc.text)].join("\n\n");
    const pasted = text.skills.trim() ? [{ name: "", text: text.skills }] : [];
    const whole = [...reviewWords(all("words"), source), ...reviewSkills([...pasted, ...files.skills], source), ...reviewMemories(all("memories"), source)];
    try {
      wait();
      const [answered] = await Promise.all([
        checked(whole, (input) => {
          wait();
          return callSelf("check", input, until(ask.signal));
        }),
        // The count of the words belongs to the same moment as the list.
        refresh(until(ask.signal)),
      ]);
      if (asking.current !== ask) return;
      const { list, more: rest } = firstLines(answered);
      if (!list.length) warn("There is nothing here to split yet. Paste some lines or choose a file.");
      else if (rest) warn(`Only the first ${number(MAX_LINES)} new lines are shown. Save them, then press “Show me the list” again for the rest.`);
      setMore(rest > 0);
      current = undefined;
      setUnclear(false);
      show(list);
    } catch {
      if (asking.current !== ask) return;
      warn(ask.signal.aborted ? "This took too long, so I stopped. Your words are still here. Try again in a moment." : "I couldn’t check your list just now. Nothing is lost. Try again in a moment.");
    } finally {
      clearTimeout(timer);
      if (asking.current === ask) {
        asking.current = undefined;
        setBusy(false);
      }
    }
  }
  function cancel() {
    asking.current?.abort();
    asking.current = undefined;
    setBusy(false);
    // The button that was pressed is gone. The next one is this.
    setTimeout(() => submit.current?.focus());
  }
  /** Away from the list. What the text still has for a next list stays in its boxes. */
  function clear(keep = false) {
    show([]);
    if (!keep) {
      write({ memories: "", words: "", skills: "" });
      setFiles({ memories: [], words: [], skills: [] });
    }
    setMore(false);
    current = undefined;
    setUnclear(false);
  }
  /** Away from a list of which a part is saved already: that part is an import like any other. */
  function close(keep: boolean) {
    const made = current && mine.imports.find((one) => one.id === current?.id);
    warn("");
    clear(keep);
    finish(made && review.some((c) => c.saved) ? { ...made, yours: 0 } : undefined);
  }
  const kept = toSave(review);
  const arrived = review.filter((c) => c.saved).length;
  const size = wordsAfter(mine.words, review);
  const full = size > mine.limit;

  /** Asks the database what of this import is there, and locks it. The other lines show what is there now. */
  async function lookAgain(why: "unclear" | "changed" | "full") {
    const at = current;
    if (!at) return setUnclear(false);
    try {
      const patience = () => until(AbortSignal.timeout(PATIENCE));
      let undone = false;
      if (why === "unclear") {
        // First: no request that is still on its way can save anything after this answer.
        const out = await callSelf<{ turn?: number; undone?: boolean }>("settle", { id: at.id }, patience());
        undone = !!out.undone;
        at.turn = out.turn ?? 0;
      }
      const [list] = await Promise.all([checkedAgain(review, at.id, (input) => callSelf("check", input, patience())), refresh(patience())]);
      if (!shown.current) return;
      const saved = list.filter((c) => c.saved).length;
      const changed = list.filter((c, i) => review[i].selected && !c.selected).length;
      const left = list.length > saved;
      const other = `${lines(changed)} changed after you made this list, so I didn’t save ${changed === 1 ? "it" : "them"}. Look at what is there now and choose again.`;
      if (undone) current = undefined;
      else at.unclear = false;
      show(list);
      setUnclear(false);
      if (why === "full") warn(saved ? `Your words are full, so only ${lines(saved)} ${saved === 1 ? "was" : "were"} saved. Take some out and save again.` : "Your words are full, so nothing was saved. Take some out and save again.");
      else if (why === "changed") warn(`${other}${saved ? ` ${lines(saved)} ${saved === 1 ? "is" : "are"} saved.` : ""}`);
      else
        warn(
          [
            "No answer came, so I looked at what arrived.",
            saved ? `${lines(saved)} ${saved === 1 ? "is" : "are"} saved.` : "Nothing was saved.",
            changed ? other : left ? "The rest is still here. Choose, and save again." : "",
          ].filter(Boolean).join(" ")
        );
      // The other screens get what was saved.
      if (saved) run(async () => {});
    } catch (error) {
      at.unclear = true;
      if (!shown.current) return;
      setUnclear(true);
      if (locked(error)) return;
      warn("I can’t tell yet which lines are saved, because no answer came. Check again in a moment.");
    }
  }
  /** Signed out, or no access any more: the whole app says so. */
  function locked(error: unknown) {
    if (!["session", "approval", "forbidden"].includes(reason(error))) return false;
    run(async () => {
      throw error;
    });
    return true;
  }
  async function checkSaved() {
    setSaving(true);
    await lookAgain("unclear");
    if (shown.current) setSaving(false);
  }
  async function save() {
    if (saving || unclear) return;
    setSaving(true);
    warn("");
    current ??= { id: uuid(), turn: 0, unclear: false };
    const at = current;
    at.unclear = true;
    let last: Saving = { id: at.id, memories: 0, words: 0, skills: 0, changed: 0, yours: 0 };
    let changed = 0;
    let yours = 0;
    try {
      for (const call of importCalls(at.id, review, mine.words, at.turn)) {
        last = await callSelf<Saving>("import", call, until(AbortSignal.timeout(SAVE_PATIENCE)));
        if (last.full) break;
        changed += last.changed;
        yours += last.yours;
      }
      // Someone who left this screen finds the list again, and it asks first what was saved.
      if (!shown.current) return;
      at.unclear = false;
      if (last.full || changed) return await lookAgain(last.full ? "full" : "changed");
      if (more) warn("That was the first part. Press “Show me the list” again for the rest.");
      clear(more);
      finish({ ...last, yours, createdAt: Date.now() });
      run(async () => {});
    } catch (error) {
      if (!shown.current) return;
      setUnclear(true);
      if (!locked(error)) await lookAgain("unclear");
    } finally {
      if (shown.current) setSaving(false);
    }
  }
  async function undo(id: string) {
    try {
      const { over } = await callSelf<{ over?: number }>("undo", { id });
      // Not a failure of the screen: nothing changed, and this one line says what helps.
      if (over) return warn(tooMany(over));
      run(async () => {
        warn("");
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
          <output>
            Saved {inside(done)}.{done.yours > 0 && ` ${lines(done.yours)} ${done.yours === 1 ? "was" : "were"} yours already.`} The coach can use them now.
          </output>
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
                readOnly={busy}
                onChange={(e) => !asking.current && write({ ...text, [box]: e.target.value })}
              />
              <Field
                type="file"
                multiple
                accept=".md,.txt,.zip"
                disabled={busy}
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
                  <Button disabled={busy} onClick={() => !asking.current && setFiles({ ...files, [box]: [] })}>Take out</Button>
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
            disabled={busy}
            onChange={(e) => !asking.current && setSource(e.target.value as Source)}
            items={{ other: "Other", chatgpt: "ChatGPT", claude: "Claude", grok: "Grok" }}
          />
          <div className="line">
            <Button ref={submit} className="primary" type="submit" disabled={busy || reading > 0}>
              {busy ? "Making the list…" : reading ? "Reading your files…" : "Show me the list"}
            </Button>
            {busy && <Button onClick={cancel}>Cancel</Button>}
          </div>
        </form>
      ) : (
        <section className="self-list">
          <h2 ref={heading} tabIndex={-1}>
            Keep what is right
          </h2>
          <p className="quiet">
            {unclear
              ? "I don’t know yet which of these lines are saved."
              : arrived
                ? `${lines(arrived)} of this list ${arrived === 1 ? "is" : "are"} saved. Choose what to do with the others.`
                : "Nothing is saved yet. Untick what you don’t want."}
          </p>
          {review.some((c) => c.word && !c.saved) && (
            <p role={full ? "alert" : undefined}>
              Your words would take {number(size)} of {number(mine.limit)} characters.
              {full && " That is full. Untick some, or remove old ones first."}
            </p>
          )}
          <div className="line">
            {unclear ? (
              <Button className="primary" disabled={saving} onClick={() => void checkSaved()}>
                {saving ? "Looking…" : "Check what was saved"}
              </Button>
            ) : (
              <>
                {arrived > 0 && !kept.length ? (
                  <Button className="primary" disabled={saving} onClick={() => close(more)}>
                    Done
                  </Button>
                ) : (
                  <Button className="primary" disabled={!kept.length || full || saving} onClick={() => void save()}>
                    {saving ? "Saving…" : `Save ${number(kept.length)}`}
                  </Button>
                )}
                <Button disabled={saving} onClick={() => close(true)}>
                  Back
                </Button>
                <Button disabled={saving} onClick={() => close(false)}>
                  Discard
                </Button>
              </>
            )}
          </div>
          {BOXES.map(({ box, title }) => {
            const list = review.filter((c) => c.box === box);
            const on = toSave(list).length;
            return (
              list.length > 0 && (
                <details key={box} open>
                  <summary>
                    {title} · {number(on)} of {number(list.length)}
                  </summary>
                  <fieldset className="self-lines" disabled={saving || unclear}>
                    <Button onClick={() => show(review.map((c) => (c.box === box && !c.saved ? { ...c, selected: !on && c.fits && !c.duplicate && !c.second } : c)))}>
                      {on ? "Untick all" : "Tick all"}
                    </Button>
                    <Lines list={list} day={day} change={toggle} />
                  </fieldset>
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
