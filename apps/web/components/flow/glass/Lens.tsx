import { useEffect, useRef } from "react";

const targets =
  ".water-glass,.access-sheet,.focus-orb,.tf :is(.today-main,.today-day,.side-coach,.dock,.rail),.tf:not([data-screen=today],[data-screen=tracking],[data-screen=page],[data-screen=study]) #flow-content";
const maps = new Map<string, string>();
function map(w: number, h: number, r: number, depth: number) {
  const key = [w, h, r, depth].join("-");
  const existing = maps.get(key);
  if (existing) return existing;
  const c = document.createElement("canvas");
  const z = Math.max(2, Math.ceil(Math.max(w, h) / 600));
  c.width = Math.ceil(w / z);
  c.height = Math.ceil(h / z);
  const x = c.getContext("2d");
  if (!x) return "";
  const im = x.createImageData(c.width, c.height);
  for (let j = 0; j < c.height; j++)
    for (let i = 0; i < c.width; i++) {
      const px = i * z - w / 2,
        py = j * z - h / 2,
        qx = Math.abs(px) - w / 2 + r,
        qy = Math.abs(py) - h / 2 + r;
      const mx = Math.max(qx, 0),
        my = Math.max(qy, 0),
        l = Math.hypot(mx, my);
      const dist = r - l - Math.min(Math.max(qx, qy), 0);
      const nx = l ? (mx / l) * Math.sign(px) : qx > qy ? Math.sign(px) : 0;
      const ny = l ? (my / l) * Math.sign(py) : qx > qy ? 0 : Math.sign(py);
      const f = dist < depth ? (1 - Math.max(dist, 0) / depth) ** 2 : 0,
        o = (j * c.width + i) * 4;
      im.data[o] = 128 - nx * f * 127;
      im.data[o + 1] = 128 - ny * f * 127;
      im.data[o + 2] = 128;
      im.data[o + 3] = 255;
    }
  x.putImageData(im, 0, 0);
  const url = c.toDataURL();
  if (maps.size >= 32) maps.delete(maps.keys().next().value as string);
  maps.set(key, url);
  return url;
}

export function Lens() {
  const defs = useRef<SVGDefsElement>(null);
  useEffect(() => {
    const root = defs.current;
    if (!root) return;
    const solid = matchMedia(
      "(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)",
    );
    let timer = 0,
      frame = 0;
    const active = new Set<HTMLElement>();
    const resize = new ResizeObserver(schedule);
    function schedule() {
      clearTimeout(timer);
      timer = window.setTimeout(render, 160);
    }
    function reset() {
      resize.disconnect();
      for (const el of active) el.style.removeProperty("--lens");
      active.clear();
      root?.replaceChildren();
    }
    function render() {
      if (!root) return;
      if (document.documentElement.dataset.printBusy) {
        timer = window.setTimeout(render, 1250);
        return;
      }
      if (solid.matches) {
        reset();
        return;
      }
      const next = Array.from(document.querySelectorAll<HTMLElement>(targets))
        .filter((el) => el.offsetWidth && el.offsetHeight)
        .slice(0, 6);
      const signature = next
        .map((el) => [el.offsetWidth, el.offsetHeight].join("x"))
        .join();
      if (
        signature === root.dataset.sizes &&
        next.length === active.size &&
        next.every((el) => active.has(el))
      )
        return;
      reset();
      root.dataset.sizes = signature;
      for (const el of next) {
        active.add(el);
        resize.observe(el);
        const w = el.offsetWidth,
          h = el.offsetHeight,
          orb = el.matches(".focus-orb"),
          dock = el.matches(".dock");
        const r = Math.min(
          orb ? w : parseFloat(getComputedStyle(el).borderTopLeftRadius) || 30,
          w / 2,
          h / 2,
        );
        const id = "water-lens-" + active.size;
        const url =
          "chrome" in window && map(w, h, r, orb ? 90 : dock ? 30 : 46);
        if (url) {
          const ns = "http://www.w3.org/2000/svg";
          const make = (tag: string, attrs: Record<string, string>) => {
            const node = document.createElementNS(ns, tag);
            for (const [key, value] of Object.entries(attrs))
              node.setAttribute(key, value);
            return node;
          };
          const filter = make("filter", {
            id,
            x: "0",
            y: "0",
            width: "100%",
            height: "100%",
            "color-interpolation-filters": "sRGB",
          });
          filter.append(
            make("feImage", {
              href: url,
              width: String(w),
              height: String(h),
              preserveAspectRatio: "none",
              result: "m",
            }),
            make("feGaussianBlur", {
              in: "SourceGraphic",
              stdDeviation: orb ? "2" : dock ? "4" : "11",
              edgeMode: "duplicate",
              result: "s",
            }),
            make("feDisplacementMap", {
              in: "s",
              in2: "m",
              scale: orb ? "170" : dock ? "90" : "120",
              xChannelSelector: "R",
              yChannelSelector: "G",
            }),
          );
          root.append(filter);
        }
        el.style.setProperty(
          "--lens",
          url ? `url(#${id}) saturate(1.45)` : "blur(14px) saturate(1.45)",
        );
      }
    }
    function point(e: PointerEvent) {
      if (
        solid.matches ||
        matchMedia("(prefers-reduced-motion: reduce)").matches ||
        document.documentElement.dataset.printBusy || document.querySelector(".tf[data-still=true]")
      )
        return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (document.querySelector('section[role=alert],a[href^="tel:"]')) return;
        for (const el of active) {
          const b = el.getBoundingClientRect();
          el.style.setProperty("--glint-x", e.clientX - b.x + "px");
          el.style.setProperty("--glint-y", e.clientY - b.y + "px");
        }
      });
    }
    const observer = new MutationObserver((records) => {
      if (records.some((r) => !root.contains(r.target) && !(
        r.target instanceof Element && r.target.closest('[data-component=Composer]')
      ))) schedule();
    });
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-screen", "data-panel", "open", "hidden"],
    });
    solid.addEventListener("change", schedule);
    window.addEventListener("resize", schedule);
    window.addEventListener("pointermove", point, { passive: true });
    schedule();
    return () => {
      observer.disconnect();
      solid.removeEventListener("change", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("pointermove", point);
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      reset();
    };
  }, []);
  return (
    <svg
      width="0"
      height="0"
      aria-hidden="true"
      style={{ position: "absolute" }}
    >
      <defs ref={defs} />
    </svg>
  );
}
