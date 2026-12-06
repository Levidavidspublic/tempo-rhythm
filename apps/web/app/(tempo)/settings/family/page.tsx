"use client";

import { type FormEvent, useState } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";

type Member = { name: string; email: string; role: "owner" | "member" | "pending" };
const sample: Member[] = [
  { name: "Maya Ronen", email: "maya@example.com", role: "owner" },
  { name: "Yoni Ronen", email: "yoni@example.com", role: "member" },
  { name: "noa@example.com", email: "noa@example.com", role: "pending" },
];

export default function FamilyPage() {
  const { lang } = useLocale();
  const he = lang === "he";
  const [members, setMembers] = useState<Member[]>(sample);
  const [previous, setPrevious] = useState<Member[] | null>(null);
  const [email, setEmail] = useState("");
  const [duplicate, setDuplicate] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const roles = he
    ? { owner: "בעלים", member: "חבר משפחה", pending: "הזמנה בהמתנה" }
    : { owner: "Owner", member: "Member", pending: "Invite pending" };
  function change(next: Member[]) {
    setPrevious(members);
    setMembers(next);
    setDuplicate(false);
    setConfirmLeave(false);
  }
  function addExample(event: FormEvent) {
    event.preventDefault();
    const address = email.trim().toLowerCase();
    if (!address || !members.length || members.length >= 6) return;
    if (members.some((member) => member.email === address)) {
      setDuplicate(true);
      return;
    }
    change([...members, { name: address, email: address, role: "pending" }]);
    setEmail("");
  }
  return (
    <div className="tp-page" lang={lang} dir={he ? "rtl" : "ltr"}>
      <header className="tp-pagehead">
        <div className="tp-pagehead__text">
          <h1 className="tp-pagehead__title">{he ? "משפחה" : "Family"}</h1>
          <p>
            {he
              ? "דוגמה למשפחה של עד שישה אנשים. השינויים זמניים ואינם שולחים הזמנות או מעניקים גישה."
              : "Sample family of up to six people. Changes last on this page. No invitations are sent and no access is granted."}
          </p>
        </div>
      </header>
      <section className="tp-card" aria-labelledby="family-members">
        <div className="flex items-center justify-between gap-3">
          <h2 id="family-members">{he ? "חברי המשפחה" : "Members"}</h2>
          <output>
            <bdi>{members.length} / 6</bdi>
          </output>
        </div>
        {members.length === 0 ? (
          <p>{he ? "עזבתם את המשפחה לדוגמה." : "You left the sample family."}</p>
        ) : (
          <ul className="tp-list">
            {members.map((m) => (
              <li
                key={m.email}
                className="tp-list-row flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <bdi>{m.name}</bdi>
                  <p>{roles[m.role]}</p>
                </div>
                {m.role !== "owner" && (
                  <button
                    type="button"
                    className="tp-btn tp-btn--ghost"
                    aria-label={(he ? "הסרה: " : "Remove ") + m.name}
                    onClick={() => change(members.filter((member) => member.email !== m.email))}
                  >
                    {he ? "הסרה" : "Remove"}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      {members.length > 0 && (
        <>
          <section className="tp-card" aria-labelledby="family-email">
            <h2 id="family-email">{he ? "הזמנה לדוגמה" : "Sample invitation"}</h2>
            <form className="tp-toolbar" onSubmit={addExample}>
              <div className="tp-field tp-toolbar__grow">
                <label className="tp-label" htmlFor="family-address">
                  {he ? "כתובת לדוגמה" : "Example email address"}
                </label>
                <input
                  className="tp-input"
                  id="family-address"
                  type="email"
                  dir="ltr"
                  required
                  value={email}
                  autoComplete="off"
                  placeholder="name@example.com"
                  aria-invalid={duplicate || undefined}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setDuplicate(false);
                  }}
                />
              </div>
              <button
                type="submit"
                className="tp-btn tp-btn--primary"
                disabled={members.length >= 6}
              >
                {he ? "הוספה לדוגמה" : "Add to sample"}
              </button>
            </form>
            {duplicate && (
              <output>{he ? "הכתובת כבר ברשימה." : "That address is already on the list."}</output>
            )}
          </section>
          {confirmLeave ? (
            <div className="tp-card">
              <p>{he ? "לעזוב את המשפחה לדוגמה?" : "Leave the sample family?"}</p>
              <button type="button" className="tp-btn" onClick={() => change([])}>
                {he ? "עזיבה" : "Leave"}
              </button>
              <button
                type="button"
                className="tp-btn tp-btn--ghost"
                onClick={() => setConfirmLeave(false)}
              >
                {he ? "ביטול" : "Cancel"}
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="tp-btn tp-btn--ghost"
              onClick={() => setConfirmLeave(true)}
            >
              {he ? "עזיבת המשפחה לדוגמה" : "Leave sample family"}
            </button>
          )}
        </>
      )}
      {previous && (
        <button
          type="button"
          className="tp-btn"
          onClick={() => {
            setMembers(previous);
            setPrevious(null);
            setDuplicate(false);
            setConfirmLeave(false);
          }}
        >
          {he ? "ביטול השינוי האחרון" : "Undo last change"}
        </button>
      )}
    </div>
  );
}
