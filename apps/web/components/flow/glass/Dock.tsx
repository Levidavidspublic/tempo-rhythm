import { useLayoutEffect, useRef, type ComponentProps } from "react";

export function Drop({ place }: { place: string }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const drop = ref.current,
      bar = drop?.parentElement;
    if (!drop || !bar) return;
    const current =
      bar.querySelector<HTMLElement>(
        'button[aria-label="Coach panel"][aria-expanded=true]',
      ) ??
      bar.querySelector<HTMLElement>(
        "button[aria-current=page],button[data-selected=true]",
      );
    drop.hidden = !current;
    if (!current) return;
    const measure = () => {
      const b = bar.getBoundingClientRect(),
        c = current.getBoundingClientRect();
      Object.assign(drop.style, {
        left: "0",
        top: "0",
        translate: (c.left-b.left+bar.scrollLeft)+"px "+(c.top-b.top+bar.scrollTop)+"px",
        width: c.width + "px",
        height: c.height + "px",
      });
    };
    measure();
    if (drop.dataset.place && drop.dataset.place !== place) {
      drop.classList.remove("sliding");
      void drop.offsetWidth;
      drop.classList.add("sliding");
    }
    drop.dataset.place = place;
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    observer.observe(current);
    return () => observer.disconnect();
  }, [place]);
  return <i ref={ref} aria-hidden="true" className="water-drop" />;
}
export function Dock({
  place,
  children,
  ...props
}: ComponentProps<"nav"> & { place: string }) {
  return (
    <nav {...props}>
      {children}
      <Drop place={place} />
    </nav>
  );
}
