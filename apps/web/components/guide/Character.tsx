type Pose = "Resting" | "Listening" | "Thinking" | "Speaking";

/** A paper sparrow with a tuning weight on its breast. Each gesture settles once. */
export function Character({ pose }: { pose: Pose }) {
  const listening = pose === "Listening";
  const thinking = pose === "Thinking";
  const speaking = pose === "Speaking";
  return (
    <figure className="guide-bird">
      <svg
        viewBox="0 0 174 148"
        aria-hidden="true"
        data-pose={pose}
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <ellipse cx="82" cy="73" rx="60" ry="61" fill="var(--tp-sakura-wash)" stroke="none" />
        <path d="M12 130Q89 125 163 131M69 118l-3 10m28-11 3 10" />
        <g key={pose} className="guide-gesture">
          <path fill="currentColor" d="M47 89 8 96l17 8-9 10 43-7Z" />
          <path
            fill="var(--tp-paper)"
            d="M34 94C56 83 48 32 91 29c51-5 53 73 13 89-27 12-60 2-70-24Z"
          />
          <g
            transform={listening ? "rotate(-16 94 64)" : thinking ? "rotate(-9 96 62)" : undefined}
          >
            <path
              fill="currentColor"
              d="M54 65Q59 37 78 31L65 19l23 7 9-14 3 15q25 4 30 28-28-14-49 14Z"
            />
            <path
              fill="var(--tp-seal)"
              d={speaking ? "M128 57l23-1-18 10 14 9-19-3Z" : "M128 57l21 8-20 5Z"}
            />
            <circle cx={thinking ? 108 : 112} cy={thinking ? 54 : 60} r="4" fill="currentColor" />
            <path stroke="var(--tp-sakura)" strokeWidth="6" d="M94 72l7-1" />
          </g>
          <path
            fill="var(--tp-ink)"
            d={listening ? "M80 76Q62 65 45 42 27 91 75 98Z" : "M82 78Q70 67 43 90 60 109 82 78Z"}
          />
          <path stroke="var(--tp-seal)" d="M99 84l10 21H90Zm-1 16 11-16" />
          <path stroke="var(--tp-seal)" strokeWidth="5" d="m101 91 4 2" />
          {listening && <path d="M31 38q-6 10-1 20M20 33q-8 13-3 29" />}
          {thinking && <path d="M126 26h.2M137 19h.5M151 16h1" strokeWidth="6" />}
          {speaking && <path d="m151 47 7-5m0 22h10m-15 17 7 6" />}
        </g>
      </svg>
      <figcaption>{pose}</figcaption>
    </figure>
  );
}
