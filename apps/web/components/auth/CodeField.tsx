import { useHelpFound } from "./HelpFound";

// A native maxLength clips the clipboard before spaces can be removed.
export function codeDigits(value: string) {
  return value.replace(/\D/g, "").slice(0, 6);
}

export function CodeField({
  code,
  autoComplete = "one-time-code",
  setCode,
  busy,
  error,
  onIncomplete,
}: {
  code: string;
  autoComplete?: "one-time-code" | "off";
  setCode: (code: string) => void;
  busy: boolean;
  error: boolean;
  onIncomplete: () => void;
}) {
  const { help, read, readTyped } = useHelpFound();
  return (
    <div className="tp-field">
      {help}
      <label className="tp-label" htmlFor="otp-code">
        Sign-in code
      </label>
      <input
        className="tp-input"
        data-slot="input"
        id="otp-code"
        type="text"
        inputMode="numeric"
        autoComplete={autoComplete}
        dir="ltr"
        pattern="[0-9]{6}"
        required
        disabled={busy}
        aria-invalid={error || undefined}
        aria-describedby={error ? "otp-error" : undefined}
        value={code}
        onInvalid={(event) => {
          event.preventDefault();
          onIncomplete();
          event.currentTarget.focus();
        }}
        onPaste={(event) => {
          const text = event.clipboardData.getData("text");
          read(text);
          const pasted = codeDigits(text);
          if (pasted.length !== 6) return;
          event.preventDefault();
          setCode(pasted);
        }}
        onChange={(event) => {
          // Words first, before they are cut: dropped or filled in at once, or typed one letter at a time.
          read(event.currentTarget.value);
          readTyped(event.nativeEvent);
          setCode(codeDigits(event.currentTarget.value));
        }}
      />
    </div>
  );
}
