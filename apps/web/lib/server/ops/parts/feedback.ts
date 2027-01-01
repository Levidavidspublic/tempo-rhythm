import type { NextRequest } from "next/server";
import { z } from "zod";
import { concern } from "../../../ai/crisis";
import { states } from "../../../parts/feedback/model";
import { pieces, readWords, takesWords } from "../../help-door";
import { owner, reply, rpc } from "../connect";

const id = z.string().uuid();
const size = z.number().int().min(1).max(32768);
const pos = z.number().int().min(-65536).max(65536);
const sentence = z
  .string()
  .trim()
  .min(1)
  .max(1000)
  .refine((s) => !s.includes("\0"));
const body = z.discriminatedUnion("op", [
  z.strictObject({ uid: id, op: z.enum(["mine", "inbox", "counts"]) }),
  z.strictObject({ uid: id, op: z.literal("undo"), id }),
  z.strictObject({
    uid: id,
    op: z.literal("answer"),
    id,
    state: z.enum(states),
    answer: z.union([sentence, z.literal("")]),
  }),
  z.strictObject({
    uid: id,
    op: z.literal("send"),
    report: z.strictObject({
      id,
      words: sentence,
      kind: z.enum(["off", "like"]),
      consent: z.boolean(),
      page: z.string().regex(/^[a-zA-Z0-9_-]{1,60}$/),
      width: size,
      height: size,
      version: z.string().regex(/^[a-zA-Z0-9._-]{1,50}$/),
      error: z.enum(["script", "promise", "none"]),
      picture: z.array(z.union([
        z.tuple([pos, pos, pos, pos, z.enum(["line", "panel", "cover"])]),
        z.tuple([pos, pos, size, size, z.enum(["paint", "edge", "blur"]),
          z.string().regex(/^#[0-9a-f]{6}([0-9a-f]{2})?$/), z.number().int().min(0).max(32768)]),
      ])).max(750),
    }),
  }),
]);

/** Every text the person may have written, also from a message that is cut off or not valid. */
function spoken(raw: string) {
  const found: string[] = [];
  const visit = (value: unknown, key = "") => {
    if (typeof value === "string") {
      if (key === "words" || key === "answer") found.push(value);
    } else if (value && typeof value === "object")
      for (const [name, inner] of Object.entries(value))
        visit(inner, Array.isArray(value) ? key : name);
  };
  try {
    visit(JSON.parse(raw));
  } catch {
    // The closing quote may be missing: the text can run past the limit.
    for (const [, text] of raw.matchAll(/"(?:words|answer)"\s*:\s*"([^"\\]*(?:\\[\s\S][^"\\]*)*)/g))
      found.push(
        text.replace(/\\(?:u([0-9a-f]{4})|([\s\S]))/gi, (_, code, letter) =>
          code ? String.fromCharCode(parseInt(code, 16)) : /[nrtbf]/.test(letter) ? " " : letter
        )
      );
  }
  return found;
}

/** Words of danger of this address. The form asks first about words that can mean something else, so they may pass. */
const danger = (raw: string) =>
  spoken(raw).some((words) => [...pieces(words)].some((piece) => concern(piece) === "clear"));

async function answerFeedback(request: NextRequest, identify = owner, db = rpc) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK !== "1")
    return new Response(null, { status: 404 });
  // Keep the bounded prefix for the help door even when the stream breaks or overflows.
  const refuse = async (status: number) => {
    await readWords(request, 256 * 1024, false, () => {});
    return reply({}, status);
  };
  if (
    request.headers.get("x-tempo-session") !== "1" ||
    request.headers.get("sec-fetch-site") === "cross-site" ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return refuse(403);
  let u: string | null;
  try {
    u = await identify(request);
  } catch {
    return refuse(503);
  }
  if (!u) return refuse(403);
  try {
    let broke = false;
    const raw = await readWords(request, 90000, true, (off) => { broke = off; });
    // The door puts help before every refusal. Words of danger are not kept either.
    if (raw === null) return reply({}, broke ? 503 : 413);
    if (danger(raw)) return reply({ help: true }, 422);
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      return reply({}, 400);
    }
    const parsed = body.safeParse(data);
    if (!parsed.success) return reply({}, 400);
    const { uid, op, ...fields } = parsed.data;
    if (u !== uid || (op === "counts" && u !== process.env.TEMPO_FEEDBACK_RESEARCH_ID))
      return reply({}, 403);
    const a = "report" in fields ? fields.report : fields;
    const result = await db("part_feedback_op", { u, op, a });
    if (result.error) return reply({}, result.error === "limit" ? 429 : 403);
    return reply(result);
  } catch {
    return reply({}, 503);
  }
}
/** The form knows one sign for help, whatever else is wrong with the message. */
export const feedback = takesWords(answerFeedback, (raw) => danger(raw) ? reply({ help: true }, 422) : null);
