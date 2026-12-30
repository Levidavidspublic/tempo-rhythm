import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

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
  return (
    <div className="grid gap-2">
      <Label htmlFor="otp-code">Sign-in code</Label>
      <Input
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
          const pasted = codeDigits(event.clipboardData.getData("text"));
          if (pasted.length !== 6) return;
          event.preventDefault();
          setCode(pasted);
        }}
        onChange={(event) => setCode(codeDigits(event.currentTarget.value))}
      />
    </div>
  );
}
