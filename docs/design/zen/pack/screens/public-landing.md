# Landing — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | marketing | marketing | scenes | yes | yes | `web: (marketing)` | TFV2-0303 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Marketing surface: full motion per DESIGN › Motion (blur-in load, fade in and out on scroll, scenes in view), watercolour washes, torn edges and pointer depth.
- Until launch, the public landing IS the coming-soon page, identical to `reference/A-ukiyo-e-glass.html` (see `public-coming-soon.md`).
- **Header and footer (all public pages):** copy them exactly from `example-pricing.html`: the logo plus "Tempo Flow"; Pricing · About · Contact · עברית · "Beta tester? Sign in" in a glass pill header; the footer with the logo line, the crisis line and Pricing · About · Contact · Privacy · Terms · עברית. The 2 Nov header strings (brand "Tempo", "What it is", "Sign in", the EN/עב pill) are replaced.
- **Depth:** match the example pages section for section: at least 3 planes per section and 6 in the hero (see `DEPTH-KIT.md`). A flat hero on a plain gradient fails.

**Screen-specific:**

- **Before launch:** this route serves the coming-soon page, identical to the reference (see `public-coming-soon.md`).
- **After launch:** the sections in the 2 Nov spec below (features, how it works, pricing, FAQ) are re-skinned in the same marketing style. Which sections survive launch is OPEN.

## Polish checks (run the loops in `VERIFICATION-LOOPS.md`)

- [ ] Uses only `tokens.json` values; no new colours, sizes or fonts.
- [ ] EN and HE at 390 and 1280; Hebrew mirrored with logical properties; numbers, times and emails stay LTR.
- [ ] Every state from the original spec below is drawn.
- [ ] Contrast measured after filters: body ≥ 4.5, large text and controls ≥ 3.
- [ ] One main button; every state has a word; no banned words.
- [ ] Reduced motion: no running animations.
- [ ] Scenes start at 35% in view and play once; nothing loops a steady rhythm.
- [ ] The wave appears only in its allowed place on this screen.

---

## Original spec (2 Nov 2026, from BACKLOG-v2) — purpose, components, states and exact strings

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/public-landing.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/` (`apps/web/app/(marketing)/page.tsx`, not on integration; `apps/web/app/page.tsx` exists) · **Layout:** Marketing (no app shell) · **v3 file:** `docs/design/v3/screens/web/landing.html`
**Built by:** TFV2-0303 (screen) · TFV2-0293, TFV2-0294, TFV2-0295, TFV2-0296, TFV2-0298, TFV2-0299, TFV2-0300 (components) · no backend (static) · shared component: LanguageSwitch (TFV2-0301)

### Purpose
The public home page says what Tempo is, who it is for and what it costs, and offers one action: Ask to join.

### Who sees it and when
- Anyone who opens `/` while signed out. `/` is a public route (APP-FLOW §1).
- Language comes from `?lang=en|he`; Hebrew sets `dir="rtl"` (TFV2-0303 SPEC).

### Components
- **SiteHeader** (TFV2-0293): brand "Tempo", links "What it is", "Pricing", "About", "Sign in", and the language switch. Solid, not glass.
- **LanguageSwitch** (TFV2-0301): EN / עב links with `hreflang`, `aria-current` on the current one.
- **Hero** (TFV2-0294): eyebrow "A starter for your brain", title "Tempo Flow — your brain's operating system", lede, primary "Ask to join", secondary "See how it works" (v3), and a note.
- **FeatureRow** ×3 (TFV2-0295) under "What it is": "Pages in plain Markdown", "Templates that do the setup for you", "A coach with memory that can change the app". Figures are built from real Tempo components (TaskRow, ProposalCard, ListRow in v3). Rows alternate with `--flip`.
- **HowItWorks** (TFV2-0296): "Write. Talk. Say yes." Three numbered steps.
- **FeatureRow, live voice** (TFV2-0295): "Talk it through, hands free", figure with LiveTranscript and CallActionConfirm (v3).
- **Who it's for**: two Cards (TFV2-0034): "For adults with ADHD, autism or learning disabilities" and "A coach, not a therapist" (v3).
- **Pricing** (TFV2-0298): reuses TierCard ×4 with prices always visible, "Pay yearly and get two months free.", "Ask to join".
- **FAQ** (TFV2-0299): six items with native `<details>`, no script.
- **SiteFooter** (TFV2-0300): Terms, Privacy, Contact, What's new, the language switch (full names), "Tempo Flow. A coach, not a therapist."
- **StateOffline** (TFV2-0123): banner only when offline.

### States
| State | What shows | Source |
|---|---|---|
| default | Header, hero, What it is, How it works, live voice, Who it's for, pricing, FAQ, footer. | TFV2-0303 SPEC; v3 |
| loading | n/a: nothing is fetched; the default page shows. | TFV2-0303 SPEC |
| empty | n/a: the default page shows. | TFV2-0303 SPEC |
| error | n/a: the default page shows. | TFV2-0303 SPEC |
| offline | Banner "You're offline." + "This page still works. Asking to join needs a connection." Page stays. | TFV2-0303 SPEC + TESTS; v3 |
| success | n/a: "Ask to join" is a link to `/sign-up`. | v3 header |
| disabled | n/a: no control is disabled, offline included. | TFV2-0303 SPEC |
| Hebrew | `?lang=he`: `dir="rtl"` and Hebrew copy. | TFV2-0303 TESTS |

### Visible strings (EN / HE)

### From the ticket (TFV2-0303) — these win where the v3 file differs
The ticket SPEC gives its key copy inline (see the ticket); the full table is the v3 file below.

### Full string table from `docs/design/v3/screens/web/landing.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דילוג לתוכן |
| `brand` | Tempo | Tempo |
| `nav.what` | What it is | מה זה |
| `nav.pricing` | Pricing | מחירים |
| `nav.about` | About | אודות |
| `nav.signin` | Sign in | כניסה |
| `offline.title` | You're offline. | אין חיבור לאינטרנט. |
| `offline.body` | This page still works. Asking to join needs a connection. | הדף עדיין עובד. כדי לבקש להצטרף צריך חיבור. |
| `hero.eyebrow` | A starter for your brain | סטרטר למוח שלך |
| `hero.title` | Tempo Flow — your brain's operating system | Tempo Flow — מערכת ההפעלה של המוח שלך |
| `hero.lede` | Notes, plans and a coach in one calm place. You write or talk. The coach remembers, paces you, and changes the app when you say yes. | פתקים, תוכניות ומאמן במקום אחד ורגוע. כותבים או מדברים. המאמן זוכר, קובע קצב, ומשנה את האפליקציה כשאת או אתה מאשרים. |
| `cta.join` | Ask to join | בקשה להצטרף |
| `cta.how` | See how it works | איך זה עובד |
| `hero.note` | We let people in a few at a time. You'll get an email when it's your turn. | אנחנו מכניסים אנשים בהדרגה. נשלח מייל כשיגיע תורך. |
| `what.eyebrow` | What it is | מה זה |
| `what.title` | Three simple parts that work together | שלושה חלקים פשוטים שעובדים יחד |
| `f1.title` | Pages in plain Markdown | דפים ב-Markdown פשוט |
| `f1.body` | Every note, plan and list is a page you own. Tasks, habits and time blocks sit right inside the text. You can export everything as Markdown files. | כל פתק, תוכנית ורשימה הם דף שלך. משימות, הרגלים וזמנים יושבים בתוך הטקסט. אפשר לייצא הכול כקובצי Markdown. |
| `f1.fig` | Today | היום |
| `f1.t1` | Reply to Noa about Thursday | לענות לנועה לגבי יום חמישי |
| `unit.min` | min | דק׳ |
| `f1.t2` | Draft 3 slides | לכתוב 3 שקפים |
| `f2.title` | Templates that do the setup for you | תבניות שעושות את ההכנה בשבילך |
| `f2.body` | Start a daily page, a weekly review or a project with one choice. Ask the coach for a new template and it builds one with you. | פותחים דף יומי, סיכום שבועי או פרויקט בבחירה אחת. מבקשים מהמאמן תבנית חדשה והוא בונה אותה איתך. |
| `f2.fig` | Templates | תבניות |
| `f2.r1` | Daily page | דף יומי |
| `f2.r1m` | Next up, tasks, energy | הצעד הבא, משימות, אנרגיה |
| `f2.r2` | Weekly review | סיכום שבועי |
| `f2.r2m` | What went well, what moves | מה הלך טוב, מה זז |
| `f2.r3` | Project | פרויקט |
| `f2.r3m` | Status, next step, notes | מצב, צעד הבא, פתקים |
| `f3.title` | A coach with memory that can change the app | מאמן עם זיכרון שיכול לשנות את האפליקציה |
| `f3.body` | The coach reads your pages and remembers what matters, so you don't repeat yourself. It can add a task, fill a template or build a new one. It always shows you the exact change first. | המאמן קורא את הדפים שלך וזוכר את מה שחשוב, כדי שלא תצטרכו לחזור על עצמכם. הוא יכול להוסיף משימה, למלא תבנית או לבנות חדשה. הוא תמיד מראה קודם את השינוי המדויק. |
| `fp.kind` | Task | משימה |
| `fp.title` | 1 change to Today | שינוי אחד ב״היום״ |
| `fp.add` | Add | הוספה |
| `fp.task` | Call the bank | להתקשר לבנק |
| `fp.accept` | Accept | אישור |
| `fp.edit` | Edit | עריכה |
| `fp.reject` | Reject | דחייה |
| `how.eyebrow` | How it works | איך זה עובד |
| `how.title` | Write. Talk. Say yes. | כותבים. מדברים. מאשרים. |
| `s1.title` | Write | כותבים |
| `s1.body` | Dump what's in your head onto a page. Messy is fine. Tempo helps sort it later. | שופכים לדף את מה שבראש. מבולגן זה בסדר. Tempo עוזר לסדר אחר כך. |
| `s2.title` | Talk | מדברים |
| `s2.body` | Type or speak to the coach. It knows your pages and helps you pick one next step. | מקלידים או מדברים עם המאמן. הוא מכיר את הדפים שלך ועוזר לבחור צעד אחד הבא. |
| `s3.title` | Accept, with Undo | מאשרים, עם ביטול |
| `s3.body` | The coach suggests a change. You accept, edit or reject it. Changed your mind? Undo for 5 minutes. | המאמן מציע שינוי. מאשרים, עורכים או דוחים. התחרטת? אפשר לבטל במשך 5 דקות. |
| `voice.eyebrow` | Live voice | שיחה קולית |
| `voice.title` | Talk it through, hands free | מדברים על זה, בלי ידיים |
| `voice.body` | Start a call with the coach and just talk, in English or Hebrew. Cut in whenever you want. Every spoken reply is also written down, so you can read it back later. | פותחים שיחה עם המאמן ופשוט מדברים, בעברית או באנגלית. אפשר לקטוע מתי שרוצים. כל תשובה מדוברת נכתבת גם כטקסט, כדי שאפשר יהיה לקרוא שוב אחר כך. |
| `who.you` | You | את/ה |
| `v1` | I'm already behind and it's only nine. | אני כבר בפיגור וזה רק תשע. |
| `who.coach` | Coach | המאמן |
| `v2` | Let's pick one thing. What feels heaviest? | בוא נבחר דבר אחד. מה הכי כבד? |
| `v3` | Calling the bank. | להתקשר לבנק. |
| `v.action` | Added "call the bank" to Today | ״להתקשר לבנק״ נוסף ל״היום״ |
| `v.undo` | Undo | ביטול |
| `who.eyebrow` | Who it's for | למי זה מתאים |
| `who.title` | Built for brains that work differently | בנוי למוחות שעובדים אחרת |
| `who.c1.title` | For adults with ADHD, autism or learning disabilities | למבוגרים עם ADHD, אוטיזם או לקויות למידה |
| `who.c1.body` | If starting, switching or remembering is the hard part, Tempo is for you. It paces you and gives gentle reminders in your own words. | אם להתחיל, לעבור בין דברים או לזכור זה החלק הקשה, Tempo בשבילך. הוא קובע קצב ונותן תזכורות עדינות במילים שלך. |
| `who.c2.title` | A coach, not a therapist | מאמן, לא מטפל |
| `who.c2.body` | Tempo helps you plan and get things done. It does not treat any condition. If things get very hard, it stops coaching and shows real places to get help. | Tempo עוזר לתכנן ולעשות. הוא לא מטפל באף מצב. אם נהיה ממש קשה, הוא מפסיק לאמן ומראה מקומות אמיתיים לקבל עזרה. |
| `price.eyebrow` | Pricing | מחירים |
| `price.title` | Clear prices. Always visible. | מחירים ברורים. תמיד גלויים. |
| `price.lede` | Start with a 3-week trial. We remind you 3 days, 1 day and 1 hour before it ends. | מתחילים בתקופת ניסיון של 3 שבועות. נזכיר 3 ימים, יום אחד ושעה אחת לפני שהיא נגמרת. |
| `t.trial` | Trial | ניסיון |
| `t.trial.per` | for 3 weeks | ל-3 שבועות |
| `t.trial.desc` | Try everything. Then choose a plan, or stop. | מנסים הכול. אחר כך בוחרים מסלול, או מפסיקים. |
| `t.basic` | Basic | בסיסי |
| `t.per` | a month | לחודש |
| `t.basic.desc` | Pages, templates and the coach. | דפים, תבניות והמאמן. |
| `t.pro` | Pro | פרו |
| `t.pro.desc` | Everything in Basic, with more live voice time. | כל מה שבבסיסי, עם יותר זמן שיחה קולית. |
| `t.max` | Max | מקס |
| `t.max.desc` | Everything in Pro, with the most live voice time. | כל מה שבפרו, עם הכי הרבה זמן שיחה קולית. |
| `price.annual` | Pay yearly and get two months free. | בתשלום שנתי מקבלים חודשיים חינם. |
| `price.join` | Ask to join | בקשה להצטרף |
| `faq.title` | Questions | שאלות |
| `q1` | Why do I have to ask to join? | למה צריך לבקש להצטרף? |
| `a1` | We let people in a few at a time so we can listen and fix things fast. Ask with your email and we'll write when you're in. | אנחנו מכניסים אנשים בהדרגה כדי להקשיב ולתקן מהר. מבקשים עם המייל ונכתוב כשנכנסת. |
| `q2` | Is there a password? | יש סיסמה? |
| `a2` | No. You sign in with a link we email you. Nothing to remember. | לא. נכנסים עם קישור שאנחנו שולחים במייל. אין מה לזכור. |
| `q3` | Does it work in Hebrew? | זה עובד בעברית? |
| `a3` | Yes. The app, the coach and live voice work in English and Hebrew, right to left or left to right. | כן. האפליקציה, המאמן והשיחה הקולית עובדים בעברית ובאנגלית, מימין לשמאל או משמאל לימין. |
| `q4` | Can the coach change things without asking? | המאמן יכול לשנות דברים בלי לשאול? |
| `a4` | No. It shows you the exact change first. You accept, edit or reject it, and you can undo for 5 minutes. | לא. הוא מראה קודם את השינוי המדויק. מאשרים, עורכים או דוחים, ואפשר לבטל במשך 5 דקות. |
| `q5` | What does Tempo remember about me? | מה Tempo זוכר עליי? |
| `a5` | Only what helps the coach help you. You can see every memory, forget any of them, and export them all as Markdown. | רק מה שעוזר למאמן לעזור לך. אפשר לראות כל זיכרון, למחוק כל אחד, ולייצא הכול כ-Markdown. |
| `q6` | Is Tempo therapy? | Tempo זה טיפול? |
| `a6` | No. Tempo is a coach for planning and doing. It is not a therapist or counselor. | לא. Tempo הוא מאמן לתכנון ולעשייה. הוא לא מטפל ולא יועץ. |
| `foot.terms` | Terms | תנאים |
| `foot.privacy` | Privacy | פרטיות |
| `foot.contact` | Contact | יצירת קשר |
| `foot.changelog` | What's new | מה חדש |
| `foot.small` | Tempo Flow. A coach, not a therapist. | Tempo Flow. מאמן, לא מטפל. |
| `nav.label [aria-label]` | Main | ראשי |
| `lang.label [aria-label]` | Language | שפה |
| `foot.label [aria-label]` | Footer | כותרת תחתונה |

### Design tokens used
- Ground `--tp-ground` (with `--tp-grain`). Header solid `--tp-ground` with a `--tp-line` bottom border; sticky (v3 tempo.css).
- Hero max width `--tp-paper-max`. Title `--tp-font-serif`, `--tp-text-4xl` (`--tp-text-3xl` under 768), `--tp-leading-heading`; lede `--tp-text-lg` `--tp-ink-muted`; eyebrow `--tp-text-xs` uppercase (case and letter-spacing off in Hebrew, DESIGN §10).
- Feature rows: 2 columns, gap `--tp-space-10`, padding `--tp-space-12`, `--tp-line` top border; body width `--tp-measure`.
- Step numbers `--tp-font-serif` `--tp-text-3xl` `--tp-ink-subtle`, LTR.
- Tier cards `--tp-paper`, `--tp-line-strong`, `--tp-radius-lg`; prices `.tp-num`.
- Primary "Ask to join" `--tp-accent` / `--tp-on-accent`, `--tp-radius-md`. Secondary `--tp-line-control`.
- Figures use `--tp-shadow-paper` / `--tp-shadow-card` on `--tp-paper`.
- Offline banner `--tp-caution-wash`. Focus ring `--tp-accent`, `--tp-focus-w`, `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- No data calls. Prices come from the billing config, not a query (v3 header; TFV2-0303 DO_NOT "do not fetch").
- "Ask to join" → `/sign-up`. "Sign in" → `/sign-in`. Language → `?lang=he|en` (sets the locale cookie, v3).
- Skip link to `#main`. One `<h1>` (hero title). Section links jump to `#what` and `#pricing`.
- FAQ uses native disclosure: Enter / Space toggles; no script (TFV2-0299).
- Language links carry `lang` and `hreflang`; the Hebrew name sits in `<span lang="he">` (TFV2-0301).
- No invented metrics. No Claude.ai wording or logo (TFV2-0303 DO_NOT).
- Hebrew: RTL, logical properties; feature figures swap sides; numbers stay LTR.

### Motion
- Button press 120 ms; link and button cards lift 1 px (180 ms). FAQ marker turns with transform (≤ 180 ms). Max 250 ms (TFV2-0303 SPEC; DESIGN §7).
- Reduced motion: all instant.

### Layout at 390 px and 1280 px
- **390:** container gutter `--tp-space-4`. Header shows only brand, "Sign in" and the language switch (the three section links hide). Feature rows become one column, figure under text. Steps and tier cards stack. Hero buttons stack.
- **1280:** container max 1120 px (`--tp-space-20` × 14), gutter `--tp-space-6`. Feature rows two columns, alternating. Steps three across. Tier cards four across.
- Playwright checks EN and HE at both widths: hero title, "Ask to join", 4 tier cards, 6 FAQ items, no fetch (TFV2-0303 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0303 | Landing screen | MVP | OPEN: body typeface |
| TFV2-0293 | SiteHeader | MVP | OPEN: body typeface |
| TFV2-0294 | Hero | MVP | OPEN: body/display typeface |
| TFV2-0295 | FeatureRow | MVP | |
| TFV2-0296 | HowItWorks | MVP | |
| TFV2-0298 | Pricing | MVP | OPEN: price values |
| TFV2-0299 | FAQ | MVP | |
| TFV2-0300 | SiteFooter | MVP | |

### OPEN
- OPEN landing-1: Which body (and display) typeface? DESIGN §12 records Source Sans 3 as an owner override, but the tickets still mark it UNKNOWN. (TFV2-0303 / 0293 / 0294 OPEN; conflict 5)
- OPEN landing-2: What are the prices on the teaser? v3 shows $1 for 3 weeks, $10, $20, $40; the ticket says price values are UNKNOWN. (TFV2-0298 OPEN; conflict 2)
- OPEN landing-3: `apps/web/app/page.tsx` already serves `/` on integration (it renders `LandingPage` from `lib/landing-copy.ts`). A new `(marketing)/page.tsx` would clash with it. Which one stays? (TFV2-0303 SCOPE vs repo)
- OPEN landing-4: Where does the copy come from: the landing.html dictionaries (TFV2-0303 SPEC), TFV2-0302 (landing copy dictionaries, not in Depends), or the existing `lib/landing-copy.ts`? (TFV2-0303 SPEC)
- OPEN landing-5: The existing root page sends signed-in visitors on `/` to `/today`. Keep that? (repo `apps/web/app/page.tsx` comment)
