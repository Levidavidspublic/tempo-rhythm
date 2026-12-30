import { expect, test } from "bun:test";
import { Schema } from "@milkdown/kit/prose/model";
import { pageRanges } from "./page-editor";

const schema = new Schema({ nodes: { doc: { content: "text*" }, text: {} } });

for (const text of ["موعد 11:45-13:30", "פגישה 11:45–13:30", "موعد 11:45—13:30"]) {
  test("Page content isolates ranges without editing " + text, () => {
    const doc = schema.node("doc", null, schema.text(text));
    const ranges = pageRanges(doc).find();
    expect(ranges).toHaveLength(1);
    expect(ranges[0].from).toBe(text.indexOf("11:45"));
    expect(ranges[0].to).toBe(text.length);
    expect(doc.textContent).toBe(text);
  });
}
