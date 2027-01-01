import { LINES, phoneLine } from "@/lib/ai/dose-lines";

export const target = { minWidth: 44, minHeight: 44 };
// Above the words around it, whose line boxes can reach into the target.
// Square, also in focus: round corners take no tap.
export const phoneStyle = { ...target, position: "relative" as const, borderRadius: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: "1.25rem", textDecoration: "underline" };

type Phones = { phone?: React.Ref<HTMLAnchorElement>; line?: string | null };

/** Only Tempo's complete, fixed lines may supply phone links. */
export function LinkedLine({ line, phone, repeat }: Phones & { repeat?: boolean }) {
  if (!line || !phoneLine(line)) return line;
  return line.split(/\b(100|101|118|1201)\b/g).map((part, i) => {
    if (i % 2 === 0) return part;
    const href = `tel:${part}`;
    // The main reply already lists this link. Keep the repeated number callable.
    if (repeat) return <button key={i} type="button" aria-label={`Call ${part}`} style={phoneStyle}
      onClick={() => window.location.assign(href)}>{part}</button>;
    return <a key={i} ref={i === 1 ? phone : undefined} href={href} style={phoneStyle}>{part}</a>;
  });
}

export const specificHelp = (text?: string | null) =>
  [...LINES.body, ...LINES.violence].find(line => line === text?.trim());

export function PhoneSentence({ phone, line }: Phones) {
  if (specificHelp(line)) return <p dir="auto"><LinkedLine line={line} phone={phone} /></p>;
  return (
    <p>
      In Israel, call{" "}
      <a ref={phone} href="tel:101" style={phoneStyle}>101</a> for an emergency or{" "}
      <a href="tel:1201" style={phoneStyle}>1201</a> for emotional support.
    </p>
  );
}

export function Advice() {
  return (
    <p>
      If you are in danger or thinking of hurting yourself, contact your local emergency number
      now. Reach out to someone you trust.
    </p>
  );
}

/** The fixed lines without the word lists, so that the sign-in screens can show them too. */
export function HelpLines({ phone, line }: Phones) {
  return <><PhoneSentence phone={phone} line={line} />{!specificHelp(line) && <Advice />}</>;
}
