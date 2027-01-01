import { useEffect, useRef, type ReactNode } from "react";
import { Quiet } from "./Quiet";
export function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const sheet = ref.current;
    if (!sheet) return;
    // A native modal makes the rest of the document inert. A higher z-index
    // alone cannot make incoming emergency links usable.
    const giveWay = () => {
      const help = document.querySelector<HTMLElement>('section[role="alert"] a[href^="tel:"]');
      if (!help || sheet.contains(help) || !sheet.open) return;
      sheet.close();
      help.focus({ preventScroll: true });
    };
    sheet.showModal();
    giveWay();
    const observer = new MutationObserver(giveWay);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  return (
    <dialog
      ref={ref}
      className="water-glass water-sheet"
      aria-label={title}
      onClose={close}
    >
      <h2>{title}</h2>
      {children}
      <Quiet onClick={() => ref.current?.close()}>Close</Quiet>
    </dialog>
  );
}
