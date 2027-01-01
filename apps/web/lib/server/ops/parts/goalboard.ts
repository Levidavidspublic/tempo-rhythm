// The goal dashboard on the server. SQL: insforge/migrations/20270103123900_goalboard.sql.
// It checks the owner in every call and answers "missing" for another person's goal.
import { concern } from "../../../ai/crisis";
import { isMedicineTask } from "../../../ai/dose";
import { fail, type FailureCode, failureCodes, validId } from "../../../insforge/flow/contract";
import {
  type Candidate,
  cleanDay,
  cleanMeans,
  cleanParts,
  cleanTitle,
  nextStep,
  validCount,
  wordsOf,
} from "../../../parts/goalboard/model";
import { type Board, type GoalError, type HelpAnswer, type Item, MAX_LIST, MAX_STEPS, type ReadOutline } from "../../../parts/goalboard/types";
import type { NextRequest } from "next/server";
import { readBodyLimited } from "../../read-body";
import { type Input, type owner, reply, type Rpc } from "../connect";
import { type AreaCall, flowRoute } from "../flow/proposals";

/** A refusal that brings the newest state along. */
export class Changed extends Error {
  readonly code = "stale";
  constructor(readonly answer: GoalError) {
    super("stale");
  }
}

type Raw = Input & { board?: (Omit<Board, "next"> & { next: Candidate[] }) | null; item?: Item | null };

const WINDOW = 50_000;
const OVERLAP = 1000;
/** A request over the usual 512 KB is still read for danger up to here, as large as the largest page. */
const MAX_READ = 2 * 1024 * 1024;

/**
 * The text guard reads up to 262,144 letters and takes more for danger, so a long text goes through in windows.
 * Each begins a little before the end of the last one, at a line or a word, so nothing falls between two.
 */
function risk(text: string) {
  let found: ReturnType<typeof concern> = null;
  for (let start = 0; ; ) {
    let end = Math.min(start + WINDOW, text.length);
    // A line cut in half can say what the whole line does not.
    const cut = text.lastIndexOf("\n", end);
    if (end < text.length && cut > end - OVERLAP) end = cut;
    const one = concern(text.slice(start, end));
    if (one === "clear") return one;
    found = one ?? found;
    if (end === text.length) return found;
    const shared = text.slice(end - OVERLAP, end);
    const line = shared.indexOf("\n");
    start = end - OVERLAP + Math.max(0, line < 0 ? shared.search(/\s/) : line);
  }
}

const strings = (value: unknown): string[] => {
  if (typeof value === "string") return [value];
  if (!value || typeof value !== "object") return [];
  return Object.values(value).flatMap(strings);
};

/** Everything a person can have typed, whatever else is wrong with the request. An address is no typed word. */
function help({ text, link, proposal, parts, title, doneMeans, dismissed }: Input): HelpAnswer | null {
  const typed = typeof link === "string" && /^\s*https?:\/\/\S+\s*$/i.test(link) ? null : link;
  const found = risk(strings([text, typed, proposal, parts, title, doneMeans]).join("\n"));
  return found === "clear" || (found && dismissed !== true) ? { help: true, sure: found === "clear" } : null;
}

/** The reader of lists and links loads only when it is asked for. Without it a person still makes a goal by hand. */
const readOutline: ReadOutline = async (input) => {
  let read: ReadOutline;
  try {
    // biome-ignore lint/suspicious/noTsIgnore: An expected error would fail once the reader is there.
    // @ts-ignore The reader arrives in its own change.
    ({ readOutline: read } = await import("../../../parts/goalboard/outline-link"));
  } catch {
    return fail("unavailable");
  }
  return read(input);
};

export async function goalboard({ u, op, input, db }: Omit<AreaCall, "request">, read = readOutline): Promise<unknown> {
  // Help comes before every refusal: account, size, id, version, limit. Then nothing is saved.
  const first = help(input);
  if (first) return first;
  // A tab may outlive its sign-in. Only the session names the owner.
  if (input.account !== u) return fail("session");
  const { board, rev, item } = input;

  const run = async (args: Input) => {
    const raw = (await db("flow_goals", { u, op, a: args })) as Raw;
    const out: Input & { board?: Board | null; item?: Item | null } = {
      ...raw,
      board: raw.board && { ...raw.board, next: nextStep(raw.board.next, isMedicineTask) },
    };
    if (!raw.board) delete out.board;
    if (!("error" in out)) return out;
    if (out.error === "stale")
      throw new Changed({
        error: "stale",
        ...(out.board ? { board: out.board } : {}),
        ...(out.item ? { item: out.item } : {}),
      });
    return fail(failureCodes.find((code) => code === (out.error as FailureCode)) ?? "unavailable");
  };

  if (op === "list") return run({});
  if (op === "outline") {
    const { text, link, from } = input;
    if (text !== undefined) {
      if (typeof text !== "string" || link !== undefined) return fail("validation");
      if (text.length > MAX_LIST) return { problem: "too-long" };
    } else if (typeof link !== "string" || link.length > 2048 ||
      (from !== undefined && (typeof from !== "string" || from.length > 2048))) return fail("validation");
    return read(text !== undefined ? { text } : { link: link as string, ...(from ? { from: from as string } : {}) });
  }

  if (typeof board !== "string" || !validId(board)) return fail("validation");
  if (op === "open") return run({ board });
  if (op === "items") {
    const { part, after } = input;
    if (typeof part !== "string" || !validId(part) ||
      (after !== undefined && (typeof after !== "string" || !/^\d{1,9}$/.test(after)))) return fail("validation");
    return run({ board, part, ...(after === undefined ? {} : { after }) });
  }

  if (op === "make" || op === "add") {
    const proposal = op === "make" ? input.proposal : { parts: input.parts };
    if (!proposal || typeof proposal !== "object") return fail("validation");
    const { parts: given, kind, private: hidden, title, doneMeans, date } = proposal as Input;
    const parts = cleanParts(given, isMedicineTask);
    if (!parts) return fail("validation");
    if (op === "add") {
      if (typeof input.batch !== "string" || !validId(input.batch) || !wordsOf(parts).length) return fail("validation");
      return run({ board, batch: input.batch, parts });
    }
    const name = cleanTitle(title);
    const means = cleanMeans(doneMeans);
    if (!name || means === null || !cleanDay(date) || typeof hidden !== "boolean" ||
      // A life area is private, always.
      !(kind === "goal" || (kind === "area" && hidden))) return fail("validation");
    return run({ board, kind, private: hidden, title: name, means, date, parts });
  }

  if (op === "undo") {
    if (typeof input.undo !== "string" || !/^\d{1,18}$/.test(input.undo)) return fail("validation");
    return run({ board, undo: input.undo });
  }

  if (!Number.isSafeInteger(rev) || Number(rev) < 1 || Number(rev) > 2_000_000_000) return fail("validation");
  if (op === "begin" || op === "remove") return run({ board, rev });
  if (op === "edit") {
    const { title, doneMeans, date } = input;
    const change: Input = {};
    if (title !== undefined) change.title = cleanTitle(title);
    if (doneMeans !== undefined) change.means = cleanMeans(doneMeans);
    if (change.title === null || change.means === null) return fail("validation");
    if (date !== undefined) {
      if (!cleanDay(date)) return fail("validation");
      change.date = date;
    }
    if (!Object.keys(change).length) return fail("validation");
    return run({ board, rev, ...change });
  }

  if (typeof item !== "string" || !validId(item)) return fail("validation");
  if (op === "tick" || op === "untick") {
    const { step } = input;
    if (step !== undefined && !(Number.isSafeInteger(step) && Number(step) >= 0 && Number(step) < MAX_STEPS)) return fail("validation");
    return run({ board, item, rev, ...(step === undefined ? {} : { step }) });
  }
  if (op === "count") {
    const { have, total } = input;
    if (!validCount(have, total)) return fail("validation");
    return run({ board, item, rev, have, total });
  }
  if (op === "item") {
    const { title, task } = input;
    const change: Input = {};
    if (title !== undefined) {
      const name = cleanTitle(title);
      if (!name) return fail("validation");
      Object.assign(change, { title: name, medicine: isMedicineTask(name) });
    }
    if (task !== undefined) {
      if (task !== null && (typeof task !== "string" || !validId(task))) return fail("validation");
      change.task = task;
    }
    if (!Object.keys(change).length) return fail("validation");
    return run({ board, item, rev, ...change });
  }
  return fail("validation");
}

/** POST /api/flow/goals, behind its switch. */
export async function goals(request: NextRequest, db: Rpc | undefined, identity: typeof owner): Promise<Response> {
  const spare = request.clone();
  let changed: Response | undefined;
  const response = await flowRoute(
    request,
    async (call) => {
      try {
        return await goalboard(call);
      } catch (error) {
        // "This changed on your other device" comes with the newest state.
        if (error instanceof Changed) changed = reply(error.answer, 409);
        throw error;
      }
    },
    db,
    identity
  );
  if (response.status !== 413) return changed ?? response;
  // Too large to save, and the person is signed in. Words of danger still get help.
  const raw = await readBodyLimited(spare, MAX_READ);
  try {
    const first = raw && help(JSON.parse(raw) ?? {});
    return first ? reply(first) : response;
  } catch {
    return response;
  }
}
