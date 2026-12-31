import type { NextRequest } from "next/server";
import { concern } from "../../../ai/crisis";
import { phrases, requestData } from "../../../parts/roadmap/model";
import { readWords, takesWords } from "../../help-door";
import { owner, reply, rpc } from "../connect";

async function answerRoadmap(request: NextRequest, identify = owner, db = rpc) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_ROADMAP !== "1")
    return new Response(null, { status: 404 });
  if (
    request.headers.get("x-tempo-session") !== "1" ||
    request.headers.get("sec-fetch-site") === "cross-site" ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return reply({}, 403);
  try {
    const u = await identify(request);
    if (!u) return reply({}, 403);
    const raw = await readWords(request, 131072);
    if (raw === null) return reply({}, 413);
    const parsed = requestData.safeParse(JSON.parse(raw));
    if (!parsed.success) return reply({}, 400);
    const data = parsed.data;
    if ("uid" in data && data.uid !== u) return reply({}, 403);
    if (data.op === "save") {
      const lines = data.kind === "wish" ? [data.content.words] : phrases(data.content);
      if ([...lines, lines.join(" ")].some((s) => concern(s) === "clear"))
        return reply({ help: true }, 422);
    }
    const result = await db("part_roadmap_op", { u, op: data.op, a: data });
    if (result.error)
      return reply({}, result.error === "conflict" ? 409 : result.error === "missing" ? 404 : 403);
    return reply({ ...result, uid: u });
  } catch (error) {
    return reply({}, error instanceof SyntaxError ? 400 : 503);
  }
}
export const roadmap = takesWords(answerRoadmap);
