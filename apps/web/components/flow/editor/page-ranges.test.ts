import { expect, test } from "bun:test";
import { Schema } from "@milkdown/kit/prose/model";
import type { EditorState } from "@milkdown/kit/prose/state";
import { newTaskBlock, tempoFence } from "../../../lib/editor/markdown-model";
import { createPageEditor, pageMarkdown, pageRanges } from "./page-editor";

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

test("only exact Tempo fences become task nodes beside ordinary code examples", async () => {
  const task = tempoFence(newTaskBlock("Call"));
  const body = [
    task.replaceAll("```", "~~~"),
    task.replaceAll("```", "````"),
    task.replaceAll("```", "  ```"),
    task,
  ].join("\n\n");
  const editor = await createPageEditor(body).enableView(false).create();
  try {
    const doc = editor.action(ctx => ctx.get<EditorState>("editorState").doc);
    expect(doc.content.content.map(node => node.type.name)).toEqual([
      "code_block", "code_block", "code_block", "tempo",
    ]);
    expect(editor.action(pageMarkdown)).toBe(body);
  } finally {
    await editor.destroy();
  }
});
