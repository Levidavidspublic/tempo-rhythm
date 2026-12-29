import { useState } from "react";
import type { Block } from "../../../lib/parts/feedback/model";

export function Picture({
  width,
  height,
  picture,
  change,
}: {
  width: number;
  height: number;
  picture: Block[];
  change?: (blocks: Block[]) => void;
}) {
  const [cursor, move] = useState([width / 2, height / 2]);
  const radius = Math.max(width, height) / 14;
  function paint(x: number, y: number) {
    if (!change || picture.length >= 750) return;
    change([
      ...picture,
      [
        Math.round(x - radius),
        Math.round(y - radius),
        Math.ceil(radius * 2),
        Math.ceil(radius * 2),
        "cover",
      ],
    ]);
  }
  return (
    <>
      {change && <p>Only shapes are shown. Drag to cover more, or use the arrow keys and Space.</p>}
      <svg
        viewBox={`0 0 ${width} ${height}`}
        tabIndex={change ? 0 : undefined}
        aria-label="Screen with private details hidden"
        role="img"
        onKeyDown={(e) => {
          if (!change) return;
          const [x, y] = cursor;
          if (e.key === " ") paint(x, y);
          else if (e.key === "ArrowLeft") move([Math.max(0, x - radius), y]);
          else if (e.key === "ArrowRight") move([Math.min(width, x + radius), y]);
          else if (e.key === "ArrowUp") move([x, Math.max(0, y - radius)]);
          else if (e.key === "ArrowDown") move([x, Math.min(height, y + radius)]);
          else return;
          e.preventDefault();
        }}
        onPointerDown={(e) => {
          if (!change) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(
            e.currentTarget.getScreenCTM()!.inverse()
          );
          paint(point.x, point.y);
        }}
        onPointerMove={(e) => {
          if (!change || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(
            e.currentTarget.getScreenCTM()!.inverse()
          );
          paint(point.x, point.y);
        }}
      >
        {picture.map(([x, y, w, h, kind], i) => (
          <rect
            key={i}
            x={x}
            y={y}
            width={w}
            height={h}
            fill={kind === "panel" ? "none" : "currentColor"}
            opacity={kind === "line" ? 0.3 : 1}
            stroke="currentColor"
          />
        ))}
        {change && (
          <circle
            cx={cursor[0]}
            cy={cursor[1]}
            r={radius}
            stroke="currentColor"
            fill="none"
            strokeDasharray="5 3"
          />
        )}
      </svg>
      {change && (
        <button
          type="button"
          disabled={picture.at(-1)?.[4] !== "cover"}
          onClick={() => change(picture.slice(0, -1))}
        >
          Undo brush
        </button>
      )}
    </>
  );
}
