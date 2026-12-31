import { useLayoutEffect, useRef } from "react";
import type { Settings } from "../../../lib/parts/play/book";

const marks = [
  "M4 13Q9 8 14 13T24 13T34 13M4 21Q9 16 14 21T24 21T34 21M7 28H31",
  "M19 4L9 16H14L5 27H33L24 16H29ZM19 27V34",
  "M4 11Q16 10 20 24Q22 10 34 8M20 24L28 21",
  "M4 25Q19 2 34 25M4 30Q19 7 34 30M10 19V28M28 19V28",
  "M25 6A14 14 0 1 0 32 25A16 16 0 0 1 25 6Z",
  "M4 23H34L28 30H10ZM18 5V20H29Z",
  "M11 8V30M27 8V30M5 19H33M19 5V33",
  "M7 28L30 6M7 8H19M19 30H31",
];

export function Mark({ index }: { index: number }) {
  return (
    <svg
      aria-hidden="true"
      width="38"
      height="38"
      viewBox="0 0 38 38"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <rect
        x="0"
        y="0"
        width="38"
        height="38"
        rx="3"
        stroke="none"
        fill={index === 5 ? "var(--tp-accent)" : "var(--tp-seal)"}
      />
      <rect x="3" y="3" width="32" height="32" rx="2" stroke="var(--tp-paper)" strokeWidth="1" />
      <path transform="translate(4 4) scale(.8)" stroke="var(--tp-paper)" d={marks[index]} />
    </svg>
  );
}

const stops = {
  "Coast road": [
    "Shell beach",
    "Heron bay",
    "Tide pools",
    "Fishing boats",
    "White cliffs",
    "Quiet harbour",
  ],
  "Mountain path": [
    "Pine woods",
    "Mossy stones",
    "Cloud bridge",
    "High lake",
    "Snow ridge",
    "Summit",
  ],
  "Night train": [
    "The platform",
    "Lantern town",
    "Star fields",
    "Long tunnel",
    "Moon lake",
    "First light",
  ],
  Garden: ["The gate", "Seed beds", "Fern path", "Iris pond", "Tea house", "Plum blossom"],
  "No journey": [],
};
export function stopName(road: Settings["road"], position: number) {
  if (road === "Coast road") return places[landmark(position)][0];
  return stops[road][Math.min(5, Math.floor(position / 5))];
}

export function Print({ road, position }: { road: Settings["road"]; position: number }) {
  if (road === "Coast road") return <Coast position={position} />;
  const moon = road === "Night train";
  const pine = road === "Mountain path";
  const garden = road === "Garden";
  const x = 52 + position * 15;
  return (
    <svg
      className="play-print"
      viewBox="0 0 560 202"
      role="img"
      aria-label={road + ", " + stopName(road, position)}
    >
      <circle cx={x} cy={moon ? 47 : 66} r="32" fill={moon ? "currentColor" : "var(--tp-accent)"} />
      {moon && <circle cx={x - 12} cy="38" r="29" fill="var(--tp-paper)" />}
      <path
        d="M0 114L80 70L130 91L218 28L312 87L387 65L560 113V137H0Z"
        fill="currentColor"
        opacity=".22"
      />
      <path d="M158 71L218 28L269 60L230 47L238 59L215 44L199 61L199 50Z" fill="var(--tp-paper)" />
      <path
        d="M0 88Q64 68 141 109Q198 125 275 108L189 132H0ZM560 74L495 92L460 89L384 116L314 127H560Z"
        fill="currentColor"
        opacity=".73"
      />
      <path d="M0 137H560V170H0Z" fill="currentColor" opacity=".13" />
      <g stroke="currentColor" fill="none" strokeWidth="2">
        {Array.from({ length: 15 }, (_, i) => (
          <path
            key={i}
            d={`M${(i * 137) % 510} ${136 + ((i * 7) % 32)}h${24 + i * 3}`}
            opacity=".55"
          />
        ))}
        {!moon && <path d="M325 53q12 -1 16 7q4 -9 14 -11M370 37q8 0 12 6q3 -7 12 -8" />}
        {pine && (
          <path
            d="M104 120Q265 8 437 111M104 125Q265 13 437 116M193 82V126M350 78V126"
            strokeWidth="5"
          />
        )}
      </g>
      {moon ? (
        <g fill="currentColor">
          {[0, 1, 2].map((i) => (
            <path
              key={i}
              transform={`translate(${12 + position * 11 + i * 66} 100)`}
              fillRule="evenodd"
              d="M0 0H63V31H0ZM8 6V18H20V6ZM28 6V18H40V6ZM48 6V18H56V6Z"
            />
          ))}
          <path d="M0 131H560V135H0Z" />
        </g>
      ) : garden ? (
        <g stroke="currentColor" fill="var(--tp-accent)">
          {Array.from({ length: 6 + position }, (_, i) => (
            <g key={i} transform={`translate(${15 + ((i * 91) % 530)} ${80 + ((i * 43) % 64)})`}>
              <path d="M0 0Q-5 24 6 36" fill="none" strokeWidth="2" />
              <path d="M0 0C-24 -8 -9 -20 0 -7C8 -21 19 -5 5 0C17 16 0 15 0 6C-10 19 -18 4 0 0" />
            </g>
          ))}
        </g>
      ) : pine ? (
        <g fill="currentColor">
          {[0, 1, 2].map((i) => (
            <path
              key={i}
              transform={`translate(${42 + i * 42} ${34 + i * 15}) scale(${1 - i * 0.15})`}
              d="M0 0L-23 32H-12L-34 60H-18L-40 83H-3V100H4V83H36L17 60H31L11 32H21Z"
            />
          ))}
        </g>
      ) : (
        <path
          transform={`translate(${30 + position * 14} 0)`}
          fill="currentColor"
          d="M0 136H82L65 147H16ZM38 83V132H66Z"
        />
      )}
      <path d="M19 186H541" stroke="currentColor" opacity=".45" />
      {Array.from({ length: 30 }, (_, i) => (
        <g key={i} transform={`translate(${19 + i * 18} 186)`}>
          <circle
            r={i + 1 === position ? 8 : 5}
            stroke="currentColor"
            fill={i < position ? "currentColor" : "var(--tp-paper)"}
          />
          {i + 1 === position && (
            <path stroke="var(--tp-paper)" strokeWidth="2" fill="none" d="M-4 0L-1 3L4 -3" />
          )}
        </g>
      ))}
    </svg>
  );
}

// Tempo print3 artwork. Each major landmark is joined by smaller stops.
const places = [
  ["Pine Gate", 90, 330, "M-26 0V-46M26 0V-46M-36 -48h72M-30 -36h60"],
  ["Tea House", 235, 268, "M-28 0v-28h56v28zM-38 -28L0 -54l38 26zM-8 0v-16h16v16"],
  ["Long Bridge", 390, 316, "M-44 2q44-44 88 0M-44 -10q44-44 88 0M-22 -8v-13M0 -20v-13M22 -8v-13"],
  ["Rice Fields", 540, 240, "M-40 0h80M-32 -12h64M-24 -24h48M-20 0v-24M6 0v-24"],
  [
    "Rain Village",
    690,
    300,
    "M-34 0v-22h30v22zM-40 -22l21-18 21 18M6 0v-18h28v18M0 -18l20-16 20 16M-30 -52l-6 12M-6 -56l-6 12M20 -54l-6 12",
  ],
  [
    "Lantern Street",
    835,
    222,
    "M0 0v-58h24M24 -58v10M14 -48h20v24H14zM-24 0v-40M-34 -40h20v18h-20z",
  ],
  ["Mountain Pass", 965, 142, "M-46 0l28-46 14 18 12-24L46 0zM-26 -32l8 6 6-6"],
  [
    "The Sea",
    1085,
    246,
    "M-44 -6q11-14 22 0t22 0 22 0 22 0M-44 8q11-14 22 0t22 0 22 0 22 0M-10 -20h28M4 -20v-30l16 22z",
  ],
] as const;
const landmark = (position: number) => Math.floor((position * 7) / 30);
function point(position: number) {
  const i = landmark(position),
    [, x, y] = places[i],
    [, a, b] = places[Math.min(i + 1, 7)];
  const t = (position * 7) / 30 - i;
  return [x + (a - x) * t, y + (b - y) * t * t * (3 - 2 * t)];
}
const line = Array.from({ length: 121 }, (_, i) => point(i / 4).join(",")).join(" ");
function Coast({ position }: { position: number }) {
  const frame = useRef<HTMLDivElement>(null);
  const [x, y] = point(position);
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const center = () => {
      el.scrollLeft = (el.scrollWidth * x) / 1172 - el.clientWidth / 2;
    };
    center();
    const observer = new ResizeObserver(center);
    observer.observe(el);
    return () => observer.disconnect();
  }, [x]);
  return (
    <div dir="ltr" className="play-coast" ref={frame}>
      <svg
        className="play-print"
        viewBox="0 30 1172 366"
        role="img"
        aria-label={"From Pine Gate to the sea. You are at " + places[landmark(position)][0]}
      >
        <path d="M0 0h1172v430H0z" fill="var(--tp-caution-wash)" />
        <path data-sky="" d="M0 0h1172v90H0z" fill="var(--tp-info-wash)" />
        <path d="M0 90h1172v26H0z" fill="var(--tp-done-wash)" />
        <g stroke="currentColor" strokeWidth="1.6">
          <circle cx="196" cy="92" r="46" fill="var(--tp-caution)" />
          <path
            d="M700 250L905 66q18-14 34 0l26 24 22-14 185 160v40H700z"
            fill="color-mix(in srgb, var(--tp-info) 48%, var(--tp-paper))"
            strokeWidth="1.8"
          />
          <path
            d="M850 116l55-50q18-14 34 0l26 24 22-14 50 43-24-8-18 20-26-24-20 26-26-28-20 24-18-22z"
            fill="var(--tp-paper)"
            strokeWidth="1.4"
          />
          <path
            d="M0 236q150-74 330-22t330-24 512 40v200H0z"
            fill="color-mix(in srgb, var(--tp-done) 35%, var(--tp-done-wash))"
          />
          <path
            d="M0 306q200-64 420-14t420-30 332 60v108H0z"
            fill="color-mix(in srgb, var(--tp-done) 20%, var(--tp-caution-wash))"
          />
          <path d="M980 300q60-34 192-20v150H900q20-90 80-130z" fill="var(--tp-info)" />
          <path
            d="M1010 330q16-12 32 0t32 0 32 0 32 0 32 0M975 366q16-12 32 0t32 0 32 0 32 0 32 0 32 0"
            fill="none"
            stroke="var(--tp-paper)"
            strokeWidth="2"
          />
          {[[40, 250], [150, 240], [318, 238], [620, 214], [770, 236]].map(([a, b]) => (
            <path
              key={a}
              transform={`translate(${a} ${b})`}
              d="M0 0v-34M0 -30l-20 18h40zM0 -46l-16 18h32z"
              fill="var(--tp-done)"
              strokeWidth="1.5"
            />
          ))}
        </g>
        <polyline
          points={line}
          fill="none"
          stroke="currentColor"
          strokeWidth="21"
          strokeLinecap="round"
        />
        <polyline
          points={line}
          fill="none"
          stroke="var(--tp-paper)"
          strokeWidth="17"
          strokeLinecap="round"
        />
        {places.map(([name, a, b, d]) => (
          <g key={name} transform={`translate(${a} ${b})`}>
            <path
              transform="translate(0 -14)"
              d={d}
              stroke="currentColor"
              strokeWidth="2.6"
              fill="var(--tp-paper)"
            />
            <rect
              x={-name.length * 5.6 - 12}
              y="28"
              width={name.length * 11.2 + 24}
              height="31"
              rx="15"
              fill="var(--tp-paper)"
            />
            <text y="50" textAnchor="middle" fill="currentColor" fontSize="20" fontWeight="600">
              {name}
            </text>
          </g>
        ))}
        <g
          transform={`translate(${x} ${y - 15})`}
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <path d="M-3 0l-4 16M5 0l5 16" strokeWidth="5" />
          <path d="M-13 4c0-22 5-28 13-28s13 6 13 28z" fill="var(--tp-seal)" />
          <circle cy="-29" r="7" fill="var(--tp-paper)" />
          <path d="M-19 -29q19-17 38 0z" fill="var(--tp-paper)" />
          <path d="M17 -14v32" />
        </g>
      </svg>
    </div>
  );
}
