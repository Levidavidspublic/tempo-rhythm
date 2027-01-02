const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
});

// The account calendar has already chosen the day. Keep it even across the date line.
export function dayWords(day: string) {
  return dateFormat.format(new Date(day));
}

export function DayRing({ fraction, done }: { fraction: number; done: boolean }) {
  return (
    <svg width="42" height="42" viewBox="0 0 42 42" aria-hidden="true">
      <circle cx="21" cy="21" r="17" fill="none" stroke="var(--tp-line)" strokeWidth="4" />
      <circle cx="21" cy="21" r="17" fill="none" stroke={done ? "var(--tp-done)" : "var(--tp-info)"}
        strokeWidth="4" pathLength="1" strokeDasharray={`${done ? 1 : fraction} 1`} transform="rotate(-90 21 21)" />
      {done && <path d="M12 21 Q15 23 19 29 L30 13" fill="none" stroke="var(--tp-done)" strokeWidth="3" />}
    </svg>
  );
}
