"use client";

import { type FormEvent, useRef, useState } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";

type Member = {
  email: string;
  name?: readonly [string, string];
  role: "owner" | "member" | "pending";
};

const SEATS = 6;
const SAMPLE_MEMBERS: Member[] = [
  { email: "maya@example.com", name: ["Maya Ronen", "מאיה רונן"], role: "owner" },
  { email: "yoni@example.com", name: ["Yoni Ronen", "יוני רונן"], role: "member" },
  { email: "guest@example.com", role: "pending" },
];

const COPY = {
  en: {
    title: "Family",
    sample: "Local sample. Nothing is sent or saved.",
    limit: "Up to 6 people. Each person keeps their own pages.",
    members: "Members",
    seats: (used: number) => `${used} of ${SEATS} seats used`,
    owner: "Owner",
    member: "Member",
    pending: "Invite pending",
    remove: "Remove",
    removeMember: (name: string) => `Remove ${name}`,
    inviteTitle: "Invite by email",
    invite: "Invite",
    leave: "Leave family",
    confirmLeave: "Leave this sample family?",
    confirmRemove: (name: string) => `Remove ${name} from this sample family?`,
    cancel: "Cancel",
    undo: "Undo",
    invited: "Sample invitation added.",
    removed: "Removed from the sample family.",
    left: "You left the sample family.",
    duplicate: "This email is already a member or has a pending invitation.",
    full: "All six seats are in use. Remove a member or a pending invitation to free a seat.",
    restored: "Change undone.",
  },
  he: {
    title: "משפחה",
    sample: "דוגמה מקומית. דבר אינו נשלח או נשמר.",
    limit: "עד 6 אנשים. לכל אחד נשמרים הדפים שלו.",
    members: "חברים",
    seats: (used: number) => `${used} מתוך ${SEATS} מקומות תפוסים`,
    owner: "בעלים",
    member: "חבר",
    pending: "הזמנה ממתינה",
    remove: "הסרה",
    removeMember: (name: string) => `הסרת ${name}`,
    inviteTitle: "הזמנה לפי אימייל",
    invite: "הזמנה",
    leave: "עזיבת המשפחה",
    confirmLeave: "לעזוב את המשפחה בדוגמה?",
    confirmRemove: (name: string) => `להסיר את ${name} מהמשפחה בדוגמה?`,
    cancel: "ביטול",
    undo: "ביטול הפעולה",
    invited: "הזמנה נוספה לדוגמה.",
    removed: "החבר הוסר מהמשפחה בדוגמה.",
    left: "עזבתם את המשפחה בדוגמה.",
    duplicate: "כתובת האימייל כבר שייכת לחבר או להזמנה ממתינה.",
    full: "כל ששת המקומות תפוסים. הסירו חבר או הזמנה ממתינה כדי לפנות מקום.",
    restored: "הפעולה בוטלה.",
  },
};

type Family = { members: Member[]; left: boolean };
type Change = "invited" | "removed" | "left";
type Pending = { kind: "leave" } | { kind: "remove"; member: Member };

export default function FamilyPage() {
  const { lang, dir } = useLocale();
  const copy = COPY[lang];
  const [family, setFamily] = useState<Family>({ members: SAMPLE_MEMBERS, left: false });
  const [email, setEmail] = useState("");
  const [duplicate, setDuplicate] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [undo, setUndo] = useState<{ previous: Family; change: Change } | null>(null);
  const [restored, setRestored] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const confirmation = useRef<HTMLDialogElement>(null);
  const full = family.members.length >= SEATS;

  function nameOf(member: Member) {
    return member.name?.[lang === "he" ? 1 : 0] ?? member.email;
  }

  function apply(next: Family, change: Change) {
    setUndo({ previous: family, change });
    setFamily(next);
    setDuplicate(false);
    setRestored(false);
  }

  function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (full) return;
    const address = email.trim().toLowerCase();
    if (family.members.some((member) => member.email === address)) {
      setDuplicate(true);
      return;
    }
    apply(
      { ...family, members: [...family.members, { email: address, role: "pending" }] },
      "invited"
    );
    setEmail("");
    if (family.members.length === SEATS - 1) heading.current?.focus();
  }

  function ask(action: Pending) {
    setPending(action);
    confirmation.current?.showModal();
  }

  function confirm() {
    if (!pending) return;
    confirmation.current?.close();
    if (pending.kind === "leave") {
      apply({ ...family, left: true }, "left");
    } else {
      const address = pending.member.email;
      apply(
        { ...family, members: family.members.filter((member) => member.email !== address) },
        "removed"
      );
    }
    heading.current?.focus();
  }

  function undoChange() {
    if (!undo) return;
    setFamily(undo.previous);
    setDuplicate(false);
    setUndo(null);
    setRestored(true);
    heading.current?.focus();
  }

  return (
    <div className="tp-page tp-page--narrow" lang={lang} dir={dir}>
      <header className="tp-pagehead">
        <div className="tp-pagehead__text">
          <h1 ref={heading} tabIndex={-1} className="tp-pagehead__title">
            {copy.title}
          </h1>
          <p className="tp-pagehead__sub">{copy.sample}</p>
        </div>
      </header>
      {!family.left && (
        <>
          <section className="tp-settings-section" aria-labelledby="family-members">
            <div className="tp-settings-section__head">
              <h2 id="family-members" className="tp-settings-section__title">
                {copy.members}
              </h2>
              <p className="tp-settings-section__desc">{copy.limit}</p>
              <p className="tp-settings-section__desc">{copy.seats(family.members.length)}</p>
            </div>
            <ul className="tp-list">
              {family.members.map((member) => (
                <li className="tp-setting-row" key={member.email}>
                  <div className="tp-setting-row__text">
                    <span className="tp-setting-row__label break-all">
                      <bdi>{nameOf(member)}</bdi>
                    </span>
                    <span className="tp-settings-section__desc">{copy[member.role]}</span>
                  </div>
                  {member.role !== "owner" && (
                    <button
                      className="tp-btn tp-btn--ghost"
                      type="button"
                      aria-label={copy.removeMember(nameOf(member))}
                      onClick={() => ask({ kind: "remove", member })}
                    >
                      {copy.remove}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
          <section className="tp-settings-section" aria-labelledby="family-invite">
            <div className="tp-settings-section__head">
              <h2 id="family-invite" className="tp-settings-section__title">
                {copy.inviteTitle}
              </h2>
              {full && <p className="tp-settings-section__desc">{copy.full}</p>}
            </div>
            <form className="tp-setting-row flex-wrap" onSubmit={invite}>
              <div className="tp-setting-row__text">
                <label htmlFor="family-email">{copy.inviteTitle}</label>
                <input
                  id="family-email"
                  className="tp-input min-w-0"
                  type="email"
                  maxLength={254}
                  dir="ltr"
                  placeholder="name@example.com"
                  required
                  disabled={full}
                  value={email}
                  aria-invalid={duplicate || undefined}
                  aria-describedby={duplicate ? "family-email-error" : undefined}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setDuplicate(false);
                  }}
                />
                {duplicate && (
                  <p id="family-email-error" role="alert">
                    {copy.duplicate}
                  </p>
                )}
              </div>
              <button type="submit" disabled={full} className="tp-btn tp-btn--primary">
                {copy.invite}
              </button>
            </form>
          </section>
          <div>
            <button
              className="tp-btn tp-btn--danger-ghost"
              type="button"
              onClick={() => ask({ kind: "leave" })}
            >
              {copy.leave}
            </button>
          </div>
        </>
      )}
      <output>{undo ? copy[undo.change] : restored ? copy.restored : ""}</output>
      {undo && (
        <div>
          <button type="button" className="tp-btn tp-btn--secondary" onClick={undoChange}>
            {copy.undo}
          </button>
        </div>
      )}
      <dialog
        ref={confirmation}
        className="tp-settings-section m-auto max-w-full"
        aria-labelledby="family-confirmation"
        onClose={() => setPending(null)}
      >
        <div className="tp-settings-section__head">
          <h2 id="family-confirmation" className="tp-settings-section__title">
            {pending?.kind === "remove"
              ? copy.confirmRemove(nameOf(pending.member))
              : copy.confirmLeave}
          </h2>
        </div>
        <form method="dialog" className="tp-setting-row flex-wrap">
          <button type="submit" className="tp-btn tp-btn--secondary">
            {copy.cancel}
          </button>
          <button type="button" className="tp-btn tp-btn--danger" onClick={confirm}>
            {pending?.kind === "remove" ? copy.remove : copy.leave}
          </button>
        </form>
      </dialog>
    </div>
  );
}
