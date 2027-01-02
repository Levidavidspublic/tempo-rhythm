/**
 * A click with a pointer behind it counts only when its own press began on the same face of the page. The face is a
 * new one each time the cover comes and each time it goes. Clicks from keys and assistive tools always count.
 */
let face = 0;
export const turnFace = () => void face++;

/** Starts before anything else that listens on the window, so that a press is noted before it can raise the cover. */
export function watchPresses() {
  const begun = new Map<number, number>();
  let last = -1;
  function press({ pointerId }: PointerEvent) {
    last = pointerId;
    begun.set(pointerId, face);
  }
  function click(event: MouseEvent) {
    // Some browsers do not say which pointer a click came from.
    const id = (event as PointerEvent).pointerId ?? last;
    if (event.detail === 0 || (event as PointerEvent).pointerId < 0 || begun.get(id) === face) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  window.addEventListener("pointerdown", press, true);
  window.addEventListener("click", click, true);
  return () => {
    window.removeEventListener("pointerdown", press, true);
    window.removeEventListener("click", click, true);
  };
}
