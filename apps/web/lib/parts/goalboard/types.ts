// The goal dashboard: every shape that crosses POST /api/flow/goals, and nothing else.
// Send the usual headers of a flow call: content-type application/json and x-tempo-session: 1.
// Unknown is null. It is never 0, and the screen never draws a bar for it.

/** YYYY-MM-DD, in the person's own time zone. */
export type Day = string;

/** Most items in one yes, and in one goal. */
export const MAX_YES = 2000;
export const MAX_ITEMS = 5000;
export const MAX_PARTS = 400;
/** Items in one answer of `items`. */
export const PAGE = 100;
/** Longest title of a goal, part, item or step, and the longest "Done means". */
export const MAX_TITLE = 300;
export const MAX_MEANS = 1000;
export const MAX_STEPS = 20;
/** Largest total of one count. */
export const MAX_COUNT = 100000;
/** Longest pasted list, and the largest request. */
export const MAX_LIST = 400_000;

export type BoardKind = "goal" | "area";

/** Every finished thing counts the same: a tick is one, a count is its total, each step is one. */
export type Progress = {
  /** Null: not known yet. 0: the person said nothing is done yet, or took a tick back. */
  done: number | null;
  /** Null: at least one count has no known total, or there are no items. */
  total: number | null;
};

export type StepMark = { title: string; done: boolean };

type ItemBase = {
  id: string;
  part: string;
  title: string;
  /** Send it back with a change to this item. */
  rev: number;
  finished: boolean;
  /** Who said it is done. Null while nothing is done. */
  said: "you" | "task" | null;
  /** Names a medicine. It is never the next step and never gets steps. */
  medicine: boolean;
};
export type Item = ItemBase &
  (
    | { kind: "tick" }
    /** The linked task is there. When it is removed, the item becomes a plain tick. */
    | { kind: "task"; task: string }
    | { kind: "count"; have: number | null; total: number | null }
    | { kind: "steps"; steps: StepMark[] }
  );

/** A part, closed: only its numbers. Its items come from `items`. */
export type Part = { id: string; title: string; items: number; progress: Progress };

/** One line of a list of goals. */
export type BoardLine = {
  id: string;
  /** The goal's own row in Goals. Null for an area or a private goal. */
  goal: string | null;
  kind: BoardKind;
  /** Never on Today, in search, with the coach or in the general export. An area is always private. */
  private: boolean;
  title: string;
  progress: Progress;
};

export type LogDay = {
  day: Day;
  /** Things finished on this day and still finished. 0 is a quiet day, an empty dot. */
  finished: number;
};

/** What one Undo would take back. Null in Board: nothing to undo here. */
export type UndoOffer = {
  id: string;
  what: "make" | "add" | "begin" | "tick" | "untick" | "count" | "item" | "edit" | "remove";
  /** The item, when it is about one. */
  item: string | null;
};

export type Board = BoardLine & {
  rev: number;
  doneMeans: string;
  date: Day | null;
  /** The goal's own row in Goals. Null for an area or a private goal. */
  goal: string | null;
  parts: Part[];
  /** Oldest first, today last. Always 14. */
  days: LogDay[];
  /** The first unfinished item, never a medicine. */
  next: Item | null;
  undo: UndoOffer | null;
};

// ---- From words to a proposal. Nothing here is saved before `make` or `add`. ----

export type ProposedItem = {
  title: string;
  /** Already finished in the list the person brought. It counts, and belongs to no day. */
  done?: boolean;
  /** At most one of these. None: a plain tick. */
  count?: { have: number | null; total: number | null };
  steps?: string[];
  task?: string;
};
export type ProposedPart = { title: string; items: ProposedItem[] };

/** What the person says yes to. */
export type Proposal = {
  kind: BoardKind;
  private: boolean;
  title: string;
  doneMeans: string;
  date: Day | null;
  parts: ProposedPart[];
};

export type OutlinePart = ProposedPart & {
  /** Preselected in the preview. */
  chosen: boolean;
};
export type Outline = {
  /** A title found in the text, or null. */
  title: string | null;
  parts: OutlinePart[];
  /** The page only points to a full list on the same site: ask "Read the full list?" */
  full: string | null;
};
export type OutlineProblem =
  /** No line that could be an item. */
  | "empty"
  /** More than MAX_LIST characters, or a page over 2 MB. */
  | "too-long"
  /** Not a public https page, or the full list is on another site. */
  | "address"
  /** The page did not answer, or is not text. */
  | "unread";
export type OutlineAnswer = { outline: Outline } | { problem: OutlineProblem };
/** `from` is set only after the person said yes to the full list: the page that pointed to it. */
export type OutlineInput = { text: string } | { link: string; from?: string };
/** Reads words or a link. No model call, nothing is saved. */
export type ReadOutline = (input: OutlineInput) => Promise<OutlineAnswer>;

// ---- Requests ----

/** The signed-in person the screen shows. An older tab of another account is refused. */
type Who = { account: string };
/**
 * Words of danger save nothing: the answer is Help. `dismissed: true` sends the same words again after the
 * person closed a "maybe". It does not pass a clear one.
 */
type Words = { dismissed?: boolean };
type OnItem = { board: string; item: string; rev: number };

export type GoalRequest = Who &
  (
    | { op: "list" }
    | { op: "open"; board: string }
    /** 100 at a time. `after` is `more` of the answer before. */
    | { op: "items"; board: string; part: string; after?: string }
    | ({ op: "outline" } & OutlineInput & Words)
    /** `board` is a new id made by the screen. The same id sent twice makes one goal. */
    | ({ op: "make"; board: string; proposal: Proposal } & Words)
    /** More parts for a goal that is there. `batch` is a new id: sent twice, added once. */
    | ({ op: "add"; board: string; batch: string; parts: ProposedPart[] } & Words)
    /** "Nothing done yet": from not known to 0. */
    | { op: "begin"; board: string; rev: number }
    /** `step` is the place in `steps`, from 0, and only for an item with steps. A count uses `count`. */
    /**
     * Untick on a linked task that repeats changes nothing: the answer is the item as it is, still finished.
     * Undo of the tick, or `item` with `task: null` first, is the way back.
     */
    | ({ op: "tick" | "untick"; step?: number } & OnItem)
    | ({ op: "count"; have: number | null; total: number | null } & OnItem)
    /** Give only what changes. `task: null` takes the link off. */
    | ({ op: "item"; title?: string; task?: string | null } & OnItem & Words)
    /** `rev` is Board.rev. Give only what changes. */
    | ({ op: "edit"; board: string; rev: number; title?: string; doneMeans?: string; date?: Day | null } & Words)
    | { op: "remove"; board: string; rev: number }
    /** `undo` is UndoOffer.id. */
    | { op: "undo"; board: string; undo: string }
  );
export type GoalOp = GoalRequest["op"];

// ---- Answers, status 200 ----

export type ListAnswer = { boards: BoardLine[] };
export type BoardAnswer = { board: Board };
/** After a change to one item: the item as it is now, and the goal with its new numbers. */
export type ItemAnswer = { board: Board; item: Item };
export type ItemsAnswer = { items: Item[]; more: string | null };
/** The goal is gone from the screen. `undo` brings a removed one back; null after undoing `make`. */
export type GoneAnswer = { gone: string; undo: UndoOffer | null };
/** Nothing was saved. It comes before every refusal, also too long or changed. Show the app's fixed help first. `sure` false: the person may close it and go on. */
export type HelpAnswer = { help: true; sure: boolean };

export type GoalAnswers = {
  list: ListAnswer;
  open: BoardAnswer;
  items: ItemsAnswer;
  /** Help only for words the person pasted, never for a page. */
  outline: OutlineAnswer | HelpAnswer;
  make: BoardAnswer | HelpAnswer;
  add: BoardAnswer | HelpAnswer;
  begin: BoardAnswer;
  tick: ItemAnswer;
  untick: ItemAnswer;
  count: ItemAnswer;
  item: ItemAnswer | HelpAnswer;
  edit: BoardAnswer | HelpAnswer;
  remove: GoneAnswer;
  undo: BoardAnswer | GoneAnswer;
};

// ---- Error answers. The status is never 200, and nothing was changed. ----

export type GoalErrorCode =
  /** 400, or 413 when the request is too large. */
  | "validation"
  /** 403: signed out, or this screen belongs to another account. */
  | "session"
  /** 403 */
  | "approval"
  | "forbidden"
  /** 404: not there, or not this person's. The two look the same on purpose. */
  | "missing"
  /** 409: changed on the person's other device. Keep what they typed. */
  | "stale"
  /** 409: the task is already linked in this goal, or the goal is full. */
  | "conflict"
  /** 503 */
  | "unavailable";
/** With "stale" the newest state comes along when it is still there. */
export type GoalError = { error: GoalErrorCode; board?: Board; item?: Item };

/** For "stale". */
export const CHANGED = "This changed on your other device";
/** The part is switched off: 404 with no body at all. */
