import {
  type ComponentProps,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
} from "react";
import type {
  Account,
  Approval,
  Backend,
  Connection,
  FailureCode,
  Fields,
  Lang,
  Tables,
} from "@/lib/insforge/flow/contract";
import type { calendar } from "@/lib/insforge/flow/dates";
import type { operations } from "@/lib/insforge/flow/operations";
import type { Timer } from "./Life";
import type { candidates } from "./Personal";
import { betaScreens, routes, type Screen } from "./routes";

export type Translate = (en: string, he: string) => string;
export type Device = {
  largeText: boolean;
  readingMode: boolean;
  reducedMotion: boolean;
  plainMode: boolean;
};
export type Answer = { answer: "now" | "snooze" | "notToday"; until: number | null };
export type View = ReturnType<typeof operations> & {
  t: Translate;
  failure?: FailureCode;
  lang: Lang;
  screen: Screen;
  id: string;
  rows: Tables;
  uid: string;
  client: Backend;
  account: Account;
  mock: boolean;
  day: string;
  cal: ReturnType<typeof calendar>;
  prefs: Fields["user_preferences"];
  device: Device;
  toggle: (key: keyof Device) => void;
  go: (screen: Screen, id?: string) => void;
  run: (write: () => Promise<unknown>, after?: () => void) => void;
  exit: () => void;
  preferences: (fields: Fields["user_preferences"]) => Promise<void>;
  refreshAccount: () => Promise<void>;
  focus?: Timer;
  setFocus: (timer?: Timer) => void;
  memoryReview: ReturnType<typeof candidates>;
  setMemoryReview: React.Dispatch<React.SetStateAction<View["memoryReview"]>>;
  draft: string;
  setDraft: (s: string) => void;
  answers: Record<string, Answer>;
  answer: (id: string, a: Answer) => void;
  queue: Approval[];
  connection: Connection;
};
export const Context = createContext<View | null>(null);
export function useFlow() {
  const view = useContext(Context);
  if (!view) throw new Error("Missing flow provider");
  return view;
}
export function Button(props: ComponentProps<"button">) {
  return <button type="button" {...props} />;
}
export function To({
  screen,
  id,
  children,
  ...props
}: { screen: Screen; id?: string } & Omit<ComponentProps<"button">, "id">) {
  const { go, lang, mock } = useFlow();
  if (!mock && !betaScreens.has(screen)) return null;
  return (
    <Button {...props} onClick={() => go(screen, id)}>
      {children ?? routes[screen][lang]}
    </Button>
  );
}
export function Links({
  to,
  segmented = false,
  primary,
}: {
  to: Screen[];
  segmented?: boolean;
  primary?: Screen;
}) {
  const { screen: active } = useFlow();
  return (
    <div className={segmented ? "segmented" : "line"}>
      {to.map((screen) => (
        <To
          key={screen}
          screen={screen}
          aria-current={active === screen ? "page" : undefined}
          className={primary === screen ? "primary" : undefined}
        />
      ))}
    </div>
  );
}
export function Empty({ children }: { children?: ReactNode }) {
  const { t } = useFlow();
  return <p className="quiet">{children ?? t("Nothing here yet.", "עדיין אין כאן פריטים.")}</p>;
}
export function Missing({ back = "today" }: { back?: Screen }) {
  const { t } = useFlow();
  return (
    <section>
      <p>{t("This item is unavailable.", "הפריט אינו זמין.")}</p>
      <To screen={back}>{t("Go back", "חזרה")}</To>
    </section>
  );
}
export function Field({ label, ...props }: { label: string } & ComponentProps<"input">) {
  return (
    <label>
      {label}
      <input
        dir={["date", "time", "number", "email"].includes(props.type ?? "") ? "ltr" : "auto"}
        {...props}
      />
    </label>
  );
}
export function Area({ label, ...props }: { label: string } & ComponentProps<"textarea">) {
  return (
    <label>
      {label}
      <textarea dir="auto" rows={5} {...props} />
    </label>
  );
}
export function Select({
  label,
  items,
  ...props
}: { label: string; items: Record<string, string> } & ComponentProps<"select">) {
  return (
    <label>
      {label}
      <select {...props}>
        {Object.entries(items).map(([value, title]) => (
          <option key={value} value={value} dir="auto">
            {title}
          </option>
        ))}
      </select>
    </label>
  );
}
export const value = (data: FormData, key: string) => String(data.get(key) ?? "").trim();
export function Form({
  submit,
  children,
  label,
  clear,
  after,
  className,
  primary = true,
}: {
  primary?: boolean;
  submit: (data: FormData) => Promise<unknown>;
  children: ReactNode;
  label?: string;
  clear?: boolean;
  after?: () => void;
  className?: string;
}) {
  const { run, t, failure } = useFlow();
  return (
    <form
      aria-describedby={failure ? "flow-error" : undefined}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget,
          data = new FormData(form);
        run(
          () => submit(data),
          () => {
            if (clear) form.reset();
            after?.();
          }
        );
      }}
    >
      {children}
      <Button className={primary ? "primary" : undefined} type="submit">
        {label ?? t("Save", "שמירה")}
      </Button>
    </form>
  );
}
export function Sheet({
  close,
  label,
  children,
}: {
  close: () => void;
  label: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t, failure } = useFlow();
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog aria-label={label} ref={ref} onCancel={close}>
      <div className="line">
        <h2>{label}</h2>
        <Button onClick={close}>{t("Close", "סגירה")}</Button>
      </div>
      {failure && (
        <p role="alert">
          {failure === "validation"
            ? t(
                "Check your input, including the local time range.",
                "יש לבדוק את השדות ואת טווח השעות המקומיות."
              )
            : t(
                "Couldn’t save. Close this panel to check the current record.",
                "לא ניתן לשמור. אפשר לסגור את החלונית ולבדוק את הרשומה הנוכחית."
              )}
        </p>
      )}
      {children}
    </dialog>
  );
}
export const levels = (t: Translate) => ({
  high: t("High", "גבוהה"),
  medium: t("Medium", "בינונית"),
  low: t("Low", "נמוכה"),
});
export const statuses = (t: Translate) => ({
  todo: t("To do", "לביצוע"),
  in_progress: t("In progress", "בתהליך"),
  done: t("Done", "הושלם"),
  cancelled: t("Cancelled", "בוטל"),
});
export function Remove({ onClick }: { onClick: () => Promise<unknown> }) {
  const { run, t } = useFlow();
  return (
    <Button className="remove" onClick={() => run(onClick)}>
      {t("Remove", "הסרה")}
    </Button>
  );
}
