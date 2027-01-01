import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { HelpNow } from "./HelpNow";

// A native maxLength clips the clipboard before spaces can be removed.
export function codeDigits(value: string) {
  return value.replace(/\D/g, "").slice(0, 6);
}

/**
 * Words of danger that were pasted here, read before they are cut to digits. They stay on this device. The long word
 * lists load only when there are words at all. If they cannot load, help shows too.
 */
export async function danger(text: string, load = () => import("@/lib/ai/crisis")): Promise<boolean> {
  if (!/\p{L}/u.test(text)) return false;
  try {
    return (await load()).concern(text) !== null;
  } catch {
    return true;
  }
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
  const [help, showHelp] = useState(false);
  const read = (text: string) => void danger(text).then((yes) => yes && showHelp(true));
  return (
    <div className="grid gap-2">
      {help && (
        <section role="alert">
          <h2>Help is available</h2>
          <HelpNow />
        </section>
      )}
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
          const text = event.clipboardData.getData("text");
          read(text);
          const pasted = codeDigits(text);
          if (pasted.length !== 6) return;
          event.preventDefault();
          setCode(pasted);
        }}
        onChange={(event) => {
          // Dropped or filled-in words come this way.
          read(event.currentTarget.value);
          setCode(codeDigits(event.currentTarget.value));
        }}
      />
    </div>
  );
}
