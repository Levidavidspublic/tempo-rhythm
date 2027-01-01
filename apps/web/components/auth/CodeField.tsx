import { useEffect, useRef } from "react";
import { WritingInput } from "@/components/coach-crisis/WritingField";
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
  const field = useRef<HTMLInputElement>(null);
  // The field shows no letters, so Backspace often changes nothing in it. Only this event tells of it then.
  useEffect(() => {
    const box = field.current;
    const deletes = (event: InputEvent) => {
      if (event.inputType.startsWith("delete")) readTyped(event);
    };
    box?.addEventListener("beforeinput", deletes);
    return () => box?.removeEventListener("beforeinput", deletes);
  }, [readTyped]);
  return (
    <div className="tp-field">
      {help}
      <label className="tp-label" htmlFor="otp-code">
        Sign-in code
      </label>
      <WritingInput
        ref={field}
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
        aria-describedby={error ? "otp-error" : undefined}
        value={code}
        onInvalid={(event) => {
          event.preventDefault();
          onIncomplete();
          event.currentTarget.focus();
        }}
        onPaste={(event) => {
          const text = event.clipboardData.getData("text");
          // Alone, and behind what was typed before it. Then it may be cut.
          read(text);
          readTyped({ data: text, inputType: "insertFromPaste" });
          const pasted = codeDigits(text);
          if (pasted.length !== 6) return;
          event.preventDefault();
          setCode(pasted);
        }}
        onChange={(event) => {
          // Words first, before they are cut: dropped or filled in at once, or typed one letter at a time.
          const { value } = event.currentTarget;
          read(value);
          // A paste and a deletion were read before. What is dropped or filled in brings no words of its own, so the field's count.
          const { data, inputType } = event.nativeEvent as InputEvent;
          if (inputType !== "insertFromPaste" && !inputType?.startsWith("delete"))
            readTyped({ data: data ?? value, inputType: inputType ?? "" });
          setCode(codeDigits(value));
        }}
      />
    </div>
  );
}
