import { expect, test } from "bun:test";
import { Schema } from "@milkdown/kit/prose/model";
import { editorStateCtx } from "@milkdown/kit/core";
import { parseTempoBlocks } from "@tempo/utils";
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

for (const space of ["  ", "\t", " \t "])
  test("spaces at the end of the first line keep a Tempo fence a task " + JSON.stringify(space), async () => {
    const body = tempoFence(newTaskBlock("Call")).trimEnd().replace("json tempo", "json tempo" + space);
    expect(parseTempoBlocks(body).map(part => part.kind)).toEqual(["valid"]);
    const editor = await createPageEditor(body).enableView(false).create();
    try {
      const doc = editor.action(ctx => ctx.get(editorStateCtx).doc);
      expect(doc.firstChild?.type.name).toBe("tempo");
      expect(editor.action(pageMarkdown).trimEnd()).toBe(body);
    } finally {
      await editor.destroy();
    }
  });

test("a json example that only looks like a Tempo fence stays code", async () => {
  for (const info of ["json tempos", "json  tempo", "json tempo x", "json"]) {
    const body = tempoFence(newTaskBlock("Call")).trimEnd().replace("json tempo", info);
    const editor = await createPageEditor(body).enableView(false).create();
    const doc = editor.action(ctx => ctx.get(editorStateCtx).doc);
    expect(doc.firstChild?.type.name, info).toBe("code_block");
    await editor.destroy();
  }
});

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
    const doc = editor.action(ctx => ctx.get(editorStateCtx).doc);
    expect(doc.content.content.map(node => node.type.name)).toEqual([
      "code_block", "code_block", "code_block", "tempo",
    ]);
    expect(editor.action(pageMarkdown)).toBe(body);
  } finally {
    await editor.destroy();
  }
});
