// Puts heard words into a field the way typing does, so that drafts, limits and the help numbers work as always.
import { meantWriting, watchWriting } from "../../components/coach-crisis/WritingContacts";

export type Box = HTMLInputElement | HTMLTextAreaElement;
const writing = "textarea, input:not([type]), input[type=text], input[type=search]";
/** The field of the message box, form or group in which the button stands. */
export function boxNear(button: Element | null) {
  const group = button?.closest("[data-ear], form");
  return Array.from(group?.querySelectorAll<Box>(writing) ?? []).find((box) => !box.disabled && !box.readOnly && box.getClientRects().length > 0) ?? null;
}
const parts = (text: string) => text.match(/\S+\s*/g) ?? [];
function setValue(box: Box, value: string) {
  const own = box instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(own.prototype, "value")!.set!.call(box, value);
  box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertReplacementText" }));
}

/** `gone` runs when the words were sent or the field went away: nothing more may be written then. */
export function writeInto(find: () => Box | null, gone: () => void) {
  let box = find();
  let before = "";
  let after = "";
  let skip = 0;
  let heard = "";
  let ours = false;
  let last = "";
  const place = () => {
    if (!box) return;
    // The press on the button has taken the focus, but the field still knows where the caret stood. Nobody wants new
    // words in front of everything by accident, so the very beginning means the end.
    const from = box.selectionStart || box.value.length;
    const to = box.selectionStart ? box.selectionEnd ?? from : from;
    before = box.value.slice(0, from);
    after = box.value.slice(to);
    last = box.value;
  };
  // Somebody corrects while speaking. What stands there is theirs now, and only new words are added at the caret.
  const corrected = (event: Event) => {
    if (ours || event.target !== box) return;
    skip = parts(heard).length;
    place();
  };
  const sent = (event: Event) => { if (event.target instanceof Element && event.target.contains(box)) gone(); };
  document.addEventListener("input", corrected, true);
  document.addEventListener("submit", sent, true);
  place();
  return {
    box: () => box,
    write(words: string) {
      heard = words;
      if (!box?.isConnected) {
        // A field can become a larger one while it fills.
        const next = find();
        if (!next || next.value !== last) return gone();
        box = next;
        before = last;
        after = "";
        skip = parts(words).length;
        return;
      }
      if (box.readOnly || box.disabled || (last && !box.value)) return gone();
      const added = parts(words).slice(skip).join("");
      if (!added) return;
      const gap = before && !/\s$/.test(before) && !/^[,.!?:;]/.test(added) ? " " : "";
      const whole = before + gap + added + (after && !/^\s/.test(after) ? " " : "") + after;
      const most = box.maxLength < 0 ? whole.length : box.maxLength;
      ours = true;
      setValue(box, whole.slice(0, most));
      ours = false;
      last = box.value;
      if (whole.length > most) meantWriting(box, whole);
      const caret = Math.min(most, before.length + gap.length + added.length);
      if (box === document.activeElement) box.setSelectionRange(caret, caret);
      box.scrollTop = after ? box.scrollTop : box.scrollHeight;
      // Spoken words of danger bring the numbers like typed ones, also when the button has the focus.
      watchWriting(box);
    },
    done() {
      document.removeEventListener("input", corrected, true);
      document.removeEventListener("submit", sent, true);
    },
  };
}
