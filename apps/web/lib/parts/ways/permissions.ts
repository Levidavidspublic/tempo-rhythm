import { z } from "zod";
import { concern, conversationRoute } from "../../ai/crisis";
import { line } from "../../ai/dose";

const pages = z.enum(["read_pages", "add_page"]);
export const pageTools = {
  read_pages: ["Read up to ten ordinary pages. Use the last id as after for more.", z.strictObject({ after: z.uuid().optional() })],
  add_page: ["Create a new ordinary page", z.strictObject({
    title: z.string().max(500).refine(s => !!s.trim()),
    body: z.string().max(16000),
  })],
} as const;

// Leave the original strict command schemas in charge of all shared fields.
export function owner<T>(value: unknown, schema: z.ZodType<T>) {
  const data = z.record(z.string(), z.unknown()).parse(value);
  if (data.op === "register" && Array.isArray(data.rights)) {
    const grants = data.rights.filter(right => pages.safeParse(right).success);
    const rights = data.rights.filter(right => !grants.includes(right));
    return { ...schema.parse({ ...data, rights }), pages: z.array(pages).max(2).parse(grants) };
  }
  if (data.op === "send" && "requestId" in data) {
    const { requestId, ...command } = data;
    return { ...schema.parse(command), requestId: z.uuid().parse(requestId) };
  }
  return schema.parse(value);
}

export function localAnswer(text: string, acknowledged = false) {
  const risk = concern(text);
  if (risk === "clear" || (risk === "maybe" && !acknowledged)) return line("emergency", text);
  return conversationRoute(text, []).own;
}
