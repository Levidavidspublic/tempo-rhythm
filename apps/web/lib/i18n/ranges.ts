import { useState, type ChangeEvent, type CompositionEvent } from "react";
import { flushSync } from "react-dom";

// Display only. Isolate the whole interval so an RTL run cannot reorder
// the two numbers around the neutral separator.
const rtl = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;
const interval = /\p{Nd}+(?:[.:/,٫٬]\p{Nd}+)*(?:[ \t]*[-–—−‑][ \t]*\p{Nd}+(?:[.:/,٫٬]\p{Nd}+)*)+/gu;
const start = "\u2066";
const end = "\u2069";

export function isolateRanges(text: string) {
  if (!rtl.test(text) || !/[-–—−‑]/.test(text)) return text;
  return text.replace(interval, (range, index) =>
    text[index - 1] === start && text[index + range.length] === end ? range : start + range + end
  );
}

// Preserve existing directional marks in imported titles. Only editors that
// added display delimiters have anything to undo.
export function displayTitle(title: string) {
  return title.includes(start) || title.includes(end) ? title : isolateRanges(title);
}
export function editedTitle(original: string, value: string) {
  return displayTitle(original) === original ? value : value.replace(/[\u2066\u2069]/g, "");
}

// Covers rendered strings in portals, notifications and streamed messages.
// Keep React's node identities. Never touch form values or editor documents.
export function watchRanges() {
  const view = document.defaultView;
  if (!view?.MutationObserver || !document.createTreeWalker) return;
  const { Text, NodeFilter, MutationObserver } = view;
  const update = (node: Node) => {
    if (!(node instanceof Text) || !rtl.test(node.data)) return;
    if (node.parentElement?.closest("script,style,textarea,option,[contenteditable],code,pre")) return;
    const next = isolateRanges(node.data);
    if (next !== node.data) node.data = next;
  };
  function scan(root: Node) {
    if (root instanceof Text) return update(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) update(walker.currentNode);
  }
  scan(document.body);
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === "characterData") update(record.target);
      else record.addedNodes.forEach(scan);
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  return () => observer.disconnect();
}

// The native caret counts display-only isolates. Translate through the plain
// draft when React adds or removes a pair in the middle of a field.
export function rangeEdit(original: string, field: HTMLInputElement | HTMLTextAreaElement, inputType: string) {
  const { selectionStart, selectionEnd, selectionDirection } = field;
  const offset = selectionStart ?? field.value.length;
  let value = editedTitle(original, field.value);
  let caret = editedTitle(original, field.value.slice(0, offset)).length;
  let until = editedTitle(original, field.value.slice(0, selectionEnd ?? offset)).length;
  // A deletion at a range boundary can consume only the invisible delimiter.
  if (value === original && field.value !== displayTitle(original) &&
    (inputType === "deleteContentBackward" || inputType === "deleteContentForward")) {
    const backward = inputType === "deleteContentBackward";
    const index = backward ? caret - 1 : caret;
    const segment = new Intl.Segmenter().segment(value).containing(index);
    if (segment) {
      caret = until = segment.index;
      value = value.slice(0, caret) + value.slice(caret + segment.segment.length);
    }
  }
  const next = displayTitle(value);
  if (next !== field.value) {
    const position = (index: number) => {
      let pos = Math.min(index, value.length);
      if (next !== value) {
        for (let i = 0; i < pos; i++) {
          if (next[i] === start || next[i] === end) pos++;
        }
        if (next[pos] === end) pos++;
      }
      return pos;
    };
    const from = position(caret);
    const to = position(until);
    queueMicrotask(() => {
      if (field.value === next && field === document.activeElement)
        field.setSelectionRange(from, to, selectionDirection ?? "none");
    });
  }
  return value;
}

// Keep the native composing buffer intact while still forwarding every edit
// to draft storage and help detection. Format only after the IME releases it.
export function useRangeEditor(original: string, change: (plain: string) => void) {
  const [buffer, setBuffer] = useState<{ raw: string; plain: string } | null>(null);
  // Enter can submit without compositionend. Retire the native text when
  // the parent clears or replaces the draft it belongs to.
  if (buffer && buffer.plain !== original) setBuffer(null);
  return {
    value: buffer?.raw ?? displayTitle(original),
    onCompositionEnd(event: CompositionEvent<HTMLInputElement | HTMLTextAreaElement>) {
      // Firefox exposes the committed value here before the final input event.
      // Publish it with the buffer reset so React cannot restore a partial word.
      const committed = rangeEdit(original, event.currentTarget, "insertFromComposition");
      flushSync(() => {
        if (committed !== original) change(committed);
        setBuffer(null);
      });
    },
    onChange(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
      const field = event.currentTarget;
      const input = event.nativeEvent as InputEvent;
      if (input.isComposing) {
        const plain = editedTitle(original, field.value);
        setBuffer({ raw: field.value, plain });
        change(plain);
      } else {
        setBuffer(null);
        change(rangeEdit(original, field, input.inputType));
      }
    },
  };
}
