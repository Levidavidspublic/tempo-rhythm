"use client";

import Link from "next/link";
import { MarketingChrome } from "@/components/marketing-pages/MarketingChrome";
import { useLocale } from "@/components/providers/LocaleProvider";
import styles from "./pricing.module.css";

// The four-card design export includes proposed paid tiers. Only the invited beta is available.
const copy = {
  en: {
    label: "Pricing",
    title: "Free during the beta.",
    intro:
      "Tempo Flow is a daily planner. We’re opening the beta to a few invited testers at a time.",
    plan: "Invited beta",
    price: "Free",
    facts: ["No card required", "No trial timer", "Use Tempo in your browser"],
    signIn: "Already invited? Sign in",
    faq: "Questions about access",
    offline: "You’re offline.",
    reconnect: "Reconnect to sign in.",
    questions: [
      [
        "How do I use my invitation?",
        "Open sign-in and enter the email address that was approved for your invitation.",
      ],
      ["Will I be charged?", "There is no payment step for the invited beta."],
      [
        "Can I use Hebrew?",
        "You can switch between English and Hebrew. Some screens are still in English.",
      ],
    ],
  },
  he: {
    label: "מחירים",
    title: "ללא תשלום בתקופת הבטא.",
    intro: "Tempo Flow הוא כלי לתכנון היום. הגישה לבטא נפתחת בהדרגה למספר מצומצם של מוזמנים.",
    plan: "בטא בהזמנה",
    price: "חינם",
    facts: ["אין צורך בכרטיס אשראי", "אין תקופת ניסיון קצובה", "השימוש ב־Tempo דרך הדפדפן"],
    signIn: "כבר קיבלתם הזמנה? כניסה",
    faq: "שאלות על הגישה לבטא",
    offline: "אין חיבור לרשת.",
    reconnect: "כדי להיכנס יש להתחבר לרשת.",
    questions: [
      ["איך משתמשים בהזמנה?", "בעמוד הכניסה מזינים את כתובת הדוא״ל שאושרה בהזמנה."],
      ["האם השימוש כרוך בתשלום?", "בבטא למוזמנים אין שלב תשלום."],
      ["אפשר להשתמש בעברית?", "אפשר לעבור בין עברית לאנגלית. חלק מהמסכים עדיין באנגלית."],
    ],
  },
} as const;

export default function PricingPage() {
  const { lang } = useLocale();
  const c = copy[lang];
  return (
    <MarketingChrome
      current="pricing"
      mainClassName={styles.main}
      offline={{ title: c.offline, body: c.reconnect, className: "" }}
    >
      <div lang={lang} dir={lang === "he" ? "rtl" : "ltr"}>
        <header className={styles.hero}>
          <p>{c.label}</p>
          <h1>{c.title}</h1>
          <p>{c.intro}</p>
        </header>
        <div className={styles.columns}>
          <section className={styles.card} aria-labelledby="beta-plan">
            <h2 id="beta-plan">{c.plan}</h2>
            <p className={styles.price}>{c.price}</p>
            <ul>
              {c.facts.map((fact) => (
                <li key={fact}>{fact}</li>
              ))}
            </ul>
            <Link className="tp-btn tp-btn--primary" href="/sign-in">
              {c.signIn}
            </Link>
          </section>
          <section className={styles.questions} aria-labelledby="pricing-questions">
            <h2 id="pricing-questions">{c.faq}</h2>
            {c.questions.map(([question, answer]) => (
              <details key={question}>
                <summary>{question}</summary>
                <p>{answer}</p>
              </details>
            ))}
          </section>
        </div>
      </div>
    </MarketingChrome>
  );
}
