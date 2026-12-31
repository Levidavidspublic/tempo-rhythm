export const target = { minWidth: 44, minHeight: 44 };
// Above the words around it, whose line boxes can reach into the target.
// Square, also in focus: round corners take no tap.
export const phoneStyle = { ...target, position: "relative" as const, borderRadius: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: "1.25rem", textDecoration: "underline" };

export function PhoneSentence({ phone }: { phone?: React.Ref<HTMLAnchorElement> }) {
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
export function HelpLines({ phone }: { phone?: React.Ref<HTMLAnchorElement> }) {
  return <><PhoneSentence phone={phone} /><Advice /></>;
}
