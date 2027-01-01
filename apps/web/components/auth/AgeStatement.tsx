"use client";

export const AGE_STATEMENT = "I am at least 13 years old.";

/** Never ticked beforehand. A plain checkbox, so that the keyboard and a screen reader use it as any other. */
export function AgeStatement({
  signUp = true,
  stated,
  missing,
  disabled,
  onChange,
  onMissing,
}: {
  signUp?: boolean;
  stated: boolean;
  missing: boolean;
  disabled: boolean;
  onChange: (stated: boolean) => void;
  onMissing: () => void;
}) {
  return (
    <div className="grid gap-2">
      <label className="flex min-h-12 cursor-pointer items-center gap-3">
        <input
          id="age-statement"
          name="age-statement"
          type="checkbox"
          className="size-6 shrink-0 accent-primary"
          checked={stated}
          required
          disabled={disabled}
          aria-invalid={missing || undefined}
          aria-describedby={missing ? "age-statement-error" : undefined}
          onChange={(event) => onChange(event.currentTarget.checked)}
          onInvalid={(event) => {
            event.preventDefault();
            onMissing();
            // The email comes first. When it is missing too, it keeps the focus.
            const { form } = event.currentTarget;
            if (form?.querySelector("input:invalid") === event.currentTarget) event.currentTarget.focus();
          }}
        />
        <span>{AGE_STATEMENT}</span>
      </label>
      {missing && (
        <p id="age-statement-error" role="alert">
          Tick this box to {signUp ? "create an account" : "get a link"}. Tempo is for people who are 13 or older.
        </p>
      )}
    </div>
  );
}
