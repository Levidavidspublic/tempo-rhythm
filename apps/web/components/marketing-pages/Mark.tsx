/** The metronome in the seal: the one logo mark, on "/", /contact, /about and /coming-soon. */
export function Mark({ size = 30, label }: { size?: number; label?: string }) {
  return (
    <svg
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
      viewBox="0 0 32 32"
      width={size}
      height={size}
      style={{ width: size, height: size, flex: "none", display: "inline-block", verticalAlign: "middle" }}
    >
      <rect width="32" height="32" rx="7" fill="var(--tp-foam)" />
      <path d="M11.6 6.5h8.8l4.6 19.2H7z" fill="var(--tp-indigo)" />
      <rect x="5.8" y="25" width="20.4" height="2.6" rx="1.2" fill="var(--tp-indigo)" />
      <path d="M11.1 9.4h9.8v3.3h-3.3v9.2h-3.2v-9.2h-3.3z" fill="var(--tp-foam)" />
      <circle cx="16" cy="22.4" r="1.9" fill="var(--tp-foam)" />
    </svg>
  );
}
