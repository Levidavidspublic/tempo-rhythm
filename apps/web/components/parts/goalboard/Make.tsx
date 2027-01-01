"use client";

import { type ReactNode, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Help, useHelpGate } from "@/components/coach-crisis/Help";
import { Drafts, usePlannerText } from "@/components/flow/Pages";
import { Area, Button, Field, useFlow } from "@/components/flow/ui";
import { Checkbox } from "@/components/ui/checkbox";
import { uuid } from "@/lib/insforge/flow/contract";
import { countOutline, itemLimit, outlineSummary } from "@/lib/parts/goalboard/outline";
import {
  type Board,
  MAX_LIST,
  MAX_MEANS,
  MAX_PARTS,
  MAX_TITLE,
  type Outline,
  type OutlineProblem,
  PAGE,
  type ProposedItem,
  type ProposedPart,
} from "@/lib/parts/goalboard/types";
import { heldDrafts } from "@/lib/self/morning";
import { ask, failed, failWords, many } from "./client";

const problems: Record<OutlineProblem, string> = {
  empty: "I found no items in this. Put one item on each line.",
  "too-long": "This is too long to read at once. Paste a part of it.",
  address: "Only public https pages can be read. You can paste the list instead.",
  unread: "The page didn’t answer. Try again, or paste the list instead.",
};

type Way = "paste" | "link" | "hand";
const ways: Record<Way, string> = { paste: "Paste a list", link: "From a link", hand: "By hand" };

type PartDraft = {
  key: number;
  title: string;
  items: ProposedItem[];
  chosen: boolean;
  /** The person typed this name. */
  renamed?: boolean;
  out: Set<number>;
};
export type HandPart = { title: string; lines: string };

const lines = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
const clean = (day: string) => (/^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null);

/** What the person typed by hand, as the screen sends it: one item on each line. */
export function handParts(parts: HandPart[]): ProposedPart[] {
  return parts
    .map(({ title, lines: text }) => ({
      title: title.trim() || "Items",
      items: lines(text).map((line) => ({ title: line })),
    }))
    .filter((part) => part.items.length > 0);
}
function readHand(text: string): HandPart[] {
  try {
    const saved: unknown = JSON.parse(text);
    if (Array.isArray(saved) && saved.length) return saved as HandPart[];
  } catch {
    // Nothing typed yet.
  }
  return [{ title: "", lines: "" }];
}
/** Long text is read in pieces. A piece ends at the end of a line. Within one endless line two pieces overlap. */
function pieces(text: string) {
  const found: string[] = [];
  let rest = text;
  while (rest.length > 100_000) {
    const cut = rest.lastIndexOf("\n", 100_000);
    found.push(rest.slice(0, cut > 0 ? cut : 100_000));
    rest = rest.slice(cut > 0 ? cut : 99_000);
  }
  return [...found, rest];
}
/**
 * What is too long to save, in words. The fields never cut: a cut would drop typed words, also words of danger,
 * without a sound. So this is said after `stops`.
 */
export function tooLong(title: string, means = "") {
  if (title.length > MAX_TITLE)
    return `The name is longer than ${MAX_TITLE} characters. Make it shorter first.`;
  if (means.length > MAX_MEANS)
    return `“Done means” is longer than ${MAX_MEANS} characters. Make it shorter first.`;
  return "";
}

/** Stop as soon as the session is released, even before React removes the old screen. */
export function useCurrentScreen() {
  const drafts = useContext(Drafts);
  const mounted = useRef(true);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return useCallback(() => mounted.current && heldDrafts() === drafts, [drafts]);
}

type Danger = { hint?: string; keys: string[] };
const everything = ["title", "means", "list"];
/**
 * Help stands first and nothing is sent. A clear one stops every time. A "maybe" can be closed: that holds
 * for the words it was about, until those are typed again.
 * `stops` comes before every other answer to a press: before "wait", a limit, an empty field and the request.
 * While Help is open, every press brings it back into sight, and nothing is sent until it is closed.
 */
export function useDanger() {
  const gate = useHelpGate();
  const [danger, set] = useState<Danger & { press: number }>();
  const open = useRef<Danger>(undefined);
  const presses = useRef(0);
  const show = (next?: Danger) => {
    open.current = next;
    set(next && { ...next, press: ++presses.current });
  };
  const [closed, close] = useState<ReadonlySet<string>>(new Set());
  return {
    dismissed: closed.size > 0,
    /** Help was opened while an answer was on its way. That answer may not take it off the screen. */
    showing: () => !!open.current,
    /** True: Help is open now, so stop. */
    stops(texts: Record<string, string>) {
      const found = Object.entries(texts).flatMap(([key, text]) =>
        pieces(text).flatMap((piece) => {
          const warning = gate.read(piece);
          return warning ? { key, hint: warning.hint } : [];
        })
      );
      const warning = found.find((one) => !one.hint) ?? found.find((one) => !closed.has(one.key));
      if (warning) show({ hint: warning.hint, keys: found.map((one) => one.key) });
      else if (open.current) show(open.current);
      return !!open.current;
    },
    /** The server found it. */
    answer: (sure: boolean) =>
      show({
        hint: sure ? undefined : "If this is about something else, close this and press again.",
        keys: everything,
      }),
    typed(key: string) {
      if (closed.has(key)) close(new Set([...closed].filter((one) => one !== key)));
      if (danger) show(undefined);
    },
    panel: danger && (
      <AtTop key={danger.press}>
        <Help
          hint={danger.hint}
          close={() => {
            if (danger.hint) close(new Set([...closed, ...danger.keys]));
            show(undefined);
          }}
        />
      </AtTop>
    ),
  };
}

/** Brings Help to the top of the screen: with large text and an open keyboard both numbers have to be in sight. */
function AtTop({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  // Braces: newer browsers answer with a promise, and an effect may not give that back.
  useEffect(() => {
    box.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, []);
  return <div ref={box}>{children}</div>;
}

/** From words to a goal: paste, link or by hand, then look, then yes. With `board`: more parts for it. */
export default function Make({
  board,
  close,
  made,
}: {
  board?: Board;
  close: () => void;
  made: (board: Board) => void;
}) {
  const { uid } = useFlow();
  const scope = `goalboard:${board ? `add:${board.id}` : "new"}`;
  const draft = usePlannerText(scope, "", "", {
    way: "paste",
    kind: "goal",
    private: "",
    means: "",
    date: "",
    link: "",
    hand: "",
    id: "",
  });
  const { fields } = draft;
  const way: Way = fields.way in ways ? (fields.way as Way) : "paste";
  const hand = readHand(fields.hand);
  const area = fields.kind === "area";
  const danger = useDanger();
  const [parts, setParts] = useState<PartDraft[]>();
  const [full, setFull] = useState<{ link: string; from: string }>();
  const [busy, wait] = useState(false);
  const [problem, tell] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const looking = !!parts;
  const current = useCurrentScreen();
  const drafts = useContext(Drafts);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the next step of the form begins at its heading
  useEffect(() => {
    heading.current?.focus();
  }, [looking, !!full]);

  function typed(key: string) {
    danger.typed(key);
    tell("");
  }
  function look(found: Outline | { title: null; parts: (ProposedPart & { chosen: boolean })[] }) {
    if (found.title && !draft.title.value && !board)
      draft.write(found.title.slice(0, MAX_TITLE), draft.description.value);
    setFull(undefined);
    setParts(found.parts.map((part, key) => ({ ...part, key, out: new Set() })));
  }
  async function outline(input: { text: string } | { link: string; from?: string }) {
    wait(true);
    tell("");
    try {
      const answer = await ask(uid, "outline", {
        ...input,
        ...(danger.dismissed && { dismissed: true }),
      });
      if (!current() || danger.showing()) return;
      if ("help" in answer) danger.answer(answer.sure);
      else if ("problem" in answer) tell(problems[answer.problem]);
      else if (answer.outline.full && "link" in input && !input.from) {
        look(answer.outline);
        setParts(undefined);
        setFull({ link: answer.outline.full, from: input.link });
      } else if (!answer.outline.parts.some((part) => part.items.length)) tell(problems.empty);
      else look(answer.outline);
    } catch (error) {
      if (current()) tell(failWords(failed(error).code));
    } finally {
      if (current()) wait(false);
    }
  }
  function read() {
    if (way === "hand") {
      // Also the name of a part without items, which is left out below.
      const written = hand.flatMap((part) => [part.title, part.lines]).join("\n");
      if (danger.stops({ list: written }) || busy) return;
      const found = handParts(hand);
      const all = found.flatMap((part) => [part.title, ...part.items.map((item) => item.title)]);
      if (!found.length) return tell("Write at least one item, one on each line.");
      if (all.some((title) => title.length > MAX_TITLE))
        return tell(`One line is longer than ${MAX_TITLE} characters. Make it shorter first.`);
      return look({ title: null, parts: found.map((part) => ({ ...part, chosen: true })) });
    }
    if (way === "link") {
      const link = fields.link.trim();
      // Words in this field are read. An address is no typed word.
      if (danger.stops(/^https?:\/\/\S+$/i.test(link) ? {} : { list: link })) return;
      if (busy) return;
      if (!link) return tell("Put a link here first.");
      return outline({ link });
    }
    const text = draft.description.value;
    if (danger.stops({ list: text }) || busy) return;
    if (!text.trim()) return tell("Paste a list first.");
    if (text.length > MAX_LIST) return tell(problems["too-long"]);
    return outline({ text });
  }

  const chosen = (parts ?? [])
    .filter((part) => part.chosen)
    .map(({ title, items, out }) => ({
      title: title.trim() || "Items",
      items: items.filter((_, i) => !out.has(i)),
    }))
    .filter((part) => part.items.length > 0);
  const size = chosen.reduce((sum, part) => sum + part.items.length, 0);
  const already = chosen.reduce((sum, part) => sum + part.items.filter((i) => i.done).length, 0);
  const count = countOutline([
    ...chosen.map((part) => ({ ...part, chosen: true })),
    ...Array.from({ length: (parts?.length ?? 0) - chosen.length }, () => ({
      chosen: false,
      items: [],
    })),
  ]);
  const there = board?.parts.reduce((sum, part) => sum + part.items, 0) ?? 0;
  const tooMany = itemLimit(size, there, (board?.parts.length ?? 0) + chosen.length)?.message ?? "";
  const stop = tooMany || (size ? "" : "Choose at least one part.");

  async function yes() {
    const title = draft.title.value.trim();
    const words = [
      ...(parts ?? []).flatMap((part) => (part.renamed ? [part.title] : [])),
      ...chosen.flatMap((part) => [
        part.title,
        ...part.items.flatMap((item) => [item.title, ...(item.steps ?? [])]),
      ]),
    ];
    if (danger.stops({ title, means: fields.means, list: words.join("\n") })) return;
    if (busy) return;
    if (stop) return tell(stop);
    if (!board && !title) return tell("Give it a name first.");
    const long =
      tooLong(title, fields.means.trim()) ||
      (chosen.some((part) => part.title.length > MAX_TITLE) &&
        `The name of one part is longer than ${MAX_TITLE} characters. Make it shorter first.`);
    if (long) return tell(long);
    // One id for this proposal, also after a lost answer or a reload, so a second yes makes no second goal.
    const id = fields.id || uuid();
    if (!fields.id) draft.change({ id });
    const submitted = drafts?.pages.get(`form:${scope}`);
    wait(true);
    tell("");
    try {
      const said = danger.dismissed ? { dismissed: true } : {};
      const answer = board
        ? await ask(uid, "add", { board: board.id, batch: id, parts: chosen, ...said })
        : await ask(uid, "make", {
            board: id,
            proposal: {
              kind: area ? "area" : "goal",
              private: area || fields.private === "yes",
              title,
              doneMeans: fields.means.trim(),
              date: clean(fields.date),
              parts: chosen,
            },
            ...said,
          });
      // A successful save can clear its own unchanged draft after navigation.
      // Never clear a replacement draft or call back into a closed screen.
      if (!current()) {
        if (
          drafts &&
          heldDrafts() === drafts &&
          submitted &&
          drafts.pages.get(`form:${scope}`) === submitted &&
          !("help" in answer)
        ) {
          draft.clear();
        }
        return;
      }
      // The same id is kept, so a second yes after Help makes no second goal.
      if (danger.showing()) return;
      if ("help" in answer) {
        danger.answer(answer.sure);
        return;
      }
      draft.clear();
      made(answer.board);
    } catch (error) {
      if (current()) tell(failWords(failed(error).code));
    } finally {
      if (current()) wait(false);
    }
  }
  const change = (key: number, patch: Partial<PartDraft>) =>
    setParts((old) => old?.map((part) => (part.key === key ? { ...part, ...patch } : part)));

  const top = board ? "Add a list" : "New dashboard";
  return (
    <section className="goalboard goal-make" aria-label={top}>
      {danger.panel}
      <h2 ref={heading} tabIndex={-1}>
        {parts ? "Is this right?" : full ? "Read the full list?" : top}
      </h2>
      {draft.notice}
      {full ? (
        <>
          <p>This page only points to a full list on the same site:</p>
          <p dir="ltr" className="goal-address">
            {full.link}
          </p>
          <div className="goal-row">
            <Button className="primary" onClick={() => !danger.stops({}) && !busy && outline(full)}>
              {busy ? "Reading…" : "Yes, read the full list"}
            </Button>
            <Button onClick={() => setFull(undefined)}>No, go back</Button>
          </div>
        </>
      ) : parts ? (
        <>
          <p>Nothing is saved until you say yes. You can undo it after.</p>
          {way === "paste" && (
            <p>
              Only the items are taken. All of your text stays in the first step until you say yes.
            </p>
          )}
          {!board && <Names draft={draft} area={area} typed={typed} />}
          <output className="goal-sum">
            <bdi>{outlineSummary(count)}</bdi>
          </output>
          {already > 0 && (
            <p>
              {many(already, "item")} already finished in your list. That counts, and belongs to no
              day.
            </p>
          )}
          <ul className="goal-list">
            {parts.map((part) => (
              <Preview
                key={part.key}
                part={part}
                change={(patch) => {
                  // Leaving something out adds no new words. Taking something in does.
                  const more =
                    patch.title !== undefined ||
                    patch.chosen ||
                    (patch.out && patch.out.size < part.out.size);
                  if (more) typed("list");
                  else tell("");
                  change(part.key, {
                    ...patch,
                    ...(patch.title !== undefined && { renamed: true }),
                  });
                }}
              />
            ))}
          </ul>
          <p className="quiet">
            Every finished thing counts the same, so a bigger part moves the number more.
          </p>
          <div className="goal-row">
            {/* Never disabled: a press reads the words for danger first, and then says what is in the way. */}
            <Button
              className="primary"
              aria-describedby={stop && problem !== stop ? "goal-stop" : undefined}
              onClick={yes}
            >
              {busy ? "Saving…" : board ? "Yes, add this" : "Yes, make this"}
            </Button>
            {stop && problem !== stop && <small id="goal-stop">{stop}</small>}
            <Button onClick={() => setParts(undefined)}>Go back</Button>
          </div>
        </>
      ) : (
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            read();
          }}
        >
          <Choice
            label="Where do the items come from?"
            value={way}
            items={ways}
            choose={(next) => {
              typed("list");
              draft.change({ way: next });
            }}
          />
          {way === "paste" && (
            <Area
              label="Your list, one item on each line"
              rows={8}
              value={draft.description.value}
              onChange={(event) => {
                typed("list");
                draft.description.onChange(event);
              }}
            />
          )}
          {way === "link" && (
            <Field
              label="Link"
              type="url"
              dir="ltr"
              inputMode="url"
              placeholder="https://"
              value={fields.link}
              onChange={(event) => {
                typed("list");
                draft.change({ link: event.target.value });
              }}
            />
          )}
          {way === "hand" && (
            <Hand
              parts={hand}
              change={(next) => {
                typed("list");
                draft.change({ hand: JSON.stringify(next) });
              }}
            />
          )}
          <Button type="submit" className="primary">
            {busy ? "Reading…" : "Show me the parts"}
          </Button>
        </form>
      )}
      {problem && <p role="alert">{problem}</p>}
      <Button className="link" onClick={close}>
        Close
      </Button>
    </section>
  );
}

function Names({
  draft,
  area,
  typed,
}: {
  draft: ReturnType<typeof usePlannerText>;
  area: boolean;
  typed: (key: string) => void;
}) {
  const { fields, change } = draft;
  const set = (patch: Record<string, string>) => {
    if (patch.means !== undefined) typed("means");
    change(patch);
  };
  return (
    <div className="goal-names">
      <Choice
        label="What is it?"
        value={area ? "area" : "goal"}
        items={{ goal: "A goal", area: "A life area" }}
        choose={(kind) => set({ kind })}
      />
      <Field
        label="Name"
        value={draft.title.value}
        onChange={(event) => {
          typed("title");
          draft.title.onChange(event);
        }}
      />
      <Area
        label="Done means"
        rows={2}
        value={fields.means}
        onChange={(event) => set({ means: event.target.value })}
      />
      <Field
        label="Date, if there is one"
        type="date"
        value={fields.date}
        onChange={(event) => set({ date: event.target.value })}
      />
      {area ? (
        <p>A life area is always private. {PRIVATE}</p>
      ) : (
        <Tick
          checked={fields.private === "yes"}
          onChange={(on) => set({ private: on ? "yes" : "" })}
          about={PRIVATE}
        >
          Keep this goal private
        </Tick>
      )}
    </div>
  );
}
const PRIVATE = "It stays out of Today, search, the coach and the export.";

/** One tick with its words. The words and the box are one target. */
export function Tick({
  checked,
  onChange,
  children,
  about,
  busy,
}: {
  checked: boolean;
  onChange: (on: boolean) => void;
  children: ReactNode;
  about?: string;
  busy?: boolean;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the checkbox is a button, which a label may hold
    <label data-slot="goal-tick" className="goal-tick" aria-busy={busy || undefined}>
      <Checkbox checked={checked} onCheckedChange={(on) => onChange(on === true)} />
      <span>
        <span dir="auto">{children}</span>
        {about && <small>{about}</small>}
      </span>
    </label>
  );
}

function Choice<T extends string>({
  label,
  value,
  items,
  choose,
}: {
  label: string;
  value: T;
  items: Record<T, string>;
  choose: (value: T) => void;
}) {
  return (
    <fieldset className="goal-choice">
      <legend>{label}</legend>
      <div className="goal-row">
        {(Object.keys(items) as T[]).map((key) => (
          <Button key={key} aria-pressed={value === key} onClick={() => choose(key)}>
            {items[key]}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}

function Hand({ parts, change }: { parts: HandPart[]; change: (parts: HandPart[]) => void }) {
  const set = (at: number, patch: Partial<HandPart>) =>
    change(parts.map((part, i) => (i === at ? { ...part, ...patch } : part)));
  return (
    <>
      {parts.map((part, i) => (
        <fieldset key={i} className="goal-hand">
          <legend>Part {i + 1}</legend>
          <Field
            label="Part name"
            value={part.title}
            onChange={(event) => set(i, { title: event.target.value })}
          />
          <Area
            label="Items, one on each line"
            rows={4}
            value={part.lines}
            onChange={(event) => set(i, { lines: event.target.value })}
          />
        </fieldset>
      ))}
      {parts.length < MAX_PARTS && (
        <Button onClick={() => change([...parts, { title: "", lines: "" }])}>
          Add another part
        </Button>
      )}
    </>
  );
}

function Preview({
  part,
  change,
}: {
  part: PartDraft;
  change: (patch: Partial<PartDraft>) => void;
}) {
  const [open, show] = useState(false);
  const [from, move] = useState(0);
  const chosen = part.items.length - part.out.size;
  return (
    <li>
      <div className="goal-part-line">
        <Tick
          checked={part.chosen}
          onChange={(on) => change({ chosen: on })}
          about={
            part.out.size
              ? `${chosen} of ${many(part.items.length, "item")}`
              : many(part.items.length, "item")
          }
        >
          {part.title || "Items"}
        </Tick>
        <Button
          className="quiet-button"
          aria-expanded={open}
          aria-label={(open ? "Close " : "Look inside ") + (part.title || "Items")}
          onClick={() => show(!open)}
        >
          {open ? "Close" : "Look"}
        </Button>
      </div>
      {open && (
        <div className="goal-inside">
          <Field
            label="Part name"
            value={part.title}
            onChange={(event) => change({ title: event.target.value })}
          />
          <ul className="goal-list">
            {part.items.slice(from, from + PAGE).map((item, i) => {
              const at = from + i;
              return (
                <li key={at}>
                  <Tick
                    checked={!part.out.has(at)}
                    onChange={(on) => {
                      const out = new Set(part.out);
                      if (on) out.delete(at);
                      else out.add(at);
                      change({ out });
                    }}
                    about={[
                      item.done && "Already finished",
                      item.count &&
                        (item.count.total === null
                          ? "Total not known yet"
                          : `Up to ${item.count.total}`),
                      item.steps && many(item.steps.length, "step"),
                    ]
                      .filter(Boolean)
                      .join(". ")}
                  >
                    {item.title}
                  </Tick>
                </li>
              );
            })}
          </ul>
          <Pages
            from={from}
            shown={Math.min(PAGE, part.items.length - from)}
            all={part.items.length}
            back={from > 0 ? () => move(from - PAGE) : undefined}
            next={from + PAGE < part.items.length ? () => move(from + PAGE) : undefined}
          />
        </div>
      )}
    </li>
  );
}

/** Never more than one page of rows is drawn. */
export function Pages({
  from,
  shown,
  all,
  back,
  next,
}: {
  from: number;
  shown: number;
  all: number;
  back?: () => void;
  next?: () => void;
}) {
  if (!back && !next) return null;
  return (
    <div className="goal-row">
      <output>
        {from + 1} to {from + shown} of {all}
      </output>
      {back && <Button onClick={back}>{PAGE} before</Button>}
      {next && <Button onClick={next}>Next {PAGE}</Button>}
    </div>
  );
}
