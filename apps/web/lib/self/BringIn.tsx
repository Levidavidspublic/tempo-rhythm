// "Bring yourself in": three boxes, one list to look through, one press to save and one press to take it back.
import { type DragEvent, type ReactNode, memo, useCallback, useContext, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Upload } from "lucide-react";
import { Button as ButtonPart } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Drafts } from "@/components/flow/Pages";
import { Area, Button, Select, To, useFlow } from "@/components/flow/ui";
import { reason, uuid } from "../insforge/flow/contract";
import { shift } from "../insforge/flow/dates";
import { words as dateWords } from "../time/words";
import { callSelf, type Import, type Mine, until } from "./client";
import { type Files, keepFiles, keepTyped, NO_FILES, NOTHING, readFiles, readTyped, type Typed } from "./draft";
import { importTimes } from "./times";
import { type Box, type Candidate, checked, checkedAgain, firstLines, importCalls, MAX_LINES, MOST_PRESSES, pressed, reviewMemories, reviewSkills, reviewWords, type Source, tick, tickAll, toSave, wordsAfter } from "./review";
import { MAX_WORDS_TOTAL } from "./split";
import { FileError, readFile } from "./zip";

export function FilePicker({ label, accept, disabled, choose }: {
  label: string;
  accept: string;
  disabled: boolean;
  choose: (files: File[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Input
        ref={input}
        type="file"
        hidden
        multiple
        aria-label={label}
        accept={accept}
        disabled={disabled}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (files.length) choose(files);
        }}
      />
      <Button disabled={disabled} onClick={() => input.current?.click()}>
        {label}<Upload aria-hidden="true" />
      </Button>
    </>
  );
}

function Fold({ children }: { children: ReactNode }) {
  return (
    <ButtonPart asChild variant="ghost" size="touch">
      <summary className="list-none [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden="true" className="group-open/fold:rotate-90 motion-reduce:transition-none" />
        {children}
      </summary>
    </ButtonPart>
  );
}

const BOXES: { box: Box; title: string; hint: string; label: string; example: string }[] = [
  { box: "memories", title: "Memories", hint: "Facts about you, one per line. You can also use an export from another assistant.", label: "Paste your memories", example: "- I have no calls before 11:00" },
  { box: "words", title: "My words and rules", hint: "Tell the coach what a word means or give it a rule. Use one line for each.", label: "Paste your words and rules", example: "the cave = my quiet desk upstairs\nNever tell me to hurry" },
  { box: "skills", title: "Skills", hint: "Steps for a task. The coach can follow your advice. A skill can’t act on its own.", label: "Paste one skill", example: "# Slow start\nBegin with one small thing." },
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
  const names = (why: "full" | "old" | "medicine") => left.filter((one) => one.why === why).map((one) => `“${short(one.text)}”`).join(", ");
  const [full, old, medicine] = [names("full"), names("old"), names("medicine")];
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
      {medicine && (
        <p role="alert">
          The coach doesn’t get <bdi>{medicine}</bdi>, because it is about a medicine.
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
    try {
      const out = await callSelf<Mine>("mine", {}, send);
      if (n !== asked.current) return;
      set(out);
      setFailed(false);
    } catch (error) {
      if (n === asked.current) setFailed(true);
      throw error;
    }
  }, []);
  useEffect(() => {
    if (!rows.memories) return;
    refresh().catch(() => {});
    return () => {
      asked.current++;
    };
  }, [rows.memories, refresh]);
  return { mine, failed, refresh };
}

/** A list that takes longer than this for one answer gives up. The words stay in their boxes. */
const PATIENCE = 30_000;
/** A save of one part that takes longer than this counts as "no answer". */
const SAVE_PATIENCE = 60_000;
/**
 * What belongs to the list on the screen. The list outlives this screen (it is in the Workspace), so this does too.
 * more: the text holds more than this list shows, so the text stays after a save.
 * ids: its imports, one for each press of Save, the oldest first.
 * unclear: the last one went out and its answer is not known, so nobody can say yet which lines are saved.
 * anew: it had so many presses of Save that it began again as a new list.
 */
let current: { more: boolean; ids: string[]; unclear: boolean; anew: boolean } | undefined;
/** What the imports of one list left behind, as it is now. ids: the ones that can be taken back, the oldest first. */
type Done = Pick<Import, "memories" | "words" | "skills"> & { replaced: number; ids: string[]; yours: number };
async function tally(ids: string[], yours = 0): Promise<Done> {
  const now = await callSelf<Omit<Done, "yours">>("live", { ids }, until(AbortSignal.timeout(PATIENCE)));
  return { ...now, ids: ids.filter((id) => now.ids.includes(id)), yours };
}
const ANEW = `You pressed Save more than ${MOST_PRESSES} times for this list, so it goes on as a new list. What you saved before stays, and is not in the number or in “Undo all”.`;
type Saving = { full?: boolean; changed: number; yours: number };
const lines = (n: number) => `${number(n)} ${n === 1 ? "line" : "lines"}`;

// The list can have 2,000 lines, so a tick draws its own line again and no other one.
const One = memo(function One({ item, day, change }: { item: Candidate; day: (iso: string) => string; change: (id: string) => void }) {
  return (
    <li>
      <Label htmlFor={item.id}>
        <Checkbox id={item.id} disabled={item.duplicate || item.saved || !item.fits} checked={item.selected} onCheckedChange={() => change(item.id)} />
        <span>
          <bdi>{item.content}</bdi>
          {(item.note || item.day) && <small>{[item.day && `noted ${day(item.day)}`, item.note].filter(Boolean).join(" · ")}</small>}
        </span>
      </Label>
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
  const drafts = useContext(Drafts);
  // The words and the source come back after a reload of this tab.
  const [typed, setTyped] = useState<Typed>(() => readTyped(drafts));
  const { source, ...text } = typed;
  const write = (next: Partial<Typed>, edited?: "source") => {
    const all = { ...typed, ...next };
    setTyped(all);
    keepTyped(drafts, all, edited);
  };
  const [files, setFiles] = useState<Files>(() => readFiles(drafts));
  useEffect(() => keepFiles(drafts, files), [drafts, files]);
  const [problem, warn] = useState("");
  /** The list is being made. The words, the files and the source stay as they are until it is there. */
  const [busy, setBusy] = useState(false);
  const asking = useRef<AbortController>(undefined);
  const [reading, setReading] = useState(0);
  const [more, setMore] = useState(() => review.length > 0 && !!current?.more);
  const [saving, setSaving] = useState(false);
  const [unclear, setUnclear] = useState(() => review.length > 0 && !!current?.unclear);
  const [done, finish] = useState<Done>();
  /** The imports of a list of which nobody can say what is there, because "Undo all" stopped and no answer came. */
  const [unknown, setUnknown] = useState<string[]>([]);
  const shown = useRef(true);
  const submit = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const reviewing = review.length > 0;
  const [now, setNow] = useState(Date.now);
  const day = useMemo(() => dateWords(cal.timeZone, now).day, [cal.timeZone, now]);
  useEffect(() => {
    const next = cal.startOfDay(shift(cal.date(now), 1));
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, next - Date.now()));
    return () => window.clearTimeout(timer);
  }, [cal, now]);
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
    if (asking.current || saving || reading) return;
    const ask = new AbortController();
    asking.current = ask;
    warn("");
    setBusy(true);
    finish(undefined);
    setUnknown([]);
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
      setMore(rest > 0);
      current = { more: rest > 0, ids: [], unclear: false, anew: false };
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
      write(NOTHING);
      setFiles(NO_FILES);
    }
    setMore(false);
    current = undefined;
    setUnclear(false);
  }
  /** Away from a list of which a part is saved already: the page says what of it is there now. */
  async function close(keep: boolean) {
    warn("");
    let made: Done | undefined;
    if (current?.ids.length) {
      setSaving(true);
      try {
        made = await tally(current.ids);
      } catch {
        warn("A part of this list was saved. You find it under “Earlier imports”.");
      }
      if (!shown.current) return;
      setSaving(false);
    }
    clear(keep);
    finish(made && (made.ids.length || made.replaced) ? made : undefined);
  }
  const kept = toSave(review);
  const times = importTimes(mine.imports.map((one) => one.createdAt), cal.timeZone);
  const arrived = review.filter((c) => c.saved).length;
  const size = wordsAfter(mine.words, review);
  const full = size > mine.limit;

  /** Asks the database what of this list is there, and locks it. The other lines show what is there now. */
  async function lookAgain(why: "no answer" | "stopped" | "changed" | "full") {
    const at = current;
    if (!at?.ids.length) return setUnclear(false);
    try {
      const patience = () => until(AbortSignal.timeout(PATIENCE));
      // First: nothing that is still on its way can be saved after this answer. A press that got through has closed itself.
      if (why !== "changed") await callSelf("settle", { id: at.ids.at(-1) }, patience());
      const [list] = await Promise.all([checkedAgain(review, at.ids, (input) => callSelf("check", input, patience())), refresh(patience())]);
      if (!shown.current) return;
      const saved = list.filter((c) => c.saved).length;
      const lost = list.filter((c, i) => c.lost && !review[i].lost).length;
      const changed = list.filter((c, i) => review[i].selected && !review[i].saved && !c.selected && !c.lost && !c.second).length;
      const it = (n: number) => (n === 1 ? "it" : "them");
      at.unclear = false;
      show(list);
      setUnclear(false);
      const nothing = !saved && !list.some((c) => c.lost);
      warn(
        [
          why === "no answer" && "No answer came, so I looked at what arrived.",
          why === "stopped" && "The save stopped halfway, so I looked at what arrived.",
          why === "full" && (nothing ? "Your words are full, so nothing was saved. Take some out and save again." : "Your words are full, so not everything was saved. Take some out and save again."),
          changed > 0 && `${lines(changed)} changed after you made this list, so I didn’t save ${it(changed)}. Look at what is there now and choose again.`,
          saved > 0 && `${lines(saved)} ${saved === 1 ? "is" : "are"} saved.`,
          lost > 0 && `${lines(lost)} ${lost === 1 ? "was" : "were"} saved and then changed or taken back somewhere else.`,
          nothing && why !== "full" && !changed && "Nothing was saved.",
          (why === "no answer" || why === "stopped") && !changed && list.length > saved && "The rest is still here. Choose, and save again.",
        ].filter(Boolean).join(" ")
      );
      // The other screens get what was saved.
      if (!nothing) run(async () => {});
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
    await lookAgain("no answer");
    if (shown.current) setSaving(false);
  }
  async function save() {
    if (saving || unclear) return;
    setSaving(true);
    warn("");
    // One press is one import. Its parts share the id, and the next press gets a new one.
    const id = uuid();
    const next = pressed(current?.ids ?? [], id);
    const at = { more, unclear: true, ids: next.ids, anew: next.anew || !!current?.anew };
    current = at;
    let full = false;
    let changed = 0;
    let yours = 0;
    try {
      for (const call of importCalls(id, review, mine.words)) {
        const out = await callSelf<Saving>("import", call, until(AbortSignal.timeout(SAVE_PATIENCE)));
        full = !!out.full;
        if (full) break;
        changed += out.changed;
        yours += out.yours;
      }
      // What the page says at the end is what is there now, not what went out.
      const made = full || changed ? undefined : await tally(at.ids, yours);
      // Someone who left this screen finds the list again, and it asks first what was saved.
      if (!shown.current) return;
      at.unclear = false;
      if (!made) return await lookAgain(full ? "full" : "changed");
      warn([more && "That was the first part. Press “Show me the list” again for the rest.", at.anew && ANEW].filter(Boolean).join(" "));
      clear(more);
      finish(made);
      run(async () => {});
    } catch (error) {
      if (!shown.current) return;
      setUnclear(true);
      if (!locked(error)) await lookAgain(reason(error) === "unavailable" ? "no answer" : "stopped");
    } finally {
      if (shown.current) setSaving(false);
    }
  }
  /** What of these imports is there now, from the server. When it can't say, no number stays on the page. */
  async function whatIsLeft(ids: string[]) {
    setSaving(true);
    finish(undefined);
    try {
      const left = await tally(ids);
      if (!shown.current) return;
      setUnknown([]);
      warn(left.ids.length ? "Not everything was taken back. This is what is there now." : "Everything of this list was taken back.");
      finish(left.ids.length ? left : undefined);
      run(async () => {});
    } catch (error) {
      if (!shown.current) return;
      warn("");
      if (!locked(error)) setUnknown(ids);
    } finally {
      if (shown.current) setSaving(false);
    }
  }
  /** Takes these imports back, the newest first, so each one puts back what was there before it. */
  async function undo(ids: string[]) {
    if (saving) return;
    setSaving(true);
    // The imports that the sentence on the page is about.
    const told = done?.ids ?? unknown;
    let left = [...ids];
    let over = 0;
    try {
      for (const id of [...ids].reverse()) {
        over = (await callSelf<{ over?: number }>("undo", { id }, until(AbortSignal.timeout(SAVE_PATIENCE)))).over ?? 0;
        // Not a failure of the screen: this one did not change, and this one line says what helps.
        if (over) break;
        left = left.filter((one) => one !== id);
      }
    } catch (error) {
      if (!shown.current) return;
      setSaving(false);
      if (!locked(error)) {
        if (told.length) return await whatIsLeft(told);
        run(async () => {
          throw error;
        });
      }
      return;
    }
    if (!shown.current) return;
    warn(over ? tooMany(over) : "");
    if (left.length === ids.length) return setSaving(false);
    const rest = told.filter((id) => !ids.includes(id) || left.includes(id));
    if (!rest.length) {
      finish(undefined);
      setUnknown([]);
    } else {
      await tally(rest).then(
        (now) => {
          setUnknown([]);
          finish(now.ids.length ? now : undefined);
        },
        () => {
          finish(undefined);
          setUnknown(rest);
        }
      );
    }
    // Only now: a press before the count is there would leave an old number standing over what it did.
    if (!shown.current) return;
    setSaving(false);
    run(async () => {});
  }

  return (
    <div className="self-in">
      <To className="link" screen="memory" />
      {problem && <p role="alert">{problem}</p>}
      {done && (
        <section className="self-done">
          <output>
            {done.replaced > 0 && !(done.memories + done.words + done.skills) ? "Nothing of this list is in use now." : `Saved ${inside(done)}.`}
            {done.yours > 0 && ` ${lines(done.yours)} ${done.yours === 1 ? "was" : "were"} yours already.`}
            {done.replaced > 0 && ` ${lines(done.replaced)} you saved before ${done.replaced === 1 ? "was" : "were"} changed or replaced since.`}
            {done.memories + done.words + done.skills + done.yours > 0 && " The coach can use them now."}
          </output>
          <div className="line">
            <To screen="today" className="primary">Plan my day</To>
            {done.ids.length > 0 && <Button disabled={saving} onClick={() => undo(done.ids)}>{done.ids.length === 1 ? "Undo this import" : `Undo all ${done.ids.length} imports of this list`}</Button>}
          </div>
          {done.ids.length > 1 && <small>Each press of Save was an import of its own. This takes back all of them, the newest first. Under “Earlier imports” you can take back one.</small>}
          <small>{OLD_CHATS}</small>
        </section>
      )}
      {unknown.length > 0 && (
        <section className="self-done">
          <output>I don’t know what of this list is still saved, because no answer came.</output>
          <Button className="primary" disabled={saving} onClick={() => void whatIsLeft(unknown)}>
            {saving ? "Looking…" : "Check again"}
          </Button>
        </section>
      )}
      {!reviewing ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void look();
          }}
        >
          <p className="quiet">Use any box. Paste text or drop .md, .txt or .zip files. You choose what to save next.</p>
          <div className="self-boxes">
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
                  onChange={(e) => !asking.current && write({ [box]: e.target.value })}
                />
                <FilePicker
                  accept=".md,.txt,.zip"
                  disabled={busy}
                  label={`Or choose files for ${title.toLowerCase()}`}
                  choose={(files) => void add(box, files)}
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
          </div>
          <Select
            label="Where are the memories from?"
            name="source"
            value={source}
            disabled={busy}
            onChange={(e) => !asking.current && write({ source: e.target.value as Source }, "source")}
            items={{ other: "Other", chatgpt: "ChatGPT", claude: "Claude", grok: "Grok" }}
          />
          <div className="line">
            <Button ref={submit} className={done || unknown.length ? undefined : "primary"} type="submit" disabled={busy || saving || reading > 0}>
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
          {more && <p>Only the first {number(MAX_LINES)} new lines are shown. Save them, then press “Show me the list” again for the rest.</p>}
          {current?.anew && <p>{ANEW}</p>}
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
                <details key={box} className="group/fold" open>
                  <Fold>
                    {title} · {number(on)} of {number(list.length)}
                  </Fold>
                  <fieldset className="self-lines" disabled={saving || unclear}>
                    <Button onClick={() => show(tickAll(review, box, !on))}>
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
        <details className="self-words group/fold">
          <Fold>
            My words and rules now · {number(mine.used)} of {number(mine.limit)} characters
          </Fold>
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
        <details className="self-imports group/fold">
          <Fold>Earlier imports</Fold>
          <p className="quiet">Undo takes back only what that import brought. Lines you changed since then stay. {OLD_CHATS}</p>
          <ul>
            {mine.imports.map((item, at) => (
              <li key={item.id}>
                <span>
                  {times[at]}: {inside(item)}
                </span>
                <Button disabled={saving} onClick={() => undo([item.id])}>Undo</Button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
