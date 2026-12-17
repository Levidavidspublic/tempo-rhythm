import { useState } from "react";
import { type Fields, fail } from "@/lib/insforge/flow/contract";
import { routes, type Screen } from "./routes";
import { Area, Button, Empty, Field, Form, Missing, Select, To, useFlow, value } from "./ui";

function Preferences() {
  const { prefs, t, preferences, lang, device, toggle, cal } = useFlow();
  return (
    <>
      <h2>{t("Language and display", "שפה ותצוגה")}</h2>
      <Form
        className="set-card"
        submit={async (d) => {
          const timeZone = value(d, "zone");
          try {
            new Intl.DateTimeFormat("en", { timeZone });
          } catch {
            return fail("validation");
          }
          return preferences({
            locale: value(d, "language") === "en" ? "en" : "he",
            weekStartsOn: Number(value(d, "week")) as 0 | 1 | 6,
            timeZone,
            theme: value(d, "theme") as Fields["user_preferences"]["theme"],
          });
        }}
      >
        <Select
          name="language"
          label={t("Language", "שפה")}
          items={{ en: "English", he: "עברית" }}
          defaultValue={lang}
        />
        <Select
          name="theme"
          label={t("Theme", "ערכת נושא")}
          items={{
            system: t("System", "מערכת"),
            light: t("Light", "בהירה"),
            dark: t("Dark", "כהה"),
          }}
          defaultValue={prefs.theme}
        />
        <Select
          name="week"
          label={t("Week starts on", "תחילת השבוע")}
          items={{
            0: t("Sunday", "יום ראשון"),
            1: t("Monday", "יום שני"),
            6: t("Saturday", "שבת"),
          }}
          defaultValue={prefs.weekStartsOn ?? 1}
        />
        <Field
          name="zone"
          required
          dir="ltr"
          label={t("Time zone (IANA)", "אזור זמן (IANA)")}
          defaultValue={cal.timeZone}
        />
      </Form>
      <section className="set-card">
        <h2>{t("Accessibility", "נגישות")}</h2>
        {(["largeText", "readingMode", "reducedMotion"] as const).map((key) => (
          <label key={key}>
            <input type="checkbox" checked={device[key]} onChange={() => toggle(key)} />
            {key === "largeText"
              ? t("Larger text", "טקסט מוגדל")
              : key === "readingMode"
                ? t("Reading mode", "מצב קריאה")
                : t("Reduce motion", "הפחתת תנועה")}
          </label>
        ))}
      </section>
    </>
  );
}
function Founder() {
  const { t, mock } = useFlow();
  const [subject, set] = useState("");
  const [body, write] = useState("");
  return (
    <>
      <Field label={t("Subject", "נושא")} value={subject} onChange={(e) => set(e.target.value)} />
      <Area label={t("Message", "הודעה")} value={body} onChange={(e) => write(e.target.value)} />
      {mock ? (
        <p>{t("Mail is off in practice.", "הדואר מושבת בהתנסות.")}</p>
      ) : (
        <a
          href={
            "mailto:amit@tempoflow.app?subject=" +
            encodeURIComponent(subject) +
            "&body=" +
            encodeURIComponent(body)
          }
        >
          {t("Open mail app", "פתיחת יישום הדואר")}
        </a>
      )}
    </>
  );
}
function Notifications() {
  const { t, rows, run, uid, client, prefs, preferences } = useFlow();
  return (
    <>
      <Button
        disabled={!rows.notifications.some((n) => !n.readAt)}
        onClick={() => run(() => client.markAllNotificationsRead(uid))}
      >
        {t("Mark all as read", "סימון הכול כנקרא")}
      </Button>
      {!rows.notifications.length && <Empty />}
      {rows.notifications.map((n) => (
        <section key={n._id}>
          <h3 dir="auto">{n.title}</h3>
          <p dir="auto">{n.body}</p>
          {n.readAt ? (
            <small>{t("Read", "נקראה")}</small>
          ) : (
            <Button onClick={() => run(() => client.markNotificationRead(uid, n._id))}>
              {t("Unread · Mark read", "לא נקראה · סימון כנקראה")}
            </Button>
          )}
        </section>
      ))}
      <section>
        <h2>{t("Alert preferences", "העדפות התראות")}</h2>
        <p>{t("Delivery is off in the prototype.", "אין משלוח התראות באב טיפוס.")}</p>
        <Form
          className="set-card"
          submit={(d) =>
            preferences({ emailReminders: d.has("email"), inAppNotifications: d.has("app") })
          }
        >
          <label>
            <input type="checkbox" name="email" defaultChecked={prefs.emailReminders} />
            {t("Email reminders", "תזכורות בדואר")}
          </label>
          <label>
            <input type="checkbox" name="app" defaultChecked={prefs.inAppNotifications} />
            {t("In-app notifications", "התראות ביישום")}
          </label>
        </Form>
      </section>
    </>
  );
}
export function Settings() {
  const {
    screen,
    account,
    uid,
    client,
    t,
    lang,
    run,
    queue,
    exit,
    mock,
    refreshAccount,
    connection,
    preferences,
  } = useFlow();
  switch (screen) {
    case "preferences":
      return <Preferences />;
    case "profile":
      return (
        <>
          <bdi dir="ltr">{mock ? t("Practice account", "חשבון התנסות") : account.user.email}</bdi>
          <Form
            className="paper"
            submit={async (d) => {
              await client.updateProfile(uid, { name: value(d, "name") });
              await refreshAccount();
            }}
          >
            <Field
              label={t("Display name", "שם לתצוגה")}
              required
              name="name"
              defaultValue={account.profile?.name ?? ""}
            />
          </Form>
        </>
      );
    case "notifications":
      return <Notifications />;
    case "integrations":
      return (
        <section>
          <h2>Executor</h2>
          {mock
            ? t("Connections are off in practice.", "חיבורים מושבתים בהתנסות.")
            : {
                pending_confirm: t("Waiting for confirmation", "ממתין לאישור"),
                connected: t("Connected", "מחובר"),
                needs_reauth: t("Sign in again", "נדרשת כניסה מחדש"),
                unavailable: t("Unavailable", "לא זמין"),
                revoking: t("Disconnecting", "מתנתק"),
                disconnected: t("Disconnected", "מנותק"),
              }[connection ?? "disconnected"]}
        </section>
      );
    case "privacy":
      return (
        <section>
          <p>
            {t(
              "Learning and anonymized sharing are off. No consent is collected here. You control what stays in memory.",
              "למידה ושיתוף אנונימי כבויים. אין כאן איסוף הסכמה. אפשר לבחור מה נשמר בזיכרון."
            )}
          </p>
          <To screen="memory" />
          {mock ? (
            <p>
              {t(
                "Policies are available on the sign-up page outside practice.",
                "מסמכי המדיניות זמינים בהרשמה מחוץ להתנסות."
              )}
            </p>
          ) : (
            <>
              <a href="/privacy">{t("Privacy policy", "מדיניות פרטיות")}</a>
              <a href="/terms">{t("Terms", "תנאים")}</a>
            </>
          )}
        </section>
      );
    case "founder":
      return <Founder />;
    case "billing":
      return (
        <section>
          <h2>
            {account.premium ? t("Premium active", "פרימיום פעיל") : t("Basic plan", "מסלול בסיסי")}
          </h2>
          <p>
            {t("Purchases are unavailable in this prototype.", "רכישות אינן זמינות באב הטיפוס.")}
          </p>
          <To className="primary" screen="trial" />
        </section>
      );
    case "trial":
      return (
        <>
          <p>
            {t(
              "After a trial ends, your account determines your access. Check your current plan.",
              "עם סיום הניסיון, הגישה תלויה במצב החשבון. אפשר לבדוק את המסלול הנוכחי."
            )}
          </p>
          <To className="primary" screen="billing" />
        </>
      );
    case "approvals":
      return account.access?.isAdmin && !mock ? (
        <>
          {!queue.length && <Empty />}
          {queue.map((row) => (
            <section key={row.id}>
              <bdi dir="ltr">{row.email ?? t("Unavailable", "לא זמין")}</bdi>
              <small>
                {row.status === "approved"
                  ? t("Approved", "מאושר")
                  : row.status === "pending"
                    ? t("Pending", "ממתין")
                    : t("Revoked", "הגישה בוטלה")}
              </small>
              <div className="line">
                {(["approved", "revoked"] as const).map((status) => (
                  <Button
                    key={status}
                    disabled={row.status === status}
                    onClick={() => {
                      if (!confirm(t("Confirm access change?", "לאשר את שינוי הגישה?"))) return;
                      run(async () => {
                        const latest = await client.account();
                        if (
                          latest.user.id !== uid ||
                          !latest.access?.isAdmin ||
                          latest.access.status !== "approved"
                        )
                          fail("forbidden");
                        await client.decideApproval(uid, row.id, status);
                      });
                    }}
                  >
                    {status === "approved" ? t("Approve", "אישור") : t("Revoke", "ביטול גישה")}
                  </Button>
                ))}
              </div>
            </section>
          ))}
        </>
      ) : (
        <Missing />
      );
    default: {
      const links: Screen[] = [
        "profile",
        "preferences",
        "notifications",
        "memory",
        "nags",
        "privacy",
        "integrations",
        "billing",
        "founder",
      ];
      if (account.access?.isAdmin && !mock) links.push("approvals");
      return (
        <>
          <section className="hero">
            <h2 dir="auto">{account.profile?.name}</h2>
            <bdi dir="ltr">{account.user.email}</bdi>
            <Button onClick={() => run(() => preferences({ locale: lang === "he" ? "en" : "he" }))}>
              {t("עברית", "English")}
            </Button>
          </section>
          <div className="tiles settings-list">
            {links.map((s) => (
              <To key={s} screen={s}>
                {routes[s][lang]}
              </To>
            ))}
          </div>
          <Button onClick={exit}>
            {mock ? t("Exit practice", "סיום התנסות") : t("Sign out", "יציאה")}
          </Button>
        </>
      );
    }
  }
}
