import { tempoWaveColors as palette } from "@tempo/ui/theme";
import { useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { Button } from "../../flow/ui";
import { tree, outline, type Bubble, type Action } from "../../../lib/parts/map/model";

function bounds(nodes: Bubble[]) {
  return {
    width: Math.max(270, ...nodes.map((n) => n.x + 242)),
    height: Math.max(220, ...nodes.map((n) => n.y + 126)),
  };
}
function edges(nodes: Bubble[]) {
  return nodes.flatMap((child) => {
    const p = nodes.find((n) => n.id === child.parent);
    return p ? [{ id: child.id, x1: p.x + 104, y1: p.y + 49, x2: child.x + 104, y2: child.y + 49 }] : [];
  });
}

function download(name: string, body: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([body], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

// Text nodes only. No user markup, embedded documents, scripts or external links.
function picture(nodes: Bubble[]) {
  const { width, height } = bounds(nodes);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  function draw(tag: string, attrs: Record<string, string | number>, text = "") {
    const element = document.createElementNS(svg.namespaceURI, tag);
    for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, String(value));
    element.textContent = text;
    svg.append(element);
  }
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  draw("rect", { width, height, fill: palette.paper });
  for (const edge of edges(nodes)) draw("line", { ...edge, stroke: palette.ink, "stroke-width": 3 });
  for (const n of nodes) {
    const ink = { Indigo: palette.accent, Moss: palette.done, Plum: palette.danger, Clay: palette.caution }[n.colour];
    draw("rect", {
      x: n.x,
      y: n.y,
      width: 208,
      height: 98,
      rx: 35,
      fill: palette.paper,
      stroke: ink,
      "stroke-width": 3,
    });
    const letters = Array.from(n.text);
    const lines = [
      letters.slice(0, 16).join(""),
      letters.slice(16, 32).join("") + (letters.length > 32 ? "…" : ""),
      n.colour,
    ];
    for (const [i, s] of lines.entries()) {
      draw(
        "text",
        {
          x: n.x + 104,
          y: n.y + 26 + i * 26,
          "text-anchor": "middle",
          fill: ink,
          "font-size": 18,
          ...(s.length > 10 ? { textLength: 174, lengthAdjust: "spacingAndGlyphs" } : {}),
        },
        s,
      );
    }
  }
  download("mind-map.svg", new XMLSerializer().serializeToString(svg), "image/svg+xml");
}

type Props = {
  nodes: Bubble[];
  selected: string;
  pick: (id: string) => void;
  send: (a: Action) => Promise<boolean>;
};
export function Canvas({ nodes, selected, pick, send }: Props) {
  const [list, setList] = useState(false);
  const [scale, zoom] = useState(1);
  // Only horizontal geometry adapts to the pane. Keep text size and stored coordinates stable.
  const toolbar = useRef<HTMLDivElement>(null);
  const [spacing, setSpacing] = useState(1);
  useLayoutEffect(() => {
    const el = toolbar.current;
    if (!el) return;
    const measure = () => setSpacing(Math.min(1, Math.max(0.65, el.clientWidth / 490)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const [preview, move] = useState<Bubble>();
  const points = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ node: Bubble; x: number; y: number } | null>(null);
  const pinch = useRef(0);
  function resize(value: number) {
    zoom(Math.max(0.5, Math.min(3, value)));
  }
  function distance() {
    const [a, b] = points.current.values();
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  function down(e: PointerEvent<HTMLFieldSetElement>) {
    if (e.button !== 0) return;
    points.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const target = (e.target as HTMLElement).closest<HTMLElement>("[data-bubble]");
    const node = nodes.find((n) => n.id === target?.dataset.bubble);
    (target ?? e.currentTarget).setPointerCapture(e.pointerId);
    if (points.current.size === 2) {
      pinch.current = distance() / scale;
      drag.current = null;
      move(undefined);
    } else if (node) drag.current = { node, x: e.clientX, y: e.clientY };
  }
  function motion(e: PointerEvent<HTMLFieldSetElement>) {
    const before = points.current.get(e.pointerId);
    if (!before) return;
    points.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (points.current.size === 2 && pinch.current) return resize(distance() / pinch.current);
    const d = drag.current;
    if (!d) {
      e.currentTarget.scrollBy(before.x - e.clientX, before.y - e.clientY);
      return;
    }
    const limit = (v: number) => Math.max(0, Math.min(30000, Math.round(v)));
    move({
      ...d.node,
      x: limit(d.node.x + (e.clientX - d.x) / (scale * spacing)),
      y: limit(d.node.y + (e.clientY - d.y) / scale),
    });
  }
  function end(e: PointerEvent<HTMLFieldSetElement>) {
    points.current.delete(e.pointerId);
    if (
      e.type === "pointerup" &&
      preview &&
      drag.current &&
      Math.hypot(preview.x - drag.current.node.x, preview.y - drag.current.node.y) > 3
    )
      void send({ op: "move", id: preview.id, x: preview.x, y: preview.y });
    drag.current = null;
    move(undefined);
  }
  const visible = tree(nodes).map(({ node }) => (preview?.id === node.id ? preview : node));
  const size = bounds(visible);
  const width = size.width * spacing,
    height = size.height;
  return (
    <>
      <div ref={toolbar} className="mm-row">
        <Button aria-pressed={list} onClick={() => setList(!list)}>
          {list ? "Show map" : "List view"}
        </Button>
        {!list && (
          <>
            <Button aria-label="Zoom out" onClick={() => resize(scale - 0.2)}>
              −
            </Button>
            <Button aria-label="Reset zoom" onClick={() => resize(1)}>
              {Math.round(scale * 100)}%
            </Button>
            <Button aria-label="Zoom in" onClick={() => resize(scale + 0.2)}>
              +
            </Button>
          </>
        )}
      </div>
      {list ? (
        <ol className="mm-list">
          {tree(nodes, true).map(({ node: n, depth }) => (
            <li key={n.id} style={{ paddingInlineStart: Math.min(depth, 4) * 14 }}>
              <Button aria-pressed={selected === n.id} onClick={() => pick(n.id)}>
                <bdi>{n.text}</bdi> · {n.colour}
                {n.parent && (
                  <>
                    {" "}
                    · Under <bdi>{nodes.find((p) => p.id === n.parent)?.text}</bdi>
                  </>
                )}
                {n.folded ? " · Folded" : ""}
              </Button>
            </li>
          ))}
        </ol>
      ) : (
        <fieldset
          className="mm-canvas"
          dir="ltr"
          aria-label="Map. Use plus and minus to zoom. Use arrow keys on a bubble to move it."
          onPointerDown={down}
          onPointerMove={motion}
          onPointerUp={end}
          onPointerCancel={end}
          onKeyDown={(e) => {
            if (e.ctrlKey || e.metaKey) return;
            if (e.key === "+" || e.key === "=") resize(scale + 0.2);
            if (e.key === "-") resize(scale - 0.2);
          }}
        >
          <div style={{ width: width * scale, height: height * scale, overflow: "hidden" }}>
            <div
              style={{
                width,
                height,
                position: "relative",
                transformOrigin: "top left",
                transform: "scale(" + scale + ")",
              }}
            >
              <svg
                width={width}
                height={height}
                viewBox={`0 0 ${size.width} ${height}`}
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                {edges(visible).map(({ id, ...edge }) => (
                  <line key={id} {...edge} stroke="currentColor" strokeWidth="3" />
                ))}
              </svg>
              {visible.map((n) => (
                <button
                  type="button"
                  className="mm-bubble"
                  data-bubble={n.id}
                  data-colour={n.colour}
                  key={n.id}
                  style={{ left: n.x * spacing, top: n.y, width: 208 * spacing }}
                  aria-pressed={n.id === selected}
                  onClick={() => pick(n.id)}
                  onKeyDown={(e) => {
                    if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
                    e.preventDefault();
                    void send({
                      op: "move",
                      id: n.id,
                      x: Math.max(
                        0,
                        n.x + (e.key === "ArrowLeft" ? -20 : e.key === "ArrowRight" ? 20 : 0),
                      ),
                      y: Math.max(0, n.y + (e.key === "ArrowUp" ? -20 : e.key === "ArrowDown" ? 20 : 0)),
                    });
                  }}
                >
                  <bdi>{n.text}</bdi>
                  <span>
                    {n.colour}
                    {n.folded ? " · Folded" : ""}
                    {n.link ? " · " + n.link.kind : ""}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </fieldset>
      )}
      <details>
        <summary>Save a copy</summary>
        <div className="mm-row">
          <Button onClick={() => picture(nodes)}>Picture (SVG)</Button>
          <Button onClick={() => download("mind-map.txt", outline(nodes), "text/plain;charset=utf-8")}>
            Text (all branches)
          </Button>
        </div>
      </details>
    </>
  );
}
