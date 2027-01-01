import { Compass } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { createPortal } from "react-dom";
import { useLookSlot } from "../../look/PersonMenu";

/** "What can I do here?": a line of the menu behind the person in the new look. Before it, `plain` above the page. */
export function Launcher({ open, plain, button }: { open: () => void; plain: ReactNode; button?: Ref<HTMLButtonElement> }) {
  const slot = useLookSlot("guide");
  if (!slot) return plain;
  return createPortal(
    <button ref={button} type="button" className="look-person-item" onClick={open}>
      <Compass aria-hidden="true" size={19} /><span>What can I do here?</span>
    </button>, slot);
}
