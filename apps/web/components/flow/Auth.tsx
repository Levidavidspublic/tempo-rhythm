import { type ReactNode, useEffect, useRef, useState } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { browserAdapter } from "@/lib/insforge/flow/adapter";
import { reason, type Session } from "@/lib/insforge/flow/contract";
import { practice } from "@/lib/insforge/flow/practice";
import { Workspace } from "./App";
import { destination, isAuth, routes, type Screen } from "./routes";
import { Button, Field, Form, useFlow } from "./ui";
import { Brand, Mascot, useZenTheme } from "./Zen";
import "@tempo/ui/theme/tempo-flow-tokens.css";
import "./flow.css";

export function Onboarding() {
  const { t, account, uid, client, preferences, lang, refreshAccount } = useFlow();
  return (
    <Form
      label={t("Start my day", "מתחילים")}
      submit={async (data) => {
        await preferences({ locale: data.get("locale") === "he" ? "he" : "en" });
        await client.updateProfile(uid, {
          name: String(data.get("name")).trim(),
          onboardedAt: Date.now(),
        });
        await refreshAccount();
      }}
    >
      <Field
        label={t("What should we call you?", "איך לקרוא לך?")}
        name="name"
        defaultValue={account.profile?.name ?? ""}
        required
        pattern={".*\\S.*"}
      />
      <label>
        {t("Language", "שפה")}
        <select name="locale" defaultValue={lang}>
          <option value="en">English</option>
          <option value="he">עברית</option>
        </select>
      </label>
    </Form>
  );
}
export function FlowEntry({
  path,
  screen,
  legacy,
  onPractice,
  onLeave,
}: {
  path: string;
  screen: Screen;
  legacy?: ReactNode;
  onPractice: () => void;
  onLeave: () => void;
}) {
  const { lang, setLang } = useLocale();
  const theme = useZenTheme();
  const t = (en: string, he: string) => (lang === "he" ? he : en);
  const [live] = useState(() => browserAdapter());
  const [local, setLocal] = useState<ReturnType<typeof practice>>();
  const [session, setSession] = useState<Session>();
  const [address, email] = useState("");
  const [code, digits] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [requested, setRequested] = useState(false);
  const epoch = useRef(0);
  const signedOut = () => {
    setSession({ status: "signedOut" });
    digits("");
    email("");
  };
  useEffect(() => {
    if (leaving) return;
    if (local || !live.ready) {
      if (!local) setSession({ status: "signedOut" });
      return;
    }
    if (retry) setError("");
    async function check() {
      const token = ++epoch.current;
      try {
        const next = await live.restore();
        if (token !== epoch.current) return;
        setError("");
        setSession(next);
        if (next.status !== "signedOut") {
          email("");
          digits("");
        }
        if (next.status === "approved" && isAuth(screen)) {
          const params = new URLSearchParams(location.search);
          if (params.get("pairingRejected") !== "1")
            location.replace(destination(params.get("next"), next.account.access?.isAdmin));
        }
      } catch (e) {
        if (token !== epoch.current) return;
        setSession(undefined);
        setError(reason(e));
      }
    }
    void check();
    const off = live.subscribe(check);
    function foreground() {
      if (!document.hidden) void check();
    }
    document.addEventListener("visibilitychange", foreground);
    return () => {
      epoch.current++;
      off?.();
      document.removeEventListener("visibilitychange", foreground);
    };
  }, [local, live, screen, retry, leaving]);
  function leave() {
    epoch.current++;
    local?.signOut();
    signedOut();
    setLocal(undefined);
    setError("");
    history.replaceState(null, "", "/sign-in");
    if (local) onLeave();
    else {
      setLeaving(true);
      void live
        .signOut()
        .catch(() => setError("unconfirmed"))
        .finally(() => setLeaving(false));
    }
  }
  function start() {
    onPractice();
    const instance = practice();
    epoch.current++;
    setLocal(instance);
    setSession({ status: "approved", account: instance.account, client: instance.client });
    email("");
    digits("");
    setError("");
    history.pushState(null, "", "/onboarding");
  }
  if (session?.status === "approved" && (local || !isAuth(screen))) {
    return (
      <Workspace
        key={session.account.user.id + String(session.account.access?.isAdmin)}
        session={session}
        path={path}
        mock={!!local}
        exit={leave}
        invalidate={() => {
          setSession(undefined);
          setRetry((v) => v + 1);
        }}
      />
    );
  }
  if (legacy && !local)
    return (
      <div
        className="tf auth gateway"
        data-tempo-flow=""
        data-zen-theme={theme}
        dir={lang === "he" ? "rtl" : "ltr"}
        lang={lang}
      >
        <a className="skip" href="#main">
          {t("Skip to sign in", "דילוג לכניסה")}
        </a>
        <section>
          {legacy}
          <div className="tf-entry">
            <Button className="primary" disabled={!session} onClick={start}>
              {t(
                "Try Tempo Flow in practice · clears on reload",
                "התנסות בטמפו · הנתונים נמחקים ברענון"
              )}
            </Button>
          </div>
        </section>
      </div>
    );
  const signup = screen === "signUp",
    verify = screen === "verify" && !!address;
  function navigate(next: Screen) {
    const dest = destination(new URLSearchParams(location.search).get("next"));
    history.pushState(
      null,
      "",
      routes[next].path + (dest === "/today" ? "" : `?next=${encodeURIComponent(dest)}`)
    );
    setRequested(false);
    digits("");
    setError("");
  }
  async function submit(action: "send" | "verify" | "resend") {
    if (busy || leaving) return;
    const token = epoch.current;
    setBusy(true);
    setError("");
    try {
      if (action === "verify") {
        await live.verifyCode(address, code);
        if (token === epoch.current) {
          digits("");
          setRetry((v) => v + 1);
        }
      } else {
        await live.requestCode(address);
        if (token !== epoch.current) return;
        if (action === "send") navigate("verify");
        else {
          digits("");
          setRequested(true);
        }
      }
    } catch (e) {
      if (token === epoch.current) {
        setError(reason(e));
        digits("");
      }
    } finally {
      setBusy(false);
    }
  }
  const waiting = session?.status === "restricted" || session?.status === "approved";
  return (
    <main
      data-tempo-flow=""
      data-zen-theme={theme}
      className="tf auth"
      dir={lang === "he" ? "rtl" : "ltr"}
      lang={lang}
    >
      <a className="skip" href="#flow-access">
        {t("Skip to account access", "דילוג לגישה לחשבון")}
      </a>
      <section>
        <div className="line">
          <Brand />
          <Button onClick={() => setLang(lang === "he" ? "en" : "he")}>
            {t("עברית", "English")}
          </Button>
        </div>
        <Mascot pose={waiting ? "resting" : "steady"} />
        <h1 id="flow-access" tabIndex={-1}>
          {!session
            ? t("Account access", "גישה לחשבון")
            : waiting
              ? session.account.access?.status === "pending"
                ? t("Waiting for approval", "ממתינים לאישור")
                : t("Access unavailable", "הגישה אינה זמינה")
              : routes[verify ? "verify" : signup ? "signUp" : "signIn"][lang]}
        </h1>
        {error && (
          <p role="alert">
            {error === "invalid-code"
              ? t("Check the code or request another.", "כדאי לבדוק את הקוד או לבקש קוד נוסף.")
              : error === "invalid-email"
                ? t("Check the address.", "יש לבדוק את הכתובת.")
                : t(
                    "Couldn’t verify the request. Please try again.",
                    "הבקשה לא אומתה. אפשר לנסות שוב."
                  )}
          </p>
        )}
        {!session ? (
          error ? (
            <Button className="primary" onClick={() => setRetry((v) => v + 1)}>
              {t("Retry", "ניסיון נוסף")}
            </Button>
          ) : (
            <output>{t("Checking access…", "בודקים גישה…")}</output>
          )
        ) : waiting ? (
          <>
            <Button className="primary" onClick={() => setRetry((v) => v + 1)}>
              {t("Check again", "בדיקה חוזרת")}
            </Button>
            <Button onClick={leave}>{t("Sign out", "יציאה")}</Button>
          </>
        ) : (
          <>
            {!live.ready && (
              <p>
                {t(
                  "Email codes need the InsForge connection and shared client. You can practice offline.",
                  "שליחת קוד דורשת חיבור ל־InsForge והגדרת הלקוח המשותף. אפשר להתנסות ללא חיבור."
                )}
              </p>
            )}
            {signup && (
              <p>
                {t("New accounts need approval.", "חשבונות חדשים דורשים אישור.")}{" "}
                <a href="/terms">{t("Terms", "תנאים")}</a> ·{" "}
                <a href="/privacy">{t("Privacy", "פרטיות")}</a>
              </p>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submit(verify ? "verify" : "send");
              }}
            >
              {verify ? (
                <>
                  <Field
                    label={t("Six-digit code", "קוד בן שש ספרות")}
                    dir="ltr"
                    autoComplete="one-time-code"
                    required
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={code}
                    onChange={(e) => digits(e.target.value)}
                  />
                  {requested && (
                    <output>{t("Check your inbox again.", "כדאי לבדוק שוב את הדואר.")}</output>
                  )}
                </>
              ) : (
                <Field
                  label={t("Email", "דואר אלקטרוני")}
                  id={signup ? "sign-up-email" : "sign-in-email"}
                  required
                  type="email"
                  autoComplete="email"
                  value={address}
                  onChange={(e) => email(e.target.value)}
                />
              )}
              <Button type="submit" disabled={busy || !live.ready} className="primary">
                {verify
                  ? t("Verify code", "אימות קוד")
                  : t("Request sign-in code", "בקשת קוד כניסה")}
              </Button>
            </form>
            <div className="line">
              {verify && (
                <Button disabled={busy} onClick={() => submit("resend")}>
                  {t("Resend", "שליחה חוזרת")}
                </Button>
              )}
              <Button
                disabled={busy}
                onClick={() => navigate(signup || verify ? "signIn" : "signUp")}
              >
                {verify
                  ? t("Edit address", "עריכת כתובת")
                  : routes[signup ? "signIn" : "signUp"][lang]}
              </Button>
            </div>
            <hr />
            <p>
              {t(
                "Practice starts empty and clears on exit or reload.",
                "ההתנסות מתחילה ללא נתונים ונמחקת ביציאה או ברענון."
              )}
            </p>
            <Button className={!live.ready ? "primary" : undefined} disabled={busy} onClick={start}>
              {t("Start practice", "התחלת התנסות")}
            </Button>
          </>
        )}
      </section>
    </main>
  );
}
