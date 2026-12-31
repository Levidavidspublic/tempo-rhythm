"use client";

export const AGE_STATEMENT = "I am at least 13 years old.";

/** Never ticked beforehand. A plain checkbox, so that the keyboard and a screen reader use it as any other. */
export function AgeStatement({
  stated,
  missing,
  disabled,
  onChange,
  onMissing,
}: {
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
          Tick this box to create an account. Tempo is for people who are 13 or older.
        </p>
      )}
    </div>
  );
}

/** Help needs no account and no statement. It stands beside every form that can turn someone away. */
export function HelpNow() {
  const phone = "inline-flex min-h-12 min-w-12 items-center justify-center underline";
  return (
    <p data-help-now="">
      Need help now? In Israel, call{" "}
      <a href="tel:101" className={phone}>
        101
      </a>{" "}
      for an emergency or{" "}
      <a href="tel:1201" className={phone}>
        1201
      </a>{" "}
      for emotional support.
    </p>
  );
}
