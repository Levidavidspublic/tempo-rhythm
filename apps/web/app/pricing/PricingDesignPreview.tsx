"use client";
import "@tempo/ui/theme/tempo-flow-tokens.css";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";
import "./pricing-design.css";
type Words = {
  he: boolean;
  word: (english: string) => string;
  setLang: (lang: "en" | "he") => void;
};
const hebrew: Record<string, string> = {
  Main: "ניווט ראשי",
  Footer: "ניווט בתחתית העמוד",
  Pricing: "מחירים",
  Contact: "יצירת קשר",
  "Beta tester? Sign in": "בודקי בטא? כניסה",
  "Clear prices.": "מחירים ברורים.",
  "Always visible.": "תמיד גלויים.",
  "Tempo Flow is free for invited testers. Sign in with your approved email to plan your day.":
    "Tempo Flow זמין ללא תשלום למוזמנים. נכנסים עם כתובת הדוא״ל שאושרה כדי לתכנן את היום.",
  "Tempo metronome — In flow — arm swings steadily": "מטרונום Tempo — בזרימה — היד נעה בקצב יציב",
  "No hidden plans": "בלי תוכניות נסתרות",
  "Every price on one page.": "כל מחיר בעמוד אחד.",
  "Invited beta": "בטא בהזמנה",
  "Use your approved email.": "נכנסים עם הדוא״ל שאושר.",
  "No card required": "אין צורך בכרטיס",
  "Free while in beta.": "ללא תשלום בבטא.",
  FAQ: "שאלות נפוצות",
  Questions: "שאלות",
  "Who can sign in?": "מי יכול להיכנס?",
  "Only invited testers with approved accounts have access.":
    "הגישה פתוחה רק למוזמנים עם חשבון שאושר.",
  "Is there a password?": "יש סיסמה?",
  "Enter your approved email and follow the sign-in instructions in your inbox.":
    "מזינים את כתובת הדוא״ל שאושרה ופועלים לפי הוראות הכניסה שבתיבת הדואר.",
  "Does it work in Hebrew?": "זה עובד בעברית?",
  "You can choose English or Hebrew. Some screens are still in English.":
    "אפשר לבחור באנגלית או בעברית. חלק מהמסכים עדיין באנגלית.",
  "Is there a trial timer?": "האם יש מגבלת זמן לניסיון?",
  "The invited beta has no billing timer or checkout.":
    "בבטא למוזמנים אין מונה לחיוב או שלב לתשלום.",
  "Do I need to install an app?": "האם צריך להתקין אפליקציה?",
  "Tempo runs in your browser.": "Tempo פועל בדפדפן.",
  "Is Tempo therapy?": "Tempo זה טיפול?",
  "No. Tempo is a coach for planning and doing. It is not a therapist or counselor.":
    "לא. Tempo הוא מאמן לתכנון ולעשייה. הוא לא מטפל ולא יועץ.",
  "Your brain deserves better than another to-do list.": "המוח שלכם מגיע ליותר מעוד רשימת מטלות.",
  "Already invited? Sign in with your approved email.": "כבר הוזמנתם? נכנסים עם הדוא״ל שאושר.",
  "Tempo metronome — On a break — arm at rest, tea in hand":
    "מטרונום Tempo — בהפסקה — היד נחה, תה ביד",
  "Tempo Flow · Find your rhythm.": "Tempo Flow · מוצאים את הקצב.",
  "Tempo is a coach, not a therapist. If you're in crisis, contact your local emergency line.":
    "Tempo הוא מאמן, לא מטפל. אם אתם במשבר, פנו לקו החירום המקומי.",
  Privacy: "פרטיות",
  Terms: "תנאים",
};
function ArtworkDefinitions() {
  return (
    <>
      <svg className="pricingRule1" width="0" height="0" aria-hidden="true">
        <defs>
          <filter id="tf-wc" x="-30%" y="-30%" width="160%" height="160%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.011"
              numOctaves="4"
              seed="17"
              result="n"
            />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="46" result="d" />
            <feGaussianBlur in="d" stdDeviation="9" />
          </filter>
          <filter id="tf-wce" x="-30%" y="-30%" width="160%" height="160%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.011"
              numOctaves="4"
              seed="17"
              result="n"
            />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="46" result="d" />
            <feGaussianBlur in="d" stdDeviation="1.6" />
          </filter>
          <filter id="tf-wb" x="-10%" y="-40%" width="120%" height="180%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.02 0.08"
              numOctaves="3"
              seed="23"
              result="n"
            />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="26" result="d" />
            <feGaussianBlur in="d" stdDeviation="6" />
          </filter>
          <filter id="tf-tear" x="-2%" y="-50%" width="104%" height="200%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.035"
              numOctaves="3"
              seed="29"
              result="n"
            />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="16" />
          </filter>
          <filter id="tf-fibre">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.9"
              numOctaves="2"
              seed="31"
              stitchTiles="stitch"
            />
            <feColorMatrix
              type="matrix"
              values="0 0 0 0 0.36  0 0 0 0 0.32  0 0 0 0 0.27  0 0 0 0.075 0"
            />
          </filter>
          <filter id="tf-char" x="-6%" y="-6%" width="112%" height="112%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.85"
              numOctaves="2"
              seed="6"
              result="g"
            />
            <feColorMatrix
              in="g"
              type="matrix"
              values="0 0 0 0 0.22  0 0 0 0 0.18  0 0 0 0 0.14  0 0 0 0.32 0"
              result="g2"
            />
            <feComposite in="g2" in2="SourceAlpha" operator="in" result="grain" />
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.035"
              numOctaves="3"
              seed="14"
              result="w"
            />
            <feColorMatrix
              in="w"
              type="matrix"
              values="0 0 0 0 0.45  0 0 0 0 0.35  0 0 0 0 0.25  0 0 0 0.5 -0.12"
              result="w2"
            />
            <feComposite in="w2" in2="SourceAlpha" operator="in" result="wash" />
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.04"
              numOctaves="2"
              seed="3"
              result="n"
            />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" result="edge" />
            <feMerge>
              <feMergeNode in="edge" />
              <feMergeNode in="wash" />
              <feMergeNode in="grain" />
            </feMerge>
          </filter>
          <filter id="tf-char-ink" x="-6%" y="-6%" width="112%" height="112%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.85"
              numOctaves="2"
              seed="6"
              result="g"
            />
            <feColorMatrix
              in="g"
              type="matrix"
              values="0 0 0 0 0.1  0 0 0 0 0.09  0 0 0 0 0.08  0 0 0 0.38 0"
              result="g2"
            />
            <feComposite in="g2" in2="SourceAlpha" operator="in" result="grain" />
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.035"
              numOctaves="3"
              seed="14"
              result="w"
            />
            <feColorMatrix
              in="w"
              type="matrix"
              values="0 0 0 0 0.3  0 0 0 0 0.28  0 0 0 0 0.26  0 0 0 0.55 -0.12"
              result="w2"
            />
            <feComposite in="w2" in2="SourceAlpha" operator="in" result="wash" />
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.05"
              numOctaves="2"
              seed="4"
              result="n"
            />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="4.5" result="edge" />
            <feMerge>
              <feMergeNode in="edge" />
              <feMergeNode in="wash" />
              <feMergeNode in="grain" />
            </feMerge>
          </filter>
          <filter id="tf-text-a" x="-2%" y="-10%" width="104%" height="120%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.35"
              numOctaves="3"
              seed="7"
              result="g"
            />
            <feColorMatrix
              in="g"
              type="matrix"
              values="0 0 0 0 0.97  0 0 0 0 0.95  0 0 0 0 0.91  0 0 0 0.55 -0.3"
              result="g2"
            />
            <feComposite in="g2" in2="SourceAlpha" operator="in" result="speck" />
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.07"
              numOctaves="2"
              seed="5"
              result="n"
            />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="1.1" result="edge" />
            <feMerge>
              <feMergeNode in="edge" />
              <feMergeNode in="speck" />
            </feMerge>
          </filter>
        </defs>
      </svg>
      <svg className="tf-fibre" aria-hidden="true">
        <rect width="100%" height="100%" filter="url(#tf-fibre)" />
      </svg>
    </>
  );
}
function PricingNavigation({ he, word, setLang }: Words) {
  return (
    <header className="tf-navin pricingRule2" data-component="SiteHeader">
      <div className="tf-glass pricingRule3">
        <a className="pricingRule4" href="/">
          <svg className="pricingRule5" role="img" aria-label="Tempo Flow" viewBox="0 0 32 32">
            <rect width="32" height="32" rx="7" fill="var(--tp-seal)" />
            <path d="M11.6 6.5h8.8l4.6 19.2H7z" fill="var(--tp-ground)" />
            <rect x="5.8" y="25" width="20.4" height="2.6" rx="1.2" fill="var(--tp-ground)" />
            <path d="M11.1 9.4h9.8v3.3h-3.3v9.2h-3.2v-9.2h-3.3z" fill="var(--tp-seal)" />
            <circle cx="16" cy="22.4" r="1.9" fill="var(--tp-seal)" />
          </svg>
          <span className="pricingRule6">{"Tempo Flow"}</span>
        </a>
        <nav className="pricingRule7" aria-label={word("Main")}>
          <a className="pricingRule8" aria-current="page" href="/pricing">
            {word("Pricing")}
          </a>
          <a className="pricingRule9" href="#pricing-questions">
            {word("FAQ")}
          </a>
          <a className="pricingRule9" href="/contact">
            {word("Contact")}
          </a>
          <button
            className="pricingRule10"
            lang={he ? "en" : "he"}
            type="button"
            onClick={() => setLang(he ? "en" : "he")}
          >
            {he ? "English" : "עברית"}
          </button>
          <a className="tf-shine pricingRule11" href="/sign-in">
            {word("Beta tester? Sign in")}
          </a>
        </nav>
      </div>
    </header>
  );
}
function PricingHero({ word }: Words) {
  return (
    <section className="pricingRule12">
      <div className="tf-wc-layer tf-depth  pricingRule13" aria-hidden="true">
        <svg className="pricingRule14" viewBox="0 0 1000 600" preserveAspectRatio="none">
          <path
            d="M369.0 430.0 L356.0 445.8 L350.0 461.0 L354.2 478.3 L365.4 499.6 L376.1 524.3 L378.0 548.8 L366.6 568.6 L343.2 580.7 L313.6 585.5 L284.0 586.4 L258.2 587.8 L236.1 592.2 L215.6 598.7 L194.4 604.2 L172.2 606.2 L150.0 604.4 L128.3 601.6 L106.2 601.6 L81.4 606.4 L52.3 614.0 L20.1 619.5 L-10.5 617.4 L-33.5 604.4 L-44.9 582.0 L-45.2 554.9 L-39.5 528.8 L-35.4 507.3 L-38.6 490.9 L-50.2 477.4 L-66.5 463.6 L-81.6 447.8 L-90.3 430.0 L-90.5 411.5 L-83.4 393.8 L-72.1 377.4 L-59.3 362.4 L-46.7 348.0 L-34.6 333.8 L-23.1 319.2 L-12.4 303.3 L-2.1 285.5 L9.2 265.7 L23.6 245.6 L43.1 228.7 L68.0 219.1 L96.4 219.7 L124.7 229.9 L150.0 245.6 L171.4 260.4 L191.0 269.1 L212.2 270.1 L236.9 266.3 L264.4 263.1 L290.9 265.6 L312.4 275.6 L327.4 291.6 L337.6 309.9 L347.0 327.3 L358.6 343.0 L372.1 358.2 L383.4 374.8 L387.4 393.2 L381.7 412.2 Z"
            fill="var(--tp-wave-light)"
            opacity="0.42"
            filter="url(#tf-wc)"
          />
          <path
            d="M369.0 430.0 L356.0 445.8 L350.0 461.0 L354.2 478.3 L365.4 499.6 L376.1 524.3 L378.0 548.8 L366.6 568.6 L343.2 580.7 L313.6 585.5 L284.0 586.4 L258.2 587.8 L236.1 592.2 L215.6 598.7 L194.4 604.2 L172.2 606.2 L150.0 604.4 L128.3 601.6 L106.2 601.6 L81.4 606.4 L52.3 614.0 L20.1 619.5 L-10.5 617.4 L-33.5 604.4 L-44.9 582.0 L-45.2 554.9 L-39.5 528.8 L-35.4 507.3 L-38.6 490.9 L-50.2 477.4 L-66.5 463.6 L-81.6 447.8 L-90.3 430.0 L-90.5 411.5 L-83.4 393.8 L-72.1 377.4 L-59.3 362.4 L-46.7 348.0 L-34.6 333.8 L-23.1 319.2 L-12.4 303.3 L-2.1 285.5 L9.2 265.7 L23.6 245.6 L43.1 228.7 L68.0 219.1 L96.4 219.7 L124.7 229.9 L150.0 245.6 L171.4 260.4 L191.0 269.1 L212.2 270.1 L236.9 266.3 L264.4 263.1 L290.9 265.6 L312.4 275.6 L327.4 291.6 L337.6 309.9 L347.0 327.3 L358.6 343.0 L372.1 358.2 L383.4 374.8 L387.4 393.2 L381.7 412.2 Z"
            fill="none"
            stroke="var(--tp-wave-light)"
            strokeWidth="2"
            opacity="0.34"
            filter="url(#tf-wce)"
          />
          <path
            d="M313.9 406.0 L307.2 414.8 L308.1 423.8 L315.9 435.0 L325.4 448.7 L329.7 462.9 L324.1 474.2 L308.4 479.7 L286.9 479.1 L265.9 475.1 L250.0 472.3 L240.3 474.7 L234.2 483.1 L227.8 495.0 L218.7 505.9 L206.6 511.9 L193.2 512.3 L180.1 509.5 L167.4 507.0 L153.8 507.3 L138.0 509.9 L120.7 511.8 L104.8 509.2 L93.7 500.6 L89.2 487.1 L89.9 472.1 L91.1 459.2 L87.8 449.9 L77.9 443.2 L63.5 436.7 L50.2 428.2 L44.3 417.4 L48.9 406.0 L62.5 396.0 L79.4 388.3 L93.5 382.4 L100.7 376.1 L101.2 367.7 L98.6 356.7 L97.4 344.7 L100.5 333.7 L108.5 325.5 L119.6 320.1 L131.6 316.1 L143.1 311.6 L154.1 305.5 L165.7 298.2 L178.7 291.0 L193.2 286.0 L208.5 284.8 L223.3 288.0 L236.2 295.3 L246.5 305.7 L253.9 317.4 L259.3 328.9 L264.4 338.3 L271.6 344.9 L282.6 348.8 L297.5 351.7 L314.0 355.6 L328.0 362.5 L335.1 372.4 L333.5 384.2 L324.7 395.9 Z"
            fill="var(--tp-wave-light)"
            opacity="0.29"
            filter="url(#tf-wc)"
          />
          <path
            d="M1075.3 110.0 L1083.3 127.2 L1086.1 145.1 L1083.0 162.8 L1075.4 179.6 L1065.4 195.6 L1054.1 211.1 L1040.7 225.7 L1024.2 238.1 L1004.2 247.0 L982.0 252.4 L960.3 256.3 L940.8 262.2 L923.5 273.2 L905.7 289.2 L884.8 306.3 L860.0 317.5 L833.9 316.5 L811.3 301.1 L795.7 275.4 L786.6 248.2 L778.6 228.8 L763.8 222.3 L736.8 227.1 L698.2 236.2 L655.9 240.7 L621.0 234.6 L602.7 217.3 L602.9 193.1 L615.8 167.8 L631.2 145.5 L640.0 126.9 L639.6 110.0 L634.1 92.6 L631.4 74.5 L638.2 57.5 L655.8 44.0 L679.4 34.7 L701.7 27.5 L716.8 18.3 L723.5 3.5 L725.7 -17.6 L729.7 -42.1 L740.5 -64.4 L759.6 -79.1 L784.9 -83.2 L812.1 -77.7 L837.7 -66.7 L860.0 -55.2 L879.9 -47.4 L899.6 -45.3 L921.5 -48.2 L946.9 -53.7 L975.4 -58.5 L1004.9 -59.2 L1031.9 -53.4 L1052.9 -40.4 L1065.0 -21.2 L1068.0 1.6 L1064.2 24.9 L1058.3 45.9 L1055.0 63.9 L1057.4 79.4 L1065.2 94.2 Z"
            fill="var(--tp-sakura-wash)"
            opacity="0.5"
            filter="url(#tf-wc)"
          />
          <path
            d="M1075.3 110.0 L1083.3 127.2 L1086.1 145.1 L1083.0 162.8 L1075.4 179.6 L1065.4 195.6 L1054.1 211.1 L1040.7 225.7 L1024.2 238.1 L1004.2 247.0 L982.0 252.4 L960.3 256.3 L940.8 262.2 L923.5 273.2 L905.7 289.2 L884.8 306.3 L860.0 317.5 L833.9 316.5 L811.3 301.1 L795.7 275.4 L786.6 248.2 L778.6 228.8 L763.8 222.3 L736.8 227.1 L698.2 236.2 L655.9 240.7 L621.0 234.6 L602.7 217.3 L602.9 193.1 L615.8 167.8 L631.2 145.5 L640.0 126.9 L639.6 110.0 L634.1 92.6 L631.4 74.5 L638.2 57.5 L655.8 44.0 L679.4 34.7 L701.7 27.5 L716.8 18.3 L723.5 3.5 L725.7 -17.6 L729.7 -42.1 L740.5 -64.4 L759.6 -79.1 L784.9 -83.2 L812.1 -77.7 L837.7 -66.7 L860.0 -55.2 L879.9 -47.4 L899.6 -45.3 L921.5 -48.2 L946.9 -53.7 L975.4 -58.5 L1004.9 -59.2 L1031.9 -53.4 L1052.9 -40.4 L1065.0 -21.2 L1068.0 1.6 L1064.2 24.9 L1058.3 45.9 L1055.0 63.9 L1057.4 79.4 L1065.2 94.2 Z"
            fill="none"
            stroke="var(--tp-sakura-wash)"
            strokeWidth="2"
            opacity="0.40"
            filter="url(#tf-wce)"
          />
          <path
            d="M1030.9 87.0 L1033.4 97.1 L1034.8 107.7 L1035.2 118.7 L1033.3 129.6 L1027.0 139.4 L1016.2 146.8 L1002.5 151.7 L989.0 155.4 L978.0 159.8 L969.4 166.4 L961.6 174.9 L952.4 183.0 L940.6 187.7 L927.1 187.6 L913.6 183.8 L901.4 179.5 L890.0 177.7 L877.8 179.5 L864.0 183.2 L849.2 185.3 L835.7 182.8 L825.7 175.4 L819.0 165.3 L813.4 155.6 L805.6 148.3 L794.3 142.8 L782.0 136.8 L774.2 128.1 L775.8 116.7 L787.7 104.6 L804.7 94.4 L817.5 87.0 L817.9 80.6 L803.7 71.8 L780.8 58.5 L760.2 41.4 L752.5 24.9 L762.2 14.4 L785.6 12.9 L813.4 18.4 L836.3 25.2 L849.5 26.4 L854.5 18.6 L856.9 3.2 L862.2 -13.9 L872.6 -26.1 L886.6 -29.8 L901.4 -26.4 L914.9 -20.2 L927.7 -16.0 L941.2 -15.4 L956.3 -16.3 L971.0 -14.6 L981.9 -7.0 L986.2 6.4 L983.8 22.7 L978.5 37.7 L975.5 48.4 L978.9 54.7 L989.1 58.7 L1003.0 63.0 L1016.3 69.2 L1025.8 77.4 Z"
            fill="var(--tp-sakura-wash)"
            opacity="0.35"
            filter="url(#tf-wc)"
          />
          <path
            d="M739.4 560.0 L713.7 571.8 L699.5 581.6 L702.5 593.7 L718.7 611.3 L736.5 633.6 L744.1 656.0 L735.6 672.4 L713.7 679.9 L687.3 681.0 L664.7 682.2 L648.9 689.8 L637.1 705.1 L623.3 722.8 L604.2 733.4 L581.4 729.2 L560.0 709.6 L544.6 681.8 L535.2 657.4 L526.4 646.3 L511.6 651.1 L487.1 666.4 L455.4 682.1 L424.3 688.9 L402.3 683.0 L393.4 666.6 L395.1 645.9 L400.2 626.6 L400.9 611.4 L393.7 599.3 L379.8 588.0 L364.0 575.1 L351.2 560.0 L344.0 543.4 L342.9 526.3 L347.1 509.6 L356.4 494.2 L370.9 481.2 L390.2 471.5 L412.2 465.4 L433.4 461.2 L450.4 455.8 L462.8 446.5 L472.9 432.9 L484.7 418.3 L501.1 408.5 L521.3 408.4 L542.2 418.9 L560.0 435.5 L573.9 450.2 L586.5 456.0 L602.4 450.9 L624.3 438.8 L650.8 427.6 L676.5 424.0 L696.1 430.7 L707.8 444.7 L715.1 460.7 L724.3 474.4 L739.3 485.2 L758.5 495.9 L774.2 509.3 L777.6 526.2 L764.4 544.3 Z"
            fill="var(--tp-wave-wash)"
            opacity="0.16"
            filter="url(#tf-wc)"
          />
          <path
            d="M739.4 560.0 L713.7 571.8 L699.5 581.6 L702.5 593.7 L718.7 611.3 L736.5 633.6 L744.1 656.0 L735.6 672.4 L713.7 679.9 L687.3 681.0 L664.7 682.2 L648.9 689.8 L637.1 705.1 L623.3 722.8 L604.2 733.4 L581.4 729.2 L560.0 709.6 L544.6 681.8 L535.2 657.4 L526.4 646.3 L511.6 651.1 L487.1 666.4 L455.4 682.1 L424.3 688.9 L402.3 683.0 L393.4 666.6 L395.1 645.9 L400.2 626.6 L400.9 611.4 L393.7 599.3 L379.8 588.0 L364.0 575.1 L351.2 560.0 L344.0 543.4 L342.9 526.3 L347.1 509.6 L356.4 494.2 L370.9 481.2 L390.2 471.5 L412.2 465.4 L433.4 461.2 L450.4 455.8 L462.8 446.5 L472.9 432.9 L484.7 418.3 L501.1 408.5 L521.3 408.4 L542.2 418.9 L560.0 435.5 L573.9 450.2 L586.5 456.0 L602.4 450.9 L624.3 438.8 L650.8 427.6 L676.5 424.0 L696.1 430.7 L707.8 444.7 L715.1 460.7 L724.3 474.4 L739.3 485.2 L758.5 495.9 L774.2 509.3 L777.6 526.2 L764.4 544.3 Z"
            fill="none"
            stroke="var(--tp-wave-wash)"
            strokeWidth="2"
            opacity="0.13"
            filter="url(#tf-wce)"
          />
          <path
            d="M684.7 541.0 L684.0 547.9 L681.9 554.6 L681.7 561.7 L685.4 570.5 L692.1 581.8 L697.6 594.9 L697.2 607.0 L688.5 614.6 L672.8 615.7 L654.3 611.2 L637.8 604.6 L626.0 600.9 L618.4 603.2 L612.1 611.4 L604.4 622.1 L594.2 630.8 L582.5 633.9 L571.3 630.6 L562.3 623.1 L555.0 614.9 L547.9 608.6 L539.4 605.0 L528.8 603.1 L517.2 601.1 L506.1 597.4 L497.1 591.6 L490.8 584.1 L487.2 575.6 L486.4 566.5 L488.4 557.4 L493.4 548.7 L500.9 541.0 L508.8 534.4 L514.9 528.7 L517.0 522.7 L515.1 515.5 L511.3 506.4 L508.7 496.4 L510.0 487.1 L516.1 480.1 L525.4 475.6 L535.6 472.6 L544.9 469.0 L553.1 463.5 L561.4 456.8 L571.3 451.1 L582.6 449.1 L594.2 452.1 L604.6 458.9 L613.3 466.0 L621.8 469.9 L632.4 469.1 L646.3 465.0 L662.4 461.4 L677.1 462.3 L686.2 469.2 L687.7 481.2 L682.7 494.9 L675.5 507.1 L670.9 516.2 L671.5 522.7 L676.2 528.3 L681.8 534.3 Z"
            fill="var(--tp-wave-wash)"
            opacity="0.11"
            filter="url(#tf-wc)"
          />
        </svg>
      </div>
      <div className="tf-wc-layer tf-depth  pricingRule15" aria-hidden="true">
        <svg className="pricingRule14" viewBox="0 0 1000 600" preserveAspectRatio="none">
          <path
            d="M1038.9 330.0 L1031.5 337.8 L1023.5 344.5 L1016.5 350.5 L1010.2 355.9 L1003.6 360.7 L996.3 364.6 L989.0 367.8 L982.7 371.1 L978.0 375.6 L974.1 381.5 L969.6 387.8 L963.1 392.4 L954.8 393.8 L945.8 391.9 L937.4 388.8 L930.0 387.7 L922.3 391.0 L912.5 398.7 L899.7 407.9 L885.3 414.2 L872.2 414.3 L863.7 407.4 L861.0 395.6 L862.7 382.5 L865.4 371.3 L865.9 363.4 L862.8 358.0 L857.4 353.4 L852.0 348.5 L848.0 342.7 L845.2 336.5 L841.8 330.0 L836.5 322.8 L830.1 314.5 L825.8 305.3 L827.5 296.9 L837.1 291.3 L852.9 289.8 L870.2 291.7 L883.7 293.9 L890.7 292.6 L891.9 285.6 L891.4 273.6 L893.3 260.9 L899.8 252.2 L909.8 250.8 L920.7 256.0 L930.0 263.9 L937.6 269.8 L945.2 270.5 L954.6 266.8 L966.1 262.1 L977.6 260.6 L986.1 264.5 L989.9 273.1 L990.0 283.2 L989.9 291.6 L993.8 296.7 L1003.5 299.4 L1017.3 301.8 L1031.1 306.1 L1040.4 312.9 L1042.8 321.3 Z"
            fill="var(--tp-sakura-wash)"
            opacity="0.42"
            filter="url(#tf-wc)"
          />
          <path
            d="M1038.9 330.0 L1031.5 337.8 L1023.5 344.5 L1016.5 350.5 L1010.2 355.9 L1003.6 360.7 L996.3 364.6 L989.0 367.8 L982.7 371.1 L978.0 375.6 L974.1 381.5 L969.6 387.8 L963.1 392.4 L954.8 393.8 L945.8 391.9 L937.4 388.8 L930.0 387.7 L922.3 391.0 L912.5 398.7 L899.7 407.9 L885.3 414.2 L872.2 414.3 L863.7 407.4 L861.0 395.6 L862.7 382.5 L865.4 371.3 L865.9 363.4 L862.8 358.0 L857.4 353.4 L852.0 348.5 L848.0 342.7 L845.2 336.5 L841.8 330.0 L836.5 322.8 L830.1 314.5 L825.8 305.3 L827.5 296.9 L837.1 291.3 L852.9 289.8 L870.2 291.7 L883.7 293.9 L890.7 292.6 L891.9 285.6 L891.4 273.6 L893.3 260.9 L899.8 252.2 L909.8 250.8 L920.7 256.0 L930.0 263.9 L937.6 269.8 L945.2 270.5 L954.6 266.8 L966.1 262.1 L977.6 260.6 L986.1 264.5 L989.9 273.1 L990.0 283.2 L989.9 291.6 L993.8 296.7 L1003.5 299.4 L1017.3 301.8 L1031.1 306.1 L1040.4 312.9 L1042.8 321.3 Z"
            fill="none"
            stroke="var(--tp-sakura-wash)"
            strokeWidth="2"
            opacity="0.34"
            filter="url(#tf-wce)"
          />
          <path
            d="M1000.7 321.0 L992.8 324.6 L985.8 327.1 L981.7 329.4 L981.0 332.2 L982.5 336.1 L984.2 340.8 L984.7 345.7 L983.2 349.9 L980.1 353.2 L976.1 355.9 L971.7 358.2 L967.2 360.5 L962.3 362.3 L956.9 363.0 L951.4 362.2 L946.2 360.1 L941.6 357.4 L937.4 355.4 L933.0 354.8 L927.8 355.6 L921.6 356.8 L915.2 357.2 L909.8 355.6 L906.6 351.9 L905.9 346.8 L906.9 341.5 L908.1 336.9 L907.8 333.4 L905.2 330.7 L900.8 328.0 L896.0 324.9 L892.6 321.0 L892.1 316.8 L894.9 313.0 L900.1 310.1 L906.3 308.1 L911.8 306.6 L915.4 305.0 L916.9 302.2 L916.8 298.0 L916.2 292.5 L916.6 286.4 L918.6 280.8 L922.7 276.8 L928.3 274.9 L934.5 275.2 L940.6 276.8 L946.2 278.7 L951.4 280.0 L956.5 280.7 L961.6 281.5 L966.3 283.2 L969.9 286.5 L971.8 291.2 L972.2 296.3 L972.4 300.6 L974.1 303.1 L978.7 304.1 L986.4 304.3 L995.5 305.1 L1003.5 307.4 L1007.5 311.5 L1006.4 316.4 Z"
            fill="var(--tp-sakura-wash)"
            opacity="0.29"
            filter="url(#tf-wc)"
          />
          <path
            d="M126.6 120.0 L124.4 124.2 L126.3 128.7 L131.1 134.5 L135.6 141.2 L136.7 147.8 L133.2 153.0 L126.3 156.1 L118.8 158.0 L112.9 160.7 L109.1 165.7 L106.2 172.8 L101.9 180.2 L95.2 184.8 L86.5 184.7 L77.6 179.8 L70.0 172.6 L64.1 166.6 L58.7 164.3 L52.0 166.3 L43.2 170.4 L33.3 173.5 L24.5 173.1 L18.9 168.6 L17.2 161.2 L18.1 153.2 L19.0 146.6 L17.8 141.8 L13.7 138.2 L8.1 134.6 L3.2 130.4 L0.8 125.3 L1.0 120.0 L2.8 114.8 L4.5 109.8 L5.2 104.7 L4.9 99.0 L4.9 92.9 L6.5 86.9 L10.4 81.9 L16.6 78.3 L24.3 76.5 L32.5 76.3 L40.6 77.0 L47.8 78.1 L53.9 78.7 L59.2 77.6 L64.2 74.1 L70.0 67.8 L77.6 59.8 L87.3 52.1 L98.1 47.7 L108.0 48.4 L114.6 54.9 L116.8 65.4 L115.4 76.9 L113.1 86.4 L113.0 92.5 L116.9 95.6 L124.0 97.5 L131.5 100.1 L136.0 104.4 L135.7 109.8 L131.5 115.3 Z"
            fill="var(--tp-wave-light)"
            opacity="0.35"
            filter="url(#tf-wc)"
          />
          <path
            d="M126.6 120.0 L124.4 124.2 L126.3 128.7 L131.1 134.5 L135.6 141.2 L136.7 147.8 L133.2 153.0 L126.3 156.1 L118.8 158.0 L112.9 160.7 L109.1 165.7 L106.2 172.8 L101.9 180.2 L95.2 184.8 L86.5 184.7 L77.6 179.8 L70.0 172.6 L64.1 166.6 L58.7 164.3 L52.0 166.3 L43.2 170.4 L33.3 173.5 L24.5 173.1 L18.9 168.6 L17.2 161.2 L18.1 153.2 L19.0 146.6 L17.8 141.8 L13.7 138.2 L8.1 134.6 L3.2 130.4 L0.8 125.3 L1.0 120.0 L2.8 114.8 L4.5 109.8 L5.2 104.7 L4.9 99.0 L4.9 92.9 L6.5 86.9 L10.4 81.9 L16.6 78.3 L24.3 76.5 L32.5 76.3 L40.6 77.0 L47.8 78.1 L53.9 78.7 L59.2 77.6 L64.2 74.1 L70.0 67.8 L77.6 59.8 L87.3 52.1 L98.1 47.7 L108.0 48.4 L114.6 54.9 L116.8 65.4 L115.4 76.9 L113.1 86.4 L113.0 92.5 L116.9 95.6 L124.0 97.5 L131.5 100.1 L136.0 104.4 L135.7 109.8 L131.5 115.3 Z"
            fill="none"
            stroke="var(--tp-wave-light)"
            strokeWidth="2"
            opacity="0.28"
            filter="url(#tf-wce)"
          />
          <path
            d="M118.6 113.0 L119.0 115.8 L119.4 118.7 L118.9 121.6 L117.3 124.2 L114.6 126.4 L111.8 128.2 L109.3 130.1 L107.4 132.4 L105.8 135.1 L103.9 137.8 L101.2 140.1 L97.7 141.4 L93.8 141.7 L89.9 141.5 L86.2 141.2 L82.6 141.3 L79.0 141.6 L75.3 141.8 L71.5 141.6 L67.8 140.9 L64.0 140.1 L59.8 139.7 L54.7 139.5 L49.0 139.2 L43.4 138.1 L39.5 135.4 L38.8 131.3 L41.5 126.3 L47.0 121.4 L53.0 117.6 L57.2 115.0 L58.0 113.0 L55.4 110.9 L51.0 108.1 L47.2 104.6 L45.7 101.1 L47.1 98.2 L50.7 96.4 L54.9 95.2 L58.4 94.1 L60.8 92.3 L62.5 89.5 L64.2 86.2 L66.6 82.9 L70.0 80.5 L74.0 79.4 L78.3 79.3 L82.6 80.0 L86.6 81.2 L90.3 82.6 L93.8 84.3 L96.8 86.2 L99.7 88.0 L102.7 89.5 L106.1 90.7 L110.0 91.6 L114.2 92.7 L118.0 94.5 L120.6 97.2 L121.5 100.4 L121.0 103.9 L119.8 107.2 L118.8 110.2 Z"
            fill="var(--tp-wave-light)"
            opacity="0.24"
            filter="url(#tf-wc)"
          />
        </svg>
      </div>
      <div className="tf-par d3">
        <svg className="pricingRule16" viewBox="0 0 420 260" aria-hidden="true">
          <path
            d="M430 -10 C360 40 300 60 230 70 C170 78 120 110 80 150"
            fill="none"
            stroke="var(--tp-ink)"
            strokeWidth="6"
            strokeLinecap="round"
          />
          <path
            d="M300 58 C290 90 270 115 240 130"
            fill="none"
            stroke="var(--tp-ink)"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <path
            d="M180 85 C170 60 150 45 120 40"
            fill="none"
            stroke="var(--tp-ink)"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <ellipse
            cx="232"
            cy="57.9"
            rx="9.24"
            ry="13.2"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(0 232 70)"
          />
          <ellipse
            cx="232"
            cy="57.9"
            rx="9.24"
            ry="13.2"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(72 232 70)"
          />
          <ellipse
            cx="232"
            cy="57.9"
            rx="9.24"
            ry="13.2"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(144 232 70)"
          />
          <ellipse
            cx="232"
            cy="57.9"
            rx="9.24"
            ry="13.2"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(216 232 70)"
          />
          <ellipse
            cx="232"
            cy="57.9"
            rx="9.24"
            ry="13.2"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(288 232 70)"
          />
          <circle cx="232" cy="70" r="3.96" fill="var(--tp-sakura)" />
          <ellipse
            cx="150"
            cy="90.1"
            rx="7.56"
            ry="10.799999999999999"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(0 150 100)"
          />
          <ellipse
            cx="150"
            cy="90.1"
            rx="7.56"
            ry="10.799999999999999"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(72 150 100)"
          />
          <ellipse
            cx="150"
            cy="90.1"
            rx="7.56"
            ry="10.799999999999999"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(144 150 100)"
          />
          <ellipse
            cx="150"
            cy="90.1"
            rx="7.56"
            ry="10.799999999999999"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(216 150 100)"
          />
          <ellipse
            cx="150"
            cy="90.1"
            rx="7.56"
            ry="10.799999999999999"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(288 150 100)"
          />
          <circle cx="150" cy="100" r="3.2399999999999998" fill="var(--tp-sakura)" />
          <ellipse
            cx="240"
            cy="123.2"
            rx="6.72"
            ry="9.6"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(0 240 132)"
          />
          <ellipse
            cx="240"
            cy="123.2"
            rx="6.72"
            ry="9.6"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(72 240 132)"
          />
          <ellipse
            cx="240"
            cy="123.2"
            rx="6.72"
            ry="9.6"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(144 240 132)"
          />
          <ellipse
            cx="240"
            cy="123.2"
            rx="6.72"
            ry="9.6"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(216 240 132)"
          />
          <ellipse
            cx="240"
            cy="123.2"
            rx="6.72"
            ry="9.6"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(288 240 132)"
          />
          <circle cx="240" cy="132" r="2.88" fill="var(--tp-sakura)" />
          <ellipse
            cx="120"
            cy="31.75"
            rx="6.3"
            ry="9.0"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(0 120 40)"
          />
          <ellipse
            cx="120"
            cy="31.75"
            rx="6.3"
            ry="9.0"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(72 120 40)"
          />
          <ellipse
            cx="120"
            cy="31.75"
            rx="6.3"
            ry="9.0"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(144 120 40)"
          />
          <ellipse
            cx="120"
            cy="31.75"
            rx="6.3"
            ry="9.0"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(216 120 40)"
          />
          <ellipse
            cx="120"
            cy="31.75"
            rx="6.3"
            ry="9.0"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(288 120 40)"
          />
          <circle cx="120" cy="40" r="2.6999999999999997" fill="var(--tp-sakura)" />
          <ellipse
            cx="330"
            cy="29.0"
            rx="8.4"
            ry="12.0"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(0 330 40)"
          />
          <ellipse
            cx="330"
            cy="29.0"
            rx="8.4"
            ry="12.0"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(72 330 40)"
          />
          <ellipse
            cx="330"
            cy="29.0"
            rx="8.4"
            ry="12.0"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(144 330 40)"
          />
          <ellipse
            cx="330"
            cy="29.0"
            rx="8.4"
            ry="12.0"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(216 330 40)"
          />
          <ellipse
            cx="330"
            cy="29.0"
            rx="8.4"
            ry="12.0"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(288 330 40)"
          />
          <circle cx="330" cy="40" r="3.5999999999999996" fill="var(--tp-sakura)" />
          <ellipse
            cx="90"
            cy="140.3"
            rx="5.88"
            ry="8.4"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(0 90 148)"
          />
          <ellipse
            cx="90"
            cy="140.3"
            rx="5.88"
            ry="8.4"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(72 90 148)"
          />
          <ellipse
            cx="90"
            cy="140.3"
            rx="5.88"
            ry="8.4"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(144 90 148)"
          />
          <ellipse
            cx="90"
            cy="140.3"
            rx="5.88"
            ry="8.4"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(216 90 148)"
          />
          <ellipse
            cx="90"
            cy="140.3"
            rx="5.88"
            ry="8.4"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(288 90 148)"
          />
          <circle cx="90" cy="148" r="2.52" fill="var(--tp-sakura)" />
          <ellipse
            cx="195"
            cy="73.4"
            rx="5.04"
            ry="7.199999999999999"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(0 195 80)"
          />
          <ellipse
            cx="195"
            cy="73.4"
            rx="5.04"
            ry="7.199999999999999"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(72 195 80)"
          />
          <ellipse
            cx="195"
            cy="73.4"
            rx="5.04"
            ry="7.199999999999999"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(144 195 80)"
          />
          <ellipse
            cx="195"
            cy="73.4"
            rx="5.04"
            ry="7.199999999999999"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(216 195 80)"
          />
          <ellipse
            cx="195"
            cy="73.4"
            rx="5.04"
            ry="7.199999999999999"
            fill="var(--tp-sakura-wash)"
            stroke="var(--tp-sakura)"
            strokeWidth="0.8"
            transform="rotate(288 195 80)"
          />
          <circle cx="195" cy="80" r="2.16" fill="var(--tp-sakura)" />
        </svg>
      </div>
      <svg className="tf-petal p1 pricingRule17" viewBox="0 0 20 20" aria-hidden="true">
        <path
          d="M10 1 C15 5 16 12 10 19 C4 12 5 5 10 1 Z"
          fill="var(--tp-sakura-wash)"
          stroke="var(--tp-sakura)"
          strokeWidth=".8"
        />
      </svg>
      <svg className="tf-petal p2 pricingRule18" viewBox="0 0 20 20" aria-hidden="true">
        <path
          d="M10 1 C15 5 16 12 10 19 C4 12 5 5 10 1 Z"
          fill="var(--tp-sakura-wash)"
          stroke="var(--tp-sakura)"
          strokeWidth=".8"
        />
      </svg>
      <svg className="tf-petal p3 pricingRule19" viewBox="0 0 20 20" aria-hidden="true">
        <path
          d="M10 1 C15 5 16 12 10 19 C4 12 5 5 10 1 Z"
          fill="var(--tp-sakura-wash)"
          stroke="var(--tp-sakura)"
          strokeWidth=".8"
        />
      </svg>
      <svg className="tf-petal p4 pricingRule20" viewBox="0 0 20 20" aria-hidden="true">
        <path
          d="M10 1 C15 5 16 12 10 19 C4 12 5 5 10 1 Z"
          fill="var(--tp-sakura-wash)"
          stroke="var(--tp-sakura)"
          strokeWidth=".8"
        />
      </svg>
      <div className="pricingRule21">
        <div className="tf-hero-exit pricingRule22">
          <p className="tf-glass tf-in pricingRule23">
            <span className="pricingRule24" aria-hidden="true" />
            {word("Pricing")}
          </p>
          <h1 className="tf-in tf-tex pricingRule25">
            {word("Clear prices.")}
            <br />
            <span className="pricingRule26">{word("Always visible.")}</span>
          </h1>
          <p className="tf-in pricingRule27">
            {word(
              "Tempo Flow is free for invited testers. Sign in with your approved email to plan your day."
            )}
          </p>
        </div>
        <div className="tf-depth pricingRule28">
          <div className="tf-fade-close-t">
            <div className="pricingRule29">
              <div className="tf-blob pricingRule30" />
              <div className="tf-blob pricingRule31" />
              <div className="tf-glass pricingRule32" />
              <div className="pricingRule33">
                <div className="pricingRule34">
                  <svg className="pricingRule35" viewBox="0 0 200 200" aria-hidden="true">
                    <path
                      d="M168 64 C186 104 170 158 120 176 C68 194 22 160 18 108 C14 58 56 22 104 22 C132 22 150 32 160 44"
                      fill="none"
                      stroke="var(--tp-ink)"
                      strokeWidth="7"
                      strokeLinecap="round"
                      opacity=".85"
                    />
                  </svg>
                  <div className="pricingRule36">
                    <svg
                      className="tf-char"
                      viewBox="0 0 200 240"
                      role="img"
                      aria-label={word("Tempo metronome — In flow — arm swings steadily")}
                      data-state="steady"
                    >
                      <title>{word("Tempo metronome — In flow — arm swings steadily")}</title>
                      <g className="tf-body tf-body--steady" transform="rotate(0 100 222)">
                        <rect
                          x="52"
                          y="200"
                          width="96"
                          height="22"
                          rx="6"
                          fill="var(--tp-wood-dark)"
                          stroke="var(--tp-ink)"
                          strokeWidth="3"
                        />
                        <path
                          d="M62 200 L138 200 L114 38 L86 38 Z"
                          fill="var(--tp-wood)"
                          stroke="var(--tp-ink)"
                          strokeWidth="3"
                          strokeLinejoin="round"
                        />
                        <rect
                          x="88"
                          y="30"
                          width="24"
                          height="10"
                          rx="3"
                          fill="var(--tp-wood-dark)"
                          stroke="var(--tp-ink)"
                          strokeWidth="3"
                        />
                        <path
                          d="M90 60 L110 60 L118 150 L82 150 Z"
                          fill="var(--tp-ground)"
                          stroke="var(--tp-ink)"
                          strokeWidth="2"
                          strokeLinejoin="round"
                          opacity=".9"
                        />
                        <g stroke="var(--tp-ink)" strokeWidth="1.5" opacity=".45">
                          <path d="M92 75h4" />
                          <path d="M93 90h4" />
                          <path d="M94 105h4" />
                          <path d="M95 120h4" />
                          <path d="M96 135h4" />
                          <path d="M104 75h4" />
                          <path d="M103 90h4" />
                          <path d="M102 105h4" />
                          <path d="M101 120h4" />
                          <path d="M100 135h4" />
                        </g>
                        <ellipse cx="78" cy="186" rx="6" ry="3.5" fill="var(--tp-sakura-wash)" />
                        <ellipse cx="122" cy="186" rx="6" ry="3.5" fill="var(--tp-sakura-wash)" />
                        <circle cx="88" cy="178" r="4.5" fill="var(--tp-ink)" />
                        <circle cx="112" cy="178" r="4.5" fill="var(--tp-ink)" />
                        <path
                          d="M92 188 Q100 195 108 188"
                          fill="none"
                          stroke="var(--tp-ink)"
                          strokeWidth="3"
                          strokeLinecap="round"
                        />
                        <g className="tf-arm tf-arm--steady" transform="rotate(0 100 158)">
                          <line
                            x1="100"
                            y1="158"
                            x2="100"
                            y2="52"
                            stroke="var(--tp-ink)"
                            strokeWidth="4"
                            strokeLinecap="round"
                          />
                          <rect
                            x="91"
                            y="84"
                            width="18"
                            height="14"
                            rx="3"
                            fill="var(--tp-accent)"
                            stroke="var(--tp-ink)"
                            strokeWidth="2.5"
                          />
                        </g>
                        <circle
                          cx="100"
                          cy="158"
                          r="5"
                          fill="var(--tp-seal)"
                          stroke="var(--tp-ink)"
                          strokeWidth="2"
                        />
                      </g>
                    </svg>
                  </div>
                </div>
              </div>
              <div className="tf-glass tf-float pricingRule37">
                <div className="pricingRule38">{word("No hidden plans")}</div>
                <div className="pricingRule39">{word("Every price on one page.")}</div>
              </div>
              <div className="tf-glass tf-float f2 pricingRule40">
                <div className="pricingRule38">{word("Invited beta")}</div>
                <div className="pricingRule39">{word("Use your approved email.")}</div>
              </div>
              <div className="tf-glass tf-float f3 pricingRule41">
                <div className="pricingRule38">{word("No card required")}</div>
                <div className="pricingRule39">{word("Free while in beta.")}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="pricingRule42" aria-hidden="true">
        <svg className="pricingRule1" width="0" height="0" aria-hidden="true">
          <defs>
            <filter id="tf-wash2" x="-5%" y="-20%" width="110%" height="140%">
              <feTurbulence
                type="fractalNoise"
                baseFrequency="0.012"
                numOctaves="3"
                seed="7"
                result="n"
              />
              <feDisplacementMap in="SourceGraphic" in2="n" scale="18" />
              <feGaussianBlur stdDeviation="1.4" />
            </filter>
          </defs>
        </svg>
        <svg
          className="tf-par d1 pricingRule43"
          viewBox="0 0 1440 260"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <g filter="url(#tf-wash2)">
            <path
              d="M0 260 L0 150 C120 110 200 70 300 95 C390 118 450 60 560 70 C680 80 720 140 840 120 C960 100 1020 40 1140 60 C1260 80 1340 130 1440 110 L1440 260 Z"
              fill="var(--tp-wave-wash)"
              opacity=".18"
            />
          </g>
        </svg>
        <svg
          className="tf-par d0 pricingRule43"
          viewBox="0 0 1440 260"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <g filter="url(#tf-wash2)">
            <path
              d="M0 260 L0 190 C140 160 230 120 340 150 C460 182 520 120 640 130 C760 140 820 190 960 175 C1080 162 1160 120 1280 140 C1360 152 1400 170 1440 165 L1440 260 Z"
              fill="var(--tp-accent)"
              opacity=".22"
            />
          </g>
        </svg>
        <svg
          className="tf-par d0 pricingRule43"
          viewBox="0 0 1440 260"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <g filter="url(#tf-wash2)">
            <path
              d="M0 260 L0 230 C160 215 260 190 400 205 C560 222 640 200 780 210 C920 220 1040 198 1180 212 C1300 224 1380 215 1440 220 L1440 260 Z"
              fill="var(--tp-accent)"
              opacity=".34"
            />
          </g>
        </svg>
        <svg className="tf-par d2 pricingRule44" viewBox="0 0 200 60" aria-hidden="true">
          <g
            stroke="var(--tp-ink)"
            strokeWidth="2.2"
            fill="none"
            strokeLinecap="round"
            opacity=".6"
          >
            <path d="M10 40 q10 -9 20 0 q10 -9 20 0" />
            <path d="M70 20 q8 -7 16 0 q8 -7 16 0" />
          </g>
        </svg>
      </div>
    </section>
  );
}
function PricingQuestions({ word }: Words) {
  return (
    <section className="pricingRule84" id="pricing-questions">
      <div className="tf-reveal pricingRule71">
        <svg
          className="pricingRule72"
          aria-hidden="true"
          viewBox="0 0 1000 100"
          preserveAspectRatio="none"
        >
          <path
            d="M10.0 56.6 L34.5 39.4 L59.0 28.5 L83.5 28.6 L108.0 23.4 L132.5 25.7 L157.0 29.5 L181.5 25.3 L206.0 30.6 L230.5 26.9 L255.0 30.9 L279.5 31.0 L304.0 27.9 L328.5 24.2 L353.0 31.1 L377.5 30.2 L402.0 26.4 L426.5 23.4 L451.0 26.9 L475.5 28.5 L500.0 23.1 L524.5 31.3 L549.0 23.9 L573.5 28.7 L598.0 29.7 L622.5 29.6 L647.0 27.7 L671.5 23.3 L696.0 28.2 L720.5 24.8 L745.0 24.2 L769.5 26.1 L794.0 24.7 L818.5 28.1 L843.0 28.1 L867.5 27.2 L892.0 24.5 L916.5 26.6 L941.0 28.2 L965.5 28.8 L990.0 42.1 L990.0 45.4 L965.5 60.0 L941.0 61.8 L916.5 64.8 L892.0 68.4 L867.5 67.1 L843.0 67.8 L818.5 69.3 L794.0 74.2 L769.5 74.4 L745.0 77.8 L720.5 78.7 L696.0 76.8 L671.5 83.2 L647.0 80.2 L622.5 79.7 L598.0 81.0 L573.5 83.3 L549.0 89.3 L524.5 83.0 L500.0 92.3 L475.5 87.8 L451.0 90.3 L426.5 94.5 L402.0 92.1 L377.5 88.8 L353.0 88.3 L328.5 95.6 L304.0 92.0 L279.5 89.0 L255.0 89.0 L230.5 92.8 L206.0 88.9 L181.5 93.7 L157.0 89.0 L132.5 92.1 L108.0 93.7 L83.5 87.7 L59.0 86.8 L34.5 74.9 L10.0 56.6 Z"
            fill="var(--tp-wave-light)"
            opacity="0.24"
            filter="url(#tf-wb)"
          />
        </svg>
        <p className="pricingRule73">{word("FAQ")}</p>
        <h2 className="tf-tex pricingRule74">{word("Questions")}</h2>
      </div>
      <div className="pricingRule85">
        <details className="tf-glass tp-faq tf-stag pricingRule48" data-component="FaqItem">
          <summary>
            {word("Who can sign in?")}
            <span className="tp-plus" aria-hidden="true">
              <svg width="12" height="12" viewBox="0 0 12 12">
                <path
                  d="M6 1v10M1 6h10"
                  stroke="var(--tp-ink)"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </summary>
          <div className="tp-a">
            {word("Only invited testers with approved accounts have access.")}
          </div>
        </details>
        <details className="tf-glass tp-faq tf-stag pricingRule60" data-component="FaqItem">
          <summary>
            {word("Is there a password?")}
            <span className="tp-plus" aria-hidden="true">
              <svg width="12" height="12" viewBox="0 0 12 12">
                <path
                  d="M6 1v10M1 6h10"
                  stroke="var(--tp-ink)"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </summary>
          <div className="tp-a">
            {word("Enter your approved email and follow the sign-in instructions in your inbox.")}
          </div>
        </details>
        <details className="tf-glass tp-faq tf-stag pricingRule61" data-component="FaqItem">
          <summary>
            {word("Does it work in Hebrew?")}
            <span className="tp-plus" aria-hidden="true">
              <svg width="12" height="12" viewBox="0 0 12 12">
                <path
                  d="M6 1v10M1 6h10"
                  stroke="var(--tp-ink)"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </summary>
          <div className="tp-a">
            {word("You can choose English or Hebrew. Some screens are still in English.")}
          </div>
        </details>
        <details className="tf-glass tp-faq tf-stag pricingRule62" data-component="FaqItem">
          <summary>
            {word("Is there a trial timer?")}
            <span className="tp-plus" aria-hidden="true">
              <svg width="12" height="12" viewBox="0 0 12 12">
                <path
                  d="M6 1v10M1 6h10"
                  stroke="var(--tp-ink)"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </summary>
          <div className="tp-a">{word("The invited beta has no billing timer or checkout.")}</div>
        </details>
        <details className="tf-glass tp-faq tf-stag pricingRule86" data-component="FaqItem">
          <summary>
            {word("Do I need to install an app?")}
            <span className="tp-plus" aria-hidden="true">
              <svg width="12" height="12" viewBox="0 0 12 12">
                <path
                  d="M6 1v10M1 6h10"
                  stroke="var(--tp-ink)"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </summary>
          <div className="tp-a">{word("Tempo runs in your browser.")}</div>
        </details>
        <details className="tf-glass tp-faq tf-stag pricingRule87" data-component="FaqItem">
          <summary>
            {word("Is Tempo therapy?")}
            <span className="tp-plus" aria-hidden="true">
              <svg width="12" height="12" viewBox="0 0 12 12">
                <path
                  d="M6 1v10M1 6h10"
                  stroke="var(--tp-ink)"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </summary>
          <div className="tp-a">
            {word(
              "No. Tempo is a coach for planning and doing. It is not a therapist or counselor."
            )}
          </div>
        </details>
      </div>
    </section>
  );
}
function ClosingInvitation({ he, word }: Words) {
  return (
    <section className="pricingRule88" id="signin">
      <svg
        className="pricingRule89"
        aria-hidden="true"
        viewBox="0 0 1000 100"
        preserveAspectRatio="none"
      >
        <path
          d="M0 0.0 L0 65.7 L25 70.4 L50 57.5 L75 49.8 L100 39.9 L125 73.5 L150 65.4 L175 79.4 L200 60.1 L225 77.5 L250 51.3 L275 73.8 L300 67.1 L325 48.6 L350 51.5 L375 55.6 L400 30.0 L425 46.0 L450 57.6 L475 32.2 L500 59.4 L525 55.9 L550 66.2 L575 45.0 L600 36.7 L625 73.8 L650 76.9 L675 62.0 L700 46.7 L725 52.4 L750 73.2 L775 55.7 L800 85.4 L825 65.4 L850 43.8 L875 62.3 L900 44.8 L925 69.3 L950 65.7 L975 44.9 L1000 50.1 L1000 0.0 Z"
          fill="var(--tp-ground)"
          filter="url(#tf-tear)"
        />
      </svg>
      <div className="tf-wc-layer tf-depth  pricingRule90" aria-hidden="true">
        <svg className="pricingRule14" viewBox="0 0 1000 600" preserveAspectRatio="none">
          <path
            d="M422.9 140.0 L417.2 159.8 L402.0 177.5 L380.2 192.1 L357.5 203.8 L339.1 214.7 L326.8 227.0 L318.1 241.2 L308.3 255.7 L294.3 267.7 L276.6 276.1 L258.1 283.2 L241.6 293.7 L226.8 311.8 L210.3 337.4 L188.3 364.2 L160.0 382.7 L129.1 384.5 L101.9 367.7 L82.9 338.2 L71.4 306.8 L61.8 283.4 L47.1 271.8 L24.6 268.6 L-2.0 266.3 L-24.9 258.3 L-37.5 242.9 L-40.1 223.4 L-40.1 204.6 L-47.7 189.1 L-68.4 175.4 L-98.2 159.8 L-124.4 140.0 L-132.7 117.5 L-116.1 97.2 L-79.9 83.2 L-38.7 75.8 L-8.9 69.6 L1.2 57.2 L-5.0 34.4 L-14.8 3.6 L-14.5 -25.9 L2.9 -43.4 L34.4 -43.2 L70.6 -28.3 L101.9 -9.4 L124.6 1.3 L141.9 -3.5 L160.0 -22.1 L183.4 -45.3 L211.6 -62.1 L239.9 -65.5 L263.7 -55.3 L281.4 -37.2 L295.5 -18.2 L310.2 -2.8 L328.2 8.8 L348.5 19.3 L368.1 31.5 L384.1 46.6 L395.8 63.8 L405.0 82.0 L413.4 100.7 L420.4 120.0 Z"
            fill="var(--tp-wave-wash)"
            opacity="0.55"
            filter="url(#tf-wc)"
          />
          <path
            d="M422.9 140.0 L417.2 159.8 L402.0 177.5 L380.2 192.1 L357.5 203.8 L339.1 214.7 L326.8 227.0 L318.1 241.2 L308.3 255.7 L294.3 267.7 L276.6 276.1 L258.1 283.2 L241.6 293.7 L226.8 311.8 L210.3 337.4 L188.3 364.2 L160.0 382.7 L129.1 384.5 L101.9 367.7 L82.9 338.2 L71.4 306.8 L61.8 283.4 L47.1 271.8 L24.6 268.6 L-2.0 266.3 L-24.9 258.3 L-37.5 242.9 L-40.1 223.4 L-40.1 204.6 L-47.7 189.1 L-68.4 175.4 L-98.2 159.8 L-124.4 140.0 L-132.7 117.5 L-116.1 97.2 L-79.9 83.2 L-38.7 75.8 L-8.9 69.6 L1.2 57.2 L-5.0 34.4 L-14.8 3.6 L-14.5 -25.9 L2.9 -43.4 L34.4 -43.2 L70.6 -28.3 L101.9 -9.4 L124.6 1.3 L141.9 -3.5 L160.0 -22.1 L183.4 -45.3 L211.6 -62.1 L239.9 -65.5 L263.7 -55.3 L281.4 -37.2 L295.5 -18.2 L310.2 -2.8 L328.2 8.8 L348.5 19.3 L368.1 31.5 L384.1 46.6 L395.8 63.8 L405.0 82.0 L413.4 100.7 L420.4 120.0 Z"
            fill="none"
            stroke="var(--tp-wave-wash)"
            strokeWidth="2"
            opacity="0.44"
            filter="url(#tf-wce)"
          />
          <path
            d="M306.9 116.0 L308.3 124.1 L319.8 134.1 L335.0 147.2 L345.0 161.8 L343.4 174.5 L329.8 182.0 L309.5 184.1 L290.3 184.0 L277.6 186.7 L271.4 195.6 L267.6 210.0 L260.8 224.5 L248.5 232.6 L232.3 230.0 L216.1 218.0 L203.2 202.7 L193.6 191.7 L184.4 189.9 L171.9 196.6 L155.2 206.3 L137.2 212.3 L122.4 210.4 L114.1 200.7 L111.7 187.4 L110.8 175.2 L105.8 166.7 L93.9 161.6 L76.4 157.0 L58.7 150.2 L46.3 140.3 L42.2 128.4 L45.6 116.0 L53.1 104.5 L61.6 94.0 L70.0 84.5 L79.8 76.1 L92.4 69.8 L107.6 66.1 L122.8 64.5 L134.5 62.4 L140.7 56.6 L142.4 45.1 L143.4 28.7 L147.8 11.6 L157.6 -1.2 L172.2 -5.8 L188.3 -1.9 L203.2 7.4 L215.6 17.5 L226.5 24.8 L237.2 28.5 L248.9 29.9 L261.2 31.4 L273.2 34.3 L284.9 38.3 L297.2 42.7 L311.1 46.9 L325.9 52.0 L338.5 59.6 L344.6 70.3 L341.3 83.3 L329.8 96.4 L315.8 107.4 Z"
            fill="var(--tp-wave-wash)"
            opacity="0.39"
            filter="url(#tf-wc)"
          />
          <path
            d="M1051.8 420.0 L1069.1 442.2 L1078.8 466.4 L1074.0 489.6 L1053.7 508.4 L1023.5 521.5 L991.8 530.4 L965.0 538.5 L944.6 548.4 L927.7 560.4 L910.1 571.9 L889.7 580.1 L867.4 584.6 L845.3 587.9 L824.3 593.8 L803.3 604.6 L780.0 618.3 L753.6 629.2 L726.2 631.1 L701.8 621.1 L683.3 602.0 L670.0 580.6 L656.7 563.9 L637.5 555.4 L609.2 553.2 L574.2 551.8 L539.1 545.5 L511.1 532.1 L493.4 512.6 L483.9 490.1 L478.0 466.9 L472.7 443.6 L469.9 420.0 L475.5 396.6 L495.0 375.8 L528.0 360.4 L567.1 351.2 L600.5 345.2 L618.8 336.0 L620.6 318.0 L613.6 290.2 L610.0 258.4 L619.6 232.8 L644.6 222.4 L679.0 229.7 L713.2 248.2 L740.7 265.9 L761.3 271.6 L780.0 261.0 L802.9 239.1 L831.9 216.5 L864.1 203.7 L893.8 205.7 L917.0 220.1 L934.2 240.0 L949.6 258.8 L967.3 273.9 L987.6 287.1 L1007.1 301.7 L1020.6 319.7 L1026.0 340.5 L1026.1 361.8 L1027.6 381.6 L1036.0 400.3 Z"
            fill="var(--tp-wave-light)"
            opacity="0.28"
            filter="url(#tf-wc)"
          />
          <path
            d="M1051.8 420.0 L1069.1 442.2 L1078.8 466.4 L1074.0 489.6 L1053.7 508.4 L1023.5 521.5 L991.8 530.4 L965.0 538.5 L944.6 548.4 L927.7 560.4 L910.1 571.9 L889.7 580.1 L867.4 584.6 L845.3 587.9 L824.3 593.8 L803.3 604.6 L780.0 618.3 L753.6 629.2 L726.2 631.1 L701.8 621.1 L683.3 602.0 L670.0 580.6 L656.7 563.9 L637.5 555.4 L609.2 553.2 L574.2 551.8 L539.1 545.5 L511.1 532.1 L493.4 512.6 L483.9 490.1 L478.0 466.9 L472.7 443.6 L469.9 420.0 L475.5 396.6 L495.0 375.8 L528.0 360.4 L567.1 351.2 L600.5 345.2 L618.8 336.0 L620.6 318.0 L613.6 290.2 L610.0 258.4 L619.6 232.8 L644.6 222.4 L679.0 229.7 L713.2 248.2 L740.7 265.9 L761.3 271.6 L780.0 261.0 L802.9 239.1 L831.9 216.5 L864.1 203.7 L893.8 205.7 L917.0 220.1 L934.2 240.0 L949.6 258.8 L967.3 273.9 L987.6 287.1 L1007.1 301.7 L1020.6 319.7 L1026.0 340.5 L1026.1 361.8 L1027.6 381.6 L1036.0 400.3 Z"
            fill="none"
            stroke="var(--tp-wave-light)"
            strokeWidth="2"
            opacity="0.22"
            filter="url(#tf-wce)"
          />
          <path
            d="M954.1 394.0 L953.0 403.7 L952.9 413.6 L953.2 423.9 L952.2 434.5 L948.3 444.7 L941.8 454.0 L934.4 462.9 L927.8 472.7 L922.5 484.9 L917.1 499.4 L908.9 513.9 L896.2 524.6 L879.0 528.3 L860.0 524.0 L842.0 514.2 L826.8 503.5 L813.9 496.5 L801.1 494.7 L787.1 496.1 L772.5 496.2 L760.2 491.2 L752.6 480.6 L749.7 467.2 L747.8 455.6 L740.8 449.1 L724.4 447.4 L699.5 447.1 L672.6 443.8 L653.9 434.9 L651.2 421.3 L665.8 406.4 L691.4 394.0 L716.7 385.5 L731.1 379.2 L730.1 371.1 L716.8 358.5 L700.0 341.1 L689.0 322.2 L689.7 306.2 L702.0 296.6 L721.5 294.0 L742.7 295.9 L761.5 298.7 L776.7 299.6 L789.3 297.7 L801.2 293.7 L813.5 289.0 L826.8 284.6 L841.1 280.7 L856.5 277.5 L872.9 275.5 L889.4 276.1 L904.6 280.5 L916.6 289.2 L924.4 301.2 L928.9 314.4 L931.7 326.8 L935.3 337.5 L940.6 346.6 L946.9 355.2 L952.4 364.3 L955.3 374.1 L955.5 384.1 Z"
            fill="var(--tp-wave-light)"
            opacity="0.20"
            filter="url(#tf-wc)"
          />
          <path
            d="M1120.6 90.0 L1120.4 103.9 L1108.9 116.2 L1089.0 125.2 L1067.2 131.1 L1050.6 136.1 L1042.6 143.5 L1041.6 155.0 L1042.2 169.7 L1038.7 183.8 L1028.2 193.0 L1011.9 194.9 L993.6 190.8 L976.8 184.7 L963.2 181.0 L951.6 182.2 L940.0 187.2 L927.0 192.7 L913.3 194.8 L900.4 191.9 L889.7 184.8 L880.9 176.3 L872.2 169.1 L861.6 164.5 L848.0 161.8 L832.2 159.0 L816.4 154.4 L802.8 147.2 L792.8 137.5 L787.1 126.2 L785.9 113.9 L789.2 101.6 L797.1 90.0 L808.3 79.9 L820.1 71.4 L828.9 63.7 L831.6 55.0 L827.9 43.3 L820.8 27.9 L815.6 10.4 L817.2 -5.8 L827.8 -16.7 L845.5 -20.4 L865.9 -18.1 L884.8 -14.0 L900.2 -12.3 L913.2 -15.2 L925.9 -21.3 L940.0 -26.2 L954.5 -25.1 L967.1 -16.3 L975.6 -1.6 L980.4 14.0 L984.3 25.4 L991.2 30.3 L1003.4 29.8 L1020.1 27.5 L1038.0 27.2 L1053.5 30.8 L1065.2 37.8 L1074.8 46.5 L1085.1 55.7 L1097.9 65.5 L1111.4 76.8 Z"
            fill="var(--tp-sakura-wash)"
            opacity="0.22"
            filter="url(#tf-wc)"
          />
          <path
            d="M1120.6 90.0 L1120.4 103.9 L1108.9 116.2 L1089.0 125.2 L1067.2 131.1 L1050.6 136.1 L1042.6 143.5 L1041.6 155.0 L1042.2 169.7 L1038.7 183.8 L1028.2 193.0 L1011.9 194.9 L993.6 190.8 L976.8 184.7 L963.2 181.0 L951.6 182.2 L940.0 187.2 L927.0 192.7 L913.3 194.8 L900.4 191.9 L889.7 184.8 L880.9 176.3 L872.2 169.1 L861.6 164.5 L848.0 161.8 L832.2 159.0 L816.4 154.4 L802.8 147.2 L792.8 137.5 L787.1 126.2 L785.9 113.9 L789.2 101.6 L797.1 90.0 L808.3 79.9 L820.1 71.4 L828.9 63.7 L831.6 55.0 L827.9 43.3 L820.8 27.9 L815.6 10.4 L817.2 -5.8 L827.8 -16.7 L845.5 -20.4 L865.9 -18.1 L884.8 -14.0 L900.2 -12.3 L913.2 -15.2 L925.9 -21.3 L940.0 -26.2 L954.5 -25.1 L967.1 -16.3 L975.6 -1.6 L980.4 14.0 L984.3 25.4 L991.2 30.3 L1003.4 29.8 L1020.1 27.5 L1038.0 27.2 L1053.5 30.8 L1065.2 37.8 L1074.8 46.5 L1085.1 55.7 L1097.9 65.5 L1111.4 76.8 Z"
            fill="none"
            stroke="var(--tp-sakura-wash)"
            strokeWidth="2"
            opacity="0.18"
            filter="url(#tf-wce)"
          />
          <path
            d="M1057.3 76.0 L1056.8 83.0 L1050.5 89.2 L1040.1 93.7 L1029.1 96.7 L1021.3 99.4 L1018.4 103.8 L1019.5 110.8 L1021.3 119.8 L1020.4 128.4 L1014.9 134.0 L1005.6 134.9 L994.8 131.7 L985.1 127.1 L977.5 124.3 L971.4 125.3 L965.2 129.9 L957.7 135.6 L949.0 139.4 L940.6 139.3 L933.7 135.3 L928.8 129.1 L924.9 123.1 L920.5 118.5 L914.6 115.4 L907.7 112.8 L900.9 109.5 L895.5 105.1 L891.8 99.7 L889.0 94.0 L886.0 88.3 L882.2 82.4 L878.6 76.0 L877.2 69.2 L879.4 62.7 L885.5 57.1 L894.0 53.0 L902.3 49.8 L908.4 46.4 L912.1 42.0 L914.4 36.4 L917.6 30.7 L922.8 26.5 L930.1 24.8 L938.2 25.2 L945.8 26.1 L952.3 25.6 L958.4 22.4 L965.2 17.0 L973.4 11.4 L982.6 7.9 L991.6 8.1 L999.2 11.9 L1004.8 18.1 L1008.8 25.1 L1011.9 31.6 L1015.0 37.2 L1018.3 42.0 L1021.8 46.5 L1025.8 50.7 L1030.7 54.8 L1037.2 59.0 L1044.9 63.6 L1052.5 69.3 Z"
            fill="var(--tp-sakura-wash)"
            opacity="0.15"
            filter="url(#tf-wc)"
          />
        </svg>
      </div>
      <div className="pricingRule91" aria-hidden="true">
        <svg
          className="pricingRule92"
          viewBox="0 0 600 90"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            className="tf-wv-swell sw1"
            d="M0 90 L0 46 C60 34 110 28 170 38 C220 46 250 30 300 26 C360 22 400 40 460 36 C520 32 560 24 600 30 L600 90 Z"
            fill="var(--tp-wave-light)"
            opacity="0.55"
          />
          <path
            className="tf-wv-swell sw2"
            d="M0 90 L0 60 C50 52 90 44 150 52 C210 60 250 46 310 44 C370 42 420 58 480 54 C530 50 570 44 600 48 L600 90 Z"
            fill="var(--tp-wave-wash)"
            opacity="0.45"
          />
          <path
            className="tf-wv-swell sw3"
            d="M0 90 L0 74 C70 66 120 62 190 70 C260 78 310 64 380 64 C450 64 510 76 600 70 L600 90 Z"
            fill="var(--tp-accent)"
            opacity="0.55"
          />
          <path
            d="M0 46 C60 34 110 28 170 38 C220 46 250 30 300 26 C360 22 400 40 460 36 C520 32 560 24 600 30"
            fill="none"
            stroke="var(--tp-ground)"
            strokeWidth="1.6"
            opacity=".7"
          />
        </svg>
      </div>
      <div className="pricingRule93">
        <div className="pricingRule94">
          <h2 className="tf-tex tf-reveal pricingRule95">
            {word("Your brain deserves better than another to-do list.")}
          </h2>
          <p className="pricingRule96">
            {word("Already invited? Sign in with your approved email.")}
          </p>
          <div className="pricingRule97">
            <a className="tf-shine pricingRule98" href="/sign-in">
              {he ? "כניסה למוזמנים" : "Invited tester sign-in"}
            </a>
            <a className="pricingRule99" href="/sign-in">
              {word("Beta tester? Sign in")}
            </a>
          </div>
        </div>
        <div className="tf-depth pricingRule100">
          <div className="tf-fade-close tf-play pricingRule101">
            <div className="pricingRule102" aria-hidden="true" />
            <div className="pricingRule103">
              <svg
                className="tf-char"
                viewBox="0 0 200 240"
                role="img"
                aria-label={word("Tempo metronome — On a break — arm at rest, tea in hand")}
                data-state="resting"
              >
                <title>{word("Tempo metronome — On a break — arm at rest, tea in hand")}</title>
                <g className="tf-body tf-body--resting" transform="rotate(0 100 222)">
                  <rect
                    x="52"
                    y="200"
                    width="96"
                    height="22"
                    rx="6"
                    fill="var(--tp-wood-dark)"
                    stroke="var(--tp-ink)"
                    strokeWidth="3"
                  />
                  <path
                    d="M62 200 L138 200 L114 38 L86 38 Z"
                    fill="var(--tp-wood)"
                    stroke="var(--tp-ink)"
                    strokeWidth="3"
                    strokeLinejoin="round"
                  />
                  <rect
                    x="88"
                    y="30"
                    width="24"
                    height="10"
                    rx="3"
                    fill="var(--tp-wood-dark)"
                    stroke="var(--tp-ink)"
                    strokeWidth="3"
                  />
                  <path
                    d="M90 60 L110 60 L118 150 L82 150 Z"
                    fill="var(--tp-ground)"
                    stroke="var(--tp-ink)"
                    strokeWidth="2"
                    strokeLinejoin="round"
                    opacity=".9"
                  />
                  <g stroke="var(--tp-ink)" strokeWidth="1.5" opacity=".45">
                    <path d="M92 75h4" />
                    <path d="M93 90h4" />
                    <path d="M94 105h4" />
                    <path d="M95 120h4" />
                    <path d="M96 135h4" />
                    <path d="M104 75h4" />
                    <path d="M103 90h4" />
                    <path d="M102 105h4" />
                    <path d="M101 120h4" />
                    <path d="M100 135h4" />
                  </g>
                  <ellipse cx="78" cy="186" rx="6" ry="3.5" fill="var(--tp-sakura-wash)" />
                  <ellipse cx="122" cy="186" rx="6" ry="3.5" fill="var(--tp-sakura-wash)" />
                  <path
                    d="M83 179 q5 -5 10 0"
                    fill="none"
                    stroke="var(--tp-ink)"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                  <path
                    d="M107 179 q5 -5 10 0"
                    fill="none"
                    stroke="var(--tp-ink)"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                  <path
                    d="M93 189 Q100 194 107 189"
                    fill="none"
                    stroke="var(--tp-ink)"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                  <g className="tf-arm tf-arm--resting" transform="rotate(0 100 158)">
                    <line
                      x1="100"
                      y1="158"
                      x2="100"
                      y2="52"
                      stroke="var(--tp-ink)"
                      strokeWidth="4"
                      strokeLinecap="round"
                    />
                    <rect
                      x="91"
                      y="84"
                      width="18"
                      height="14"
                      rx="3"
                      fill="var(--tp-accent)"
                      stroke="var(--tp-ink)"
                      strokeWidth="2.5"
                    />
                  </g>
                  <circle
                    cx="100"
                    cy="158"
                    r="5"
                    fill="var(--tp-seal)"
                    stroke="var(--tp-ink)"
                    strokeWidth="2"
                  />
                </g>
                <g transform="translate(150 196)">
                  <path
                    d="M0 0 h26 l-3 16 q-10 4 -20 0z"
                    fill="var(--tp-ground)"
                    stroke="var(--tp-ink)"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M26 4 q8 1 5 8 q-2 3 -7 2"
                    fill="none"
                    stroke="var(--tp-ink)"
                    strokeWidth="2.5"
                  />
                  <path
                    className="tf-steam"
                    d="M8 -6 q-4 -6 1 -11"
                    fill="none"
                    stroke="var(--tp-ink)"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    opacity=".55"
                  />
                  <path
                    className="tf-steam st2"
                    d="M16 -6 q-4 -6 1 -11"
                    fill="none"
                    stroke="var(--tp-ink)"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    opacity=".55"
                  />
                </g>
              </svg>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
function PricingFooter({ he, word, setLang }: Words) {
  return (
    <footer className="tf-reveal pricingRule104" data-component="SiteFooter">
      <div className="pricingRule105">
        <svg className="pricingRule5" role="img" aria-label="Tempo Flow" viewBox="0 0 32 32">
          <rect width="32" height="32" rx="7" fill="var(--tp-seal)" />
          <path d="M11.6 6.5h8.8l4.6 19.2H7z" fill="var(--tp-ground)" />
          <rect x="5.8" y="25" width="20.4" height="2.6" rx="1.2" fill="var(--tp-ground)" />
          <path d="M11.1 9.4h9.8v3.3h-3.3v9.2h-3.2v-9.2h-3.3z" fill="var(--tp-seal)" />
          <circle cx="16" cy="22.4" r="1.9" fill="var(--tp-seal)" />
        </svg>
        <span>{word("Tempo Flow · Find your rhythm.")}</span>
      </div>
      <p className="pricingRule106">
        {word(
          "Tempo is a coach, not a therapist. If you're in crisis, contact your local emergency line."
        )}
      </p>
      <nav className="pricingRule107" aria-label={word("Footer")}>
        <a href="/pricing">{word("Pricing")}</a>
        <a href="#pricing-questions">{word("FAQ")}</a>
        <a href="/contact">{word("Contact")}</a>
        <a href="/privacy">{word("Privacy")}</a>
        <a href="/terms">{word("Terms")}</a>
        <button lang={he ? "en" : "he"} type="button" onClick={() => setLang(he ? "en" : "he")}>
          {he ? "English" : "עברית"}
        </button>
      </nav>
    </footer>
  );
}
function AvailablePlans({ he }: { he: boolean }) {
  const tiers = he ? ["בטא חינמית", "ניסיון", "פרו", "מקס"] : ["Free beta", "Trial", "Pro", "Max"];
  return (
    <section className="availablePricing" aria-label={he ? "מסלולים" : "Plans"}>
      {tiers.map((name, index) => (
        <article className="tp-tier tf-glass" data-component="TierCard" key={name}>
          <h2>{name}</h2>
          <p className="tp-price">{index === 0 ? "$0" : he ? "לא זמין" : "Unavailable"}</p>
          <p>
            {index === 0
              ? he
                ? "למוזמנים בזמן הבטא. אין צורך בכרטיס אשראי."
                : "For invited testers during the beta. No payment card required."
              : he
                ? "המסלול הזה אינו פתוח להרשמה."
                : "This plan is closed to enrollment."}
          </p>
          {index === 0 ? (
            <a href="/sign-in" className="tp-btn tp-btn--primary">
              {he ? "כניסה למוזמנים" : "Invited tester sign-in"}
            </a>
          ) : (
            <span>{he ? "אין חיוב" : "No checkout"}</span>
          )}
        </article>
      ))}
    </section>
  );
}

export function PricingDesignPreview() {
  const { lang, setLang } = useLocale();
  const [reduceTransparency, setReduceTransparency] = useState(false);
  useEffect(() => {
    const preference = matchMedia("(prefers-reduced-transparency: reduce)");
    const sync = () => setReduceTransparency(preference.matches);
    sync();
    preference.addEventListener("change", sync);
    return () => preference.removeEventListener("change", sync);
  }, []);
  const he = lang === "he";
  const words = { he, setLang, word: (en: string) => (he ? (hebrew[en] ?? en) : en) };
  return (
    <div
      data-tempo-flow=""
      className={`zenPricingPreview tf-root${reduceTransparency ? " reduceTransparency" : ""}`}
      lang={lang}
      dir={he ? "rtl" : "ltr"}
    >
      <ArtworkDefinitions />
      <a className="tp-skip" href="#main">
        {he ? "דילוג לתוכן" : "Skip to content"}
      </a>
      <PricingNavigation {...words} />
      <main id="main" tabIndex={-1}>
        <PricingHero {...words} />
        <AvailablePlans he={he} />
        <PricingQuestions {...words} />
        <ClosingInvitation {...words} />
      </main>
      <PricingFooter {...words} />
    </div>
  );
}
