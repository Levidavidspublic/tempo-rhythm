import { Fragment, type Node, Slice } from "@milkdown/kit/prose/model";
import { remarkStringifyOptionsCtx, parserCtx, defaultValueCtx, Editor, editorViewCtx, editorViewOptionsCtx, preserveSourceCtx, rootCtx } from "@milkdown/kit/core";
import { commonmark, emphasisStarInputRule, emphasisUnderscoreInputRule, strongInputRule } from "@milkdown/kit/preset/commonmark";
import { strikethroughInputRule, gfm, taskCheckboxPlugin } from "@milkdown/kit/preset/gfm";
import { clipboard } from "@milkdown/kit/plugin/clipboard";
import { newBlockId } from "../../../lib/editor/markdown-model";
import { history } from "@milkdown/kit/plugin/history";
import { listener, listenerConfigCtx, listenerCtx } from "@milkdown/kit/plugin/listener";
import { $node, $remark, replaceAll, getMarkdown } from "@milkdown/kit/utils";
import { Selection, TextSelection } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { liftListItem } from "@milkdown/kit/prose/schema-list";
import { parseTempoBlocks } from "@tempo/utils";


// Reserve standalone Python-style names for literal text. Other strong
// spans, including **bold**, still use the Markdown parser.
const identifier = /^__[A-Za-z]\w*__$/;
const literalNames = $remark("literalNames", () => () => (tree, file) => {
  for (const paragraph of tree.children) {
    if (paragraph.type !== "paragraph" || paragraph.children.length !== 1) continue;
    const child = paragraph.children[0];
    if (child.type !== "strong" || !child.position) continue;
    const value = String(file).slice(child.position.start.offset, child.position.end.offset);
    if (identifier.test(value)) paragraph.children = [{ type: "text", value }];
  }
});

// Only a root json tempo fence belongs to the page. A code example in a
// quote or a list stays code. Keep the payload out of the editable DOM.
const tempoFences = $remark("tempoFences", () => () => (tree) => {
  for (const child of tree.children) {
    if (child.type === "code" && child.lang === "json" && child.meta === "tempo") {
      Object.assign(child, { type: "tempo" });
    }
  }
});

const tempo = $node("tempo", () => ({
  group: "block",
  atom: true,
  selectable: false,
  attrs: { payload: { default: "" } },
  parseMarkdown: {
    match: node => node.type === "tempo",
    runner: (state, node, type) => { state.addNode(type, { payload: node.value }); },
  },
  toMarkdown: {
    match: node => node.type.name === "tempo",
    runner: (state, node) => {
      state.addNode("code", undefined, node.attrs.payload, { lang: "json", meta: "tempo" });
    },
  },
  toDOM: node => ["div", { "data-tempo": node.attrs.payload }],
  parseDOM: [{
    tag: "div[data-tempo]",
    getAttrs: dom => ({ payload: dom.getAttribute("data-tempo") }),
  }],
}));

function taskView(payload: string, tick?: (id: string) => void) {
  const source = "```json tempo\n" + payload + "\n```";
  const part = parseTempoBlocks(source)[0];
  const dom = document.createElement("div");
  dom.className = "page-tempo";
  if (part?.kind !== "valid") dom.textContent = "This block needs repair. Its original content will be kept.";
  else if (part.block.type === "template") dom.textContent = part.block.data.name;
  else if (part.block.type === "page-meta") dom.hidden = true;
  else {
    const { id, data } = part.block;
    const label = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = data.status === "done";
    box.disabled = !tick;
    box.addEventListener("click", event => {
      // The existing page action saves the change. Reflect it only once
      // confirmed, and leave the old value intact if the write failed.
      event.preventDefault();
      tick?.(id);
    });
    label.append(box, data.title);
    dom.append(label);
  }
  return { dom, stopEvent: () => true };
}

// A cut transfers each task identity once. Copies (including a second
// paste or a paste after undoing the cut) must be independently tickable.
function taskClipboard() {
  const cut = new Set<string>();
  return {
    handleDOMEvents: {
      copy() { cut.clear(); return false; },
      cut(view: EditorView) {
        cut.clear();
        view.state.selection.content().content.descendants(node => {
          if (node.type.name === "tempo") cut.add(node.attrs.payload);
        });
        return false;
      },
    },
    transformPasted(slice: Slice, view: EditorView) {
      const blocks: Node[] = [];
      view.state.doc.descendants(node => {
        if (node.type.name === "tempo") cut.delete(node.attrs.payload);
      });
      slice.content.forEach(node => {
        if (node.type.name === "tempo" && !cut.delete(node.attrs.payload)) {
          const [part, extra] = parseTempoBlocks("```json tempo\n" + node.attrs.payload + "\n```");
          if (!extra && part?.kind === "valid" && part.block.type === "task") {
            const payload = JSON.stringify({ ...JSON.parse(node.attrs.payload), id: newBlockId() });
            node = node.type.create({ payload });
          }
        }
        blocks.push(node);
      });
      return new Slice(Fragment.from(blocks), slice.openStart, slice.openEnd);
    },
  };
}

export const pageMarkdown = getMarkdown();

export function createPageEditor(body: string, root?: HTMLElement, change?: (text: string) => void, tick?: (id: string) => void) {
  const editor = Editor.make()
    .config(ctx => {
      ctx.set(defaultValueCtx, body);
      ctx.set(preserveSourceCtx, true);
      ctx.update(remarkStringifyOptionsCtx, options => {
        const text = options.handlers!.text!;
        return { ...options, handlers: { ...options.handlers,
          text(node, parent, state, info) {
            // Neither a spaced multiplication sign nor a standalone
            // identifier needs escaping in our paragraph grammar.
            if (parent?.type === "paragraph" && parent.children.length === 1 &&
                (identifier.test(node.value) || /^\d+(?: \* \d+)+(?: = \d+)?$/.test(node.value))) return node.value;
            return text(node, parent, state, info);
          },
        } };
      });
    })
    .use(commonmark.filter(rule => rule !== emphasisStarInputRule && rule !== emphasisUnderscoreInputRule && rule !== strongInputRule))
    .use(gfm.filter(rule => rule !== strikethroughInputRule)).use(literalNames).use(tempoFences).use(tempo).use(history);
  if (!root) return editor;
  return editor.use(clipboard).use(taskCheckboxPlugin).use(listener).config(ctx => {
    ctx.set(rootCtx, root);
    ctx.set(listenerConfigCtx, { debounce: 0 });
    ctx.get(listenerCtx).markdownUpdated((ctx, text) => {
      // A hard break at EOF has no following line. A literal trailing
      // backslash would reopen as visible text instead of a line ending.
      let last = ctx.get(editorViewCtx).state.doc.lastChild;
      while (last?.lastChild) last = last.lastChild;
      change?.(last?.type.name === "hardbreak" ? text.replace(/\\\n$/, "\n") : text);
    });
    ctx.set(editorViewOptionsCtx, {
      attributes: { "aria-label": "Page content" },
      ...taskClipboard(),
      handleKeyDown: pageKey,
      handleTextInput: pageInput,
      nodeViews: {
        tempo: node => taskView(node.attrs.payload, tick),
        // Never fetch a remote image while reading a page.
        image: node => {
          const dom = document.createElement("span");
          dom.textContent = node.attrs.alt || "Image";
          return { dom };
        },
      },
    });
  });
}

function pageKey(view: EditorView, event: KeyboardEvent) {
  if (event.isComposing || !view.state.selection.empty) return false;
  const { schema, selection: { $from }, tr } = view.state;
  if (event.ctrlKey && !event.shiftKey && (event.key === "Home" || event.key === "End")) {
    const selection = event.key === "Home" ? Selection.atStart(tr.doc) : Selection.atEnd(tr.doc);
    view.dispatch(tr.setSelection(selection).scrollIntoView());
    return true;
  }
  const parent = $from.parent;
  if (event.key === "Backspace" && !parent.content.size && $from.node(-1)?.type.name === "list_item") {
    return liftListItem(schema.nodes.list_item)(view.state, view.dispatch);
  }
  if (event.key !== "Enter") return false;
  if (parent.type.name === "code_block") {
    if (!event.metaKey && !event.ctrlKey) {
      view.dispatch(tr.insertText("\n").scrollIntoView());
      return true;
    }
    return false;
  }
  if (parent.type.name !== "paragraph") return false;
  const before = parent.textBetween(0, $from.parentOffset, "", "\n");
  const marker = /(?:^|\n)(?:```|~~~)([\w.+-]*)$/.exec(before);
  if (!marker) return false;
  if ($from.depth !== 1) {
    if ($from.depth !== 3 || $from.node(-1).type.name !== "list_item" || marker.index ||
        $from.parentOffset !== parent.content.size || $from.parent !== $from.node(-1).firstChild) return false;
    return liftListItem(schema.nodes.list_item)(view.state, lifted => {
      const start = lifted.selection.$from.before();
      const block = schema.node("code_block", { language: marker[1] });
      lifted.replaceWith(start, lifted.selection.$from.after(), block);
      view.dispatch(lifted.setSelection(TextSelection.create(lifted.doc, start + 1)).scrollIntoView());
    });
  }
  // Until Enter the opener is ordinary text, so Backspace has nothing
  // synthetic to undo. Replace just this paragraph, including a soft split.
  const start = $from.before();
  const prefix = marker.index ? [parent.cut(0, marker.index)] : [];
  const block = schema.node("code_block", { language: marker[1] });
  const suffix = parent.cut($from.parentOffset);
  tr.replaceWith(start, $from.after(), [...prefix, block, ...(suffix.content.size ? [suffix] : [])]);
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, start + (prefix[0]?.nodeSize ?? 0) + 1)).scrollIntoView());
  return true;
}

function pageInput(view: EditorView, from: number, to: number, text: string) {
  if (from !== to || view.composing) return false;
  const { schema, doc, tr } = view.state;
  const pos = doc.resolve(from);
  const parent = pos.parent;
  if (parent.type.name === "code_block" && pos.parentOffset === parent.content.size &&
      (text === "`" || text === "~") && ("\n" + parent.textContent).endsWith("\n" + text.repeat(2))) {
    // Consume a typed closing line and leave the caret outside the fence.
    tr.delete(Math.max(pos.start(), from - 3), from);
    const after = tr.mapping.map(pos.after());
    const next = Selection.findFrom(tr.doc.resolve(after), 1, true);
    if (!next) tr.insert(after, schema.node("paragraph"));
    view.dispatch(tr.setSelection(next ?? TextSelection.create(tr.doc, after + 1)).scrollIntoView());
    return true;
  }
  if (parent.type.name !== "paragraph" || pos.depth !== 1 || text !== " ") return false;
  const before = parent.textBetween(0, pos.parentOffset, "", "\n");
  const marker = /\n([-*+]) \[([ xX])\]$/.exec(before);
  if (!marker) return false;
  const item = schema.node("list_item", { checked: marker[2] !== " " }, parent.cut(pos.parentOffset));
  const list = schema.node("bullet_list", { marker: marker[1] }, item);
  const prefix = parent.cut(0, marker.index);
  tr.replaceWith(pos.before(), pos.after(), [prefix, list]);
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, pos.before() + prefix.nodeSize + 3)).scrollIntoView());
  return true;
}

export function appendBlock(editor: Editor, checklist: boolean) {
  editor.action(ctx => {
    const view = ctx.get(editorViewCtx);
    const { schema, doc, tr } = view.state;
    const paragraph = schema.node("paragraph");
    const block = checklist
      ? schema.node("bullet_list", { marker: "-" }, schema.node("list_item", { checked: false }, paragraph))
      : paragraph;
    tr.insert(doc.content.size, block);
    view.dispatch(tr.setSelection(Selection.atEnd(tr.doc)).scrollIntoView());
    view.focus();
  });
}

// A handle belongs to a top-level block or to one whole list item, including
// its nested lists. Never split the text or parse Markdown during a move.
function units(doc: Node) {
  const result: { node: Node; list?: Node; pos: number }[] = [];
  doc.forEach((node, pos) => {
    if (node.type.name === "bullet_list" || node.type.name === "ordered_list") {
      node.forEach((item, offset) => {
        result.push({ node: item, list: node, pos: pos + 1 + offset });
      });
    } else result.push({ node, pos });
  });
  return result;
}

export async function mountPage(body: string, root: HTMLElement, change: (value: string) => void, tick: (id: string) => void) {
  const editor = await createPageEditor(body, root, change, tick).create();
  const view = editor.action(ctx => ctx.get(editorViewCtx));
  return {
    destroy: () => editor.destroy(),
    add: (check: boolean) => appendBlock(editor, check),
    load(value: string, previous: string | null) {
      // The page picker and task button append Markdown. Insert parsed nodes
      // so even an empty paragraph before a task remains available to type in.
      if (previous !== null && value.startsWith(previous + "\n")) {
        const extra = editor.action(ctx => ctx.get(parserCtx)(value.slice(previous.length)));
        const { tr, doc } = view.state;
        const typingArea = doc.lastChild?.type.name === "paragraph" && !doc.lastChild.content.size &&
          (doc.childCount === 1 || doc.child(doc.childCount - 2).type.name === "code_block");
        const end = doc.content.size;
        view.dispatch(tr.replaceWith(typingArea ? end - 2 : end, end, extra.content));
      } else editor.action(replaceAll(value, true));
    },
    handles() {
      const top = root.getBoundingClientRect().top;
      return units(view.state.doc).map(({ pos }) => {
        const el = view.nodeDOM(pos);
        return el instanceof HTMLElement && !el.hidden ? el.getBoundingClientRect().top - top : null;
      });
    },
    move(from: number, to: number) {
      const { doc, tr } = view.state;
      const blocks = units(doc);
      if (!blocks[from] || !blocks[to] || from === to) return;
      blocks.splice(to, 0, ...blocks.splice(from, 1));
      const next: Node[] = [];
      let previous: Node | undefined;
      for (const { node, list } of blocks) {
        if (list && list === previous) {
          const last = next[next.length - 1];
          next[next.length - 1] = last.copy(last.content.append(Fragment.from(node)));
        } else next.push(list ? list.copy(Fragment.from(node)) : node);
        previous = list;
      }
      view.dispatch(tr.replaceWith(0, doc.content.size, next));
    },
  };
}
