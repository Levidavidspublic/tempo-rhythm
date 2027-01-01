/** Help needs no account and no statement. It stands above everything that can turn someone away. */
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
