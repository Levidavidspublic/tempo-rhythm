import { movement } from "./movement";
export function Bubble({
  text,
  mine = false,
}: {
  text: string;
  mine?: boolean;
}) {
  return (
    <p className="water-bubble" data-role={mine ? "user" : "assistant"}>
      {mine
        ? text
        : text.split(/(\s+)/).map((w, i) =>
            i % 2 ? (
              w
            ) : (
              <span
                key={i + w}
                style={{
                  animationDelay: Math.min(800, (i / 2) * movement.word) + "ms",
                }}
              >
                {w}
              </span>
            ),
          )}
    </p>
  );
}

// Leave message text, source links, selection and live announcements intact.
// Highlight only the unrevealed suffix of a new, plain assistant message.
export function watchReplies() {
  if (!("highlights" in CSS) || typeof Highlight === "undefined") return;
  let timer = 0;
  const name = "coach-next";
  function stop() {
    clearTimeout(timer);
    CSS.highlights.delete(name);
  }
  const observer = new MutationObserver((records) => {
    if (
      document.querySelector(
        'section[role=alert],a[href^="tel:"],.tf[data-still=true]',
      ) ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      stop();
      return;
    }
    for (const record of records)
      for (const child of record.addedNodes) {
        if (
          !(child instanceof HTMLElement) ||
          !child.matches(".tp-msg[data-role=assistant]:last-child")
        )
          continue;
        const text = child.querySelector(".tp-msg__text");
        if (
          !text ||
          text.childNodes.length !== 1 ||
          !(text.firstChild instanceof Text)
        )
          continue;
        const node = text.firstChild;
        const words = Array.from(node.data.matchAll(/\S+/g)).slice(1, 20);
        if (!words.length) continue;
        stop();
        const range = new Range();
        range.selectNodeContents(node);
        function reveal() {
          const word = words.shift();
          if (!word || !node.isConnected || node.length < word.index) {
            stop();
            return;
          }
          range.setStart(node, word.index);
          CSS.highlights.set(name, new Highlight(range));
          timer = window.setTimeout(reveal, movement.word);
        }
        reveal();
      }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  return () => {
    stop();
    observer.disconnect();
  };
}
