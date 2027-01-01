import { Fragment, type Node, Slice } from "@milkdown/kit/prose/model";
import { remarkStringifyOptionsCtx, parserCtx, defaultValueCtx, Editor, editorViewCtx, editorViewOptionsCtx, preserveSourceCtx, rootCtx } from "@milkdown/kit/core";
import { commonmark, emphasisStarInputRule, emphasisUnderscoreInputRule, strongInputRule } from "@milkdown/kit/preset/commonmark";
import { strikethroughInputRule, gfm, taskCheckboxPlugin } from "@milkdown/kit/preset/gfm";
import { clipboard } from "@milkdown/kit/plugin/clipboard";
import { newBlockId } from "../../../lib/editor/markdown-model";
import { closeHistory } from "@milkdown/kit/prose/history";
import { history } from "@milkdown/kit/plugin/history";
import { listener, listenerConfigCtx, listenerCtx } from "@milkdown/kit/plugin/listener";
import { $node, $remark, replaceAll, getMarkdown } from "@milkdown/kit/utils";
import { type EditorState, Selection, TextSelection } from "@milkdown/kit/prose/state";
import { displayTitle } from "../../../lib/i18n/ranges";
import { Decoration, DecorationSet, type EditorView } from "@milkdown/kit/prose/view";
import { liftListItem } from "@milkdown/kit/prose/schema-list";
import { parseTempoBlocks } from "@tempo/utils";
import { type AtRoot, splitAt } from "../../../lib/parts/links/text";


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
    tag: "[data-tempo]",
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
    label.addEventListener("mousedown", event => {
      if (document.activeElement === label.closest(".ProseMirror")) event.preventDefault();
    });
    label.append(box, data.title);
    dom.append(label);
  }
  return { dom, stopEvent: () => true };
}

function blockId(payload: string) {
  const [part, extra] = parseTempoBlocks("```json tempo\n" + payload + "\n```");
  if (!extra && part?.kind === "valid") return part.block.id;
}

// Lift an atom out through each containing list/quote, preserving the
// siblings on both sides. A split list item may need a leading paragraph.
function rootBlocks(node: Node): Node[] {
  if (node.isLeaf || node.isTextblock) return [node];
  const result: Node[] = [];
  let children: Node[] = [];
  function flush() {
    if (!children.length) return;
    const wrapped = node.type.createAndFill(node.attrs, children, node.marks);
    if (wrapped) result.push(wrapped);
    children = [];
  }
  for (const child of node.children.flatMap(rootBlocks)) {
    if (child.type.name === "tempo") {
      flush();
      result.push(child);
    } else children.push(child);
  }
  flush();
  return result;
}

// Both clipboard representations come here before ProseMirror can fit an
// open slice into a list. Leave normal Markdown and HTML to Milkdown.
export function pagePaste(state: EditorState, text: string, rich: Slice | null,
  cut: Set<string>, parse: (source: string) => Node) {
  const { $from } = state.selection;
  if ($from.parent.type.spec.code) return null;
  if (!rich && text && !/[\r\n`*_~[\]<>\\&]|^\s*(?:#{1,6}|[-+>]|\d+[.)])(?:\s|$)|https?:\/\//i.test(text))
    return state.tr.insertText(text);

  const nested = $from.depth > 1;
  const item = nested && $from.node(-1).type.name === "list_item" ? $from.node(-1) : null;
  if (!rich && !text.includes("json tempo") && !(nested && /[\r\n]/.test(text)) && !item) return null;
  const content = rich?.content ?? parse(text).content;
  const task = hasTask(content);
  const lists = item && content.content.some(isList);
  if (!lists && !task && !(nested && content.childCount > 1 && content.firstChild?.type.name === "heading")) return null;

  // Deleting an entire list can also remove its wrapper or move the caret
  // up to its parent. Replace complete siblings in place in that case.
  const items = lists && !task && content.childCount === 1 ? content.firstChild!.content : null;
  if (items && !state.selection.empty) {
    const { $to } = state.selection;
    const range = $from.blockRange($to, isList);
    if (range && $from.pos === range.start + 2 && $to.pos === range.end - 2) {
      const tr = state.tr.replaceWith(range.start, range.end, items);
      return tr.setSelection(Selection.near(tr.doc.resolve(range.start + items.size), -1));
    }
  }

  // Deleting selected words leaves the caret beside the remaining text.
  // Whole selected lines leave an empty item, which the paste replaces.
  const tr = state.tr.deleteSelection();
  const pos = tr.selection.$from;
  const inItem = pos.depth > 1 && pos.node(-1).type.name === "list_item";
  const empty = inItem && pos.node(-1).childCount === 1 && !pos.parent.content.size;
  if (items && inItem) {
    const at = pos.parentOffset ? pos.after(-1) : pos.before(-1);
    tr.replaceWith(at, empty ? pos.after(-1) : at, items);
    return tr.setSelection(Selection.near(tr.doc.resolve(at + items.size), -1));
  }

  const taken = new Set<string>();
  state.doc.descendants(node => {
    if (node.type.name !== "tempo") return;
    const id = blockId(node.attrs.payload);
    if (id) taken.add(id);
  });
  const blocks = content.content.flatMap(rootBlocks).map(node => {
    if (node.type.name !== "tempo") return node;
    const { payload } = node.attrs;
    const id = blockId(payload);
    if (!id) return node;
    if (cut.delete(payload) && !taken.has(id)) {
      taken.add(id);
      return node;
    }
    let fresh = newBlockId();
    while (taken.has(fresh)) fresh = newBlockId();
    taken.add(fresh);
    return node.type.create({ payload: JSON.stringify({ ...JSON.parse(payload), id: fresh }) });
  });
  const fragment = Fragment.from(blocks);
  if (pos.depth <= 1) return tr.replaceSelection(new Slice(fragment, 0, 0));

  // Mixed blocks need their own space between two lists. Keep children
  // with their parent and omit the empty item left by a replacement.
  // In a tight parent item a paragraph would reopen as part of the
  // previous line. Lift it with the list, just like a task below.
  const lift = task || content.content.some(node => node.type.name === "paragraph");
  if (lists && inItem && (!lift || pos.depth === 3)) {
    const list = pos.node(-2);
    const start = pos.start(-2);
    const at = (pos.parentOffset ? pos.after(-1) : pos.before(-1)) - start;
    const end = empty ? pos.after(-1) - start : at;
    const parts = [...blocks];
    if (at) parts.unshift(list.cut(0, at));
    if (end < list.content.size) parts.push(list.cut(end));
    tr.replaceWith(pos.before(-2), pos.after(-2), parts);
    const caret = (at ? start + at + 1 : start - 1) + fragment.size;
    return tr.setSelection(Selection.near(tr.doc.resolve(caret), -1));
  }

  // Leave the enclosing item intact, splitting its list before later items.
  let at = pos.after(1);
  if (pos.node(2).type.name === "list_item" && pos.after(2) < pos.end(1)) {
    tr.split(pos.after(2));
    at = pos.after(2) + 1;
  }
  tr.insert(at, fragment);
  return tr.setSelection(Selection.near(tr.doc.resolve(at + fragment.size), -1));
}

export function hasTask(content: Fragment) {
  let found = false;
  content.descendants(node => {
    // All Tempo atoms need root placement, even unrecognised payloads.
    if (node.type.name === "tempo") found = true;
  });
  return found;
}

// Milkdown reads task state from the list item. Translate native inputs
// before ProseMirror discards form controls, keeping nested items separate.
export function checklistHTML(html: string) {
  if (!/<input\b|aria-checked|font-family:\s*monospace/i.test(html)) return html;
  const template = document.createElement("template");
  template.innerHTML = html;
  // Chromium copies a standalone inline <code> as a monospace span.
  const span = template.content.querySelector("span");
  if (span?.style.fontFamily === "monospace" && !span.childElementCount &&
      span.parentNode === template.content && template.content.childElementCount === 1) {
    const code = document.createElement("code");
    code.textContent = span.textContent;
    span.replaceWith(code);
  }
  const boxes = 'input[type="checkbox"], [role="checkbox"][aria-checked]';
  for (const box of template.content.querySelectorAll<HTMLElement>(boxes)) {
    if (box.closest("[data-tempo]")) continue;
    let item = box.closest("li");
    if (!item) {
      const line = box.closest("p,div") ?? box.closest("label");
      if (!line || box.closest("table") || line.querySelectorAll(boxes).length !== 1 ||
          line.querySelector("address,article,aside,blockquote,details,dialog,div,dl,fieldset,figure,footer,form,h1,h2,h3,h4,h5,h6,header,hr,main,nav,ol,p,pre,section,table,ul")) continue;
      const list = document.createElement("ul");
      line.replaceWith(list);
      item = list.appendChild(document.createElement("li"));
      item.append(line);
    }
    for (const image of item.querySelectorAll('img[alt="checked" i], img[alt="unchecked" i]'))
      if (image.closest("li") === item) image.remove();
    item.dataset.itemType = "task";
    item.dataset.checked = String(box instanceof HTMLInputElement ? box.checked : box.getAttribute("aria-checked") === "true");
    item.dataset.listType = item.parentElement?.tagName === "OL" ? "ordered" : "bullet";
    if (box instanceof HTMLInputElement) box.remove();
  }
  return template.innerHTML;
}

function isList(node: Node) {
  return node.type.name === "bullet_list" || node.type.name === "ordered_list";
}

export function checklistSelection(slice: Slice, { $from, $to }: Selection) {
  // A text selection never owns its containing item, even from Home to End.
  if ($from.sameParent($to) && $from.parent.type.name === "paragraph") {
    const inline = $from.parent.content.cut($from.parentOffset, $to.parentOffset);
    return new Slice(inline, 0, 0);
  }
  // Start at the shared list so copying nested siblings omits their ancestors.
  const list = $from.node($from.sharedDepth($to.pos));
  if (isList(list)) {
    let items = $from.doc.slice($from.pos, $to.pos).content;
    // An open ancestor containing only a sublist contributes no line of its own.
    while (items.firstChild?.childCount === 1 && isList(items.firstChild.firstChild!)) {
      items = items.firstChild.firstChild!.content.append(items.cut(items.firstChild.nodeSize));
    }
    return new Slice(Fragment.from(list.copy(items)), 0, 0);
  }
  return slice;
}

// Keep the normal Markdown and HTML handlers for inline text. At the root,
// close a list together with its neighbouring blocks so neither open end
// can merge into the paragraph or heading at the caret.
export function clipboardPaste(...args: Parameters<typeof pagePaste>) {
  const handled = pagePaste(...args);
  if (handled) return handled;
  const [state, text, rich, , parse] = args;
  const { $from } = state.selection;
  if ($from.depth !== 1 || !["paragraph", "heading"].includes($from.parent.type.name)) return null;
  const content = rich?.content ?? parse(text).content;
  return content.content.some(isList) ? state.tr.replaceSelection(new Slice(content, 0, 0)) : null;
}

function taskClipboard(parse: (source: string) => Node, refuse?: (y: number) => void, claimed?: (id: string) => boolean) {
  let plain = false;
  let localCut: string | undefined;
  return {
    transformCopied: (slice: Slice, view: EditorView) => checklistSelection(slice, view.state.selection),
    transformPastedHTML: checklistHTML,
    handleDOMEvents: {
      cut(view: EditorView, event: ClipboardEvent) {
        const slice = view.state.selection.content();
        if (!event.clipboardData || !view.editable || !hasTask(slice.content)) return false;
        // The editor can unmount between cut and paste. Carry the intent
        // alongside ProseMirror's normal HTML, never on a copy or drag.
        const { dom, text } = view.serializeForClipboard(slice);
        event.clipboardData.setData("text/html", dom.innerHTML);
        event.clipboardData.setData("text/plain", text);
        localCut = newBlockId();
        event.clipboardData.setData("application/x-tempo-cut", localCut);
        event.preventDefault();
        view.dispatch(view.state.tr.deleteSelection().scrollIntoView().setMeta("uiEvent", "cut"));
        return true;
      },
    },
    transformPasted(slice: Slice, _view: EditorView, asText: boolean) {
      plain = asText;
      return slice;
    },
    handleDrop(_view: EditorView, event: DragEvent, slice: Slice) {
      // Consume the drop before ProseMirror deletes the source selection.
      if (!hasTask(slice.content)) return false;
      refuse?.(event.clientY);
      return true;
    },
    handlePaste(view: EditorView, event: ClipboardEvent, slice: Slice) {
      const data = event.clipboardData;
      if (!data || !view.editable || view.state.selection.$from.parent.type.spec.code) return false;
      const text = data.getData("text/plain");
      const rich = !plain && data.getData("text/html") ? slice : null;
      const cut = new Set<string>();
      const transfer = data.getData("application/x-tempo-cut");
      if (rich && transfer) {
        rich.content.descendants(node => {
          if (node.type.name !== "tempo") return;
          const id = blockId(node.attrs.payload);
          // Imported notes may already contain the same block id. Within
          // this editor only the live document can claim its original.
          if (id && (transfer === localCut || !claimed?.(id))) cut.add(node.attrs.payload);
        });
      }
      // Even a rapid cut and paste must undo in two separate steps.
      view.dispatch(closeHistory(view.state.tr));
      const tr = clipboardPaste(view.state, text, rich, cut, parse);
      if (tr) {
        view.dispatch(tr.setMeta("paste", true).setMeta("uiEvent", "paste").scrollIntoView());
        return true;
      }
      return false;
    },
  };
}

export const pageMarkdown = getMarkdown();

// Apply the same isolation as titles, but keep the document and its offsets
// unchanged for Markdown serialization, selection, clipboard and undo.
export function pageRanges(doc: Node) {
  const ranges: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (!node.text) return;
    const displayed = displayTitle(node.text);
    if (displayed === node.text) return;
    let added = 0;
    for (const match of displayed.matchAll(/\u2066([^\u2069]+)\u2069/g)) {
      const from = pos + match.index - added;
      ranges.push(Decoration.inline(from, from + match[1].length, {
        dir: "ltr", style: "unicode-bidi: isolate",
      }));
      added += 2;
    }
  });
  return DecorationSet.create(doc, ranges);
}

// A saved "@Name" looks like a link. The text itself stays these plain words.
export function pageLinks(doc: Node, names: AtRoot["tempoNames"]) {
  const links: Decoration[] = [];
  if (names?.live.size) doc.descendants((node, pos, parent) => {
    if (!node.text?.includes("@") || parent?.type.spec.code) return;
    let at = pos;
    for (const { text, name } of splitAt(node.text, names.all)) {
      if (name && names.live.has(name)) links.push(Decoration.inline(at, at + text.length, { "data-at": name }));
      at += text.length;
    }
  });
  return links;
}

export function createPageEditor(body: string, root?: HTMLElement, change?: (text: string) => void, tick?: (id: string) => void, refuse?: (y: number) => void, claimed?: (id: string) => boolean) {
  const editor = Editor.make()
    .config(ctx => {
      ctx.set(defaultValueCtx, body);
      ctx.set(preserveSourceCtx, true);
      ctx.update(remarkStringifyOptionsCtx, options => {
        const text = options.handlers!.text!;
        return { ...options, handlers: { ...options.handlers,
          text(node, parent, state, info) {
            // CommonMark strips raw boundary spaces, including a run
            // before a mark or a paragraph containing only spaces.
            let escaped = text(node, parent, state, info);
            if (parent?.children[0] === node) escaped = escaped.replace(/^ /, "&#x20;");
            if (parent?.children.at(-1) === node) escaped = escaped.replace(/ $/, "&#x20;");
            return escaped;
          },
        } };
      });
    })
    .use(commonmark.filter(rule => rule !== emphasisStarInputRule && rule !== emphasisUnderscoreInputRule && rule !== strongInputRule))
    .use(gfm.filter(rule => rule !== strikethroughInputRule)).use(tempoFences).use(tempo).use(history);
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
      decorations: ({ doc }) => process.env.NEXT_PUBLIC_TEMPO_PART_LINKS === "1"
        ? pageRanges(doc).add(doc, pageLinks(doc, (root as AtRoot).tempoNames)) : pageRanges(doc),
      ...taskClipboard(text => ctx.get(parserCtx)(text), refuse, claimed),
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

export async function mountPage(body: string, root: HTMLElement, change: (value: string) => void, tick: (id: string) => void, refuse: (y: number) => void, claimed?: (id: string) => boolean) {
  const editor = await createPageEditor(body, root, change, tick, refuse, claimed).create();
  const view = editor.action(ctx => ctx.get(editorViewCtx));
  if (process.env.NEXT_PUBLIC_TEMPO_PART_STYLE === "1" || process.env.NEXT_PUBLIC_TEMPO_PART_LINKS === "1") Object.assign(view.dom, { tempoWritingView: view });
  return {
    destroy: () => editor.destroy(),
    add: (check: boolean) => appendBlock(editor, check),
    load(value: string, previous: string | null) {
      // A tick from another view is not an edit to undo. Patch attributes
      // in place, preserving selection, empty paragraphs and history.
      if (previous !== null) {
        const before = parseTempoBlocks(previous);
        const after = parseTempoBlocks(value);
        const patches = new Map<string, string>();
        if (before.length === after.length && after.every((part, i) => {
          const old = before[i];
          if (part.source === old.source) return true;
          if (part.kind !== "valid" || old.kind !== "valid" || part.block.type !== "task" ||
              old.block.type !== "task" || part.block.id !== old.block.id) return false;
          patches.set(part.block.id, part.source.trimEnd().split(/\r?\n/).slice(1, -1).join("\n"));
          return true;
        })) {
          const { doc, tr } = view.state;
          doc.forEach((node, pos) => {
            if (node.type.name !== "tempo") return;
            const id = blockId(node.attrs.payload);
            if (id && patches.has(id)) {
              tr.setNodeAttribute(pos, "payload", patches.get(id));
              patches.delete(id);
            }
          });
          if (!patches.size) {
            view.dispatch(tr.setMeta("addToHistory", false));
            return;
          }
        }
      }
      // The page picker and task button append Markdown. Insert parsed nodes
      // so even an empty paragraph before a task remains available to type in.
      if (previous !== null && value.startsWith(previous + "\n")) {
        // A continuation may change the last paragraph, list or table.
        const parse = editor.action(ctx => ctx.get(parserCtx));
        const before = parse(previous);
        const after = parse(value);
        if (after.childCount <= before.childCount ||
            !before.content.content.every((node, i) => node.eq(after.child(i)))) {
          editor.action(replaceAll(value, true));
          return;
        }
        const extra = after.content.cut(before.content.size);
        const { tr, doc } = view.state;
        const typingArea = doc.lastChild?.type.name === "paragraph" && !doc.lastChild.content.size &&
          (doc.childCount === 1 || doc.child(doc.childCount - 2).type.name === "code_block");
        const end = doc.content.size;
        view.dispatch(tr.replaceWith(typingArea ? end - 2 : end, end, extra));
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
