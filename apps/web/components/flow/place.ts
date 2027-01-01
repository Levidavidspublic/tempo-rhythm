/**
 * Remembers where somebody was before the page is taken off the screen: open dialogs, scrolling, focus and selection.
 * `back` puts it back. Doing that twice does no harm. `unsaved`: would the page ask before it is closed?
 */
export function keepPlace() {
  const at = document.activeElement as HTMLElement | null;
  const field = at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement ? at : null;
  const caret = field && ([field.selectionStart, field.selectionEnd, field.selectionDirection ?? undefined] as const);
  const range = document.getSelection()?.rangeCount ? document.getSelection()?.getRangeAt(0) : undefined;
  // A live range moves when its page leaves the document.
  const marked = range && ([range.startContainer, range.startOffset, range.endContainer, range.endOffset] as const);
  const scrolled = [...document.querySelectorAll("*")]
    .filter((node) => node.scrollTop || node.scrollLeft)
    .map((node) => ({ node, to: { top: node.scrollTop, left: node.scrollLeft, behavior: "instant" as const } }));
  const dialogs = [...document.querySelectorAll<HTMLDialogElement>("dialog:modal")];
  // A modal dialog makes everything else unusable, even when it is hidden. Moving it ends that and tells nobody.
  for (const dialog of dialogs) dialog.parentNode?.insertBefore(dialog, dialog.nextSibling);

  const back = () => {
    for (const dialog of dialogs) {
      if (!dialog.isConnected || !dialog.open || dialog.matches(":modal")) continue;
      dialog.removeAttribute("open");
      dialog.showModal();
    }
    for (const { node, to } of scrolled) node.scrollTo(to);
    if (!at?.isConnected || at === document.body) return;
    at.focus({ preventScroll: true });
    if (field && caret && caret[0] !== null) field.setSelectionRange(...caret);
    else if (at.isContentEditable && marked && marked[0].isConnected && marked[2].isConnected)
      document.getSelection()?.setBaseAndExtent(...marked);
  };
  return { back, unsaved: !window.dispatchEvent(new Event("beforeunload", { cancelable: true })) };
}
