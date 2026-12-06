# Plan and billing — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/settings/billing` | TFV2-0284 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Plans: a $1 trial, then the paid plans. Price figures are OPEN: the repo says $10 / $20 / $40, Amit's 25 Oct decision says $20 and $50, and newest wins until he says otherwise.
- The $1 trial is also the paid way past the beta queue: it gives instant access with no approval (Amit, 8 Nov).
- Payments use Paddle and Whop hosted checkout (29 Oct decision). Tempo never shows card fields itself.

## Polish checks (run the loops in `VERIFICATION-LOOPS.md`)

- [ ] Uses only `tokens.json` values; no new colours, sizes or fonts.
- [ ] EN and HE at 390 and 1280; Hebrew mirrored with logical properties; numbers, times and emails stay LTR.
- [ ] Every state from the original spec below is drawn.
- [ ] Contrast measured after filters: body ≥ 4.5, large text and controls ≥ 3.
- [ ] One main button; every state has a word; no banned words.
- [ ] Reduced motion: no running animations.
- [ ] In-app motion ≤ 250 ms, transform and opacity only; the mascot never swings here.
- [ ] No watercolour behind content on this screen.

---

## Original spec (2 Nov 2026, from BACKLOG-v2) — purpose, components, states and exact strings

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/billing-billing.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/settings/billing` (`apps/web/app/(tempo)/settings/billing/page.tsx`, not on integration; `(tempo)/billing/page.tsx` exists) · **Layout:** TempoShell + PageLayout + PageHeader · **v3 file:** `docs/design/v3/screens/web/billing.html`
**Built by:** TFV2-0284 (screen) · TFV2-0282, TFV2-0283 (components) · no backend ticket in Depends · shared components named in the SPEC: Segmented (TFV2-0098), SettingRow (TFV2-0307)

### Purpose
A person sees every price in full, their current plan, and exactly when they will be told before any charge.

### Who sees it and when
- A signed-in person who opens Plan and billing from Settings (APP-FLOW route table lists `/billing`).
- Linked from Trial ending ("See every plan") (TFV2-0285; v3 trial-end).
- PRD F-110: billing is visible, never hidden.
- People approved during early access have Max included; v3 shows that case (v3 flow 1).

### Components
- **TempoShell** (TFV2-0021) + **PageLayout** (TFV2-0086) + **PageHeader** (TFV2-0088): "Plan and billing" + "Every price, in full, all the time. No surprises."
- **BillingNotice** (TFV2-0283): plan banner with word and icon. Early-access copy: "You were approved early, so you have Max."
- **Segmented** (TFV2-0098): "Monthly" / "Yearly, two months free".
- **TierCard** ×4 (TFV2-0282): Trial, Basic, Pro, Max. Name, short line, price, per-period, features, and a "Choose {tier}" button. The current plan shows the "Your plan" badge and no button. Never collapsed.
- **SettingsSection** (TFV2-0306) "Before any charge": 3 days, 1 day, 1 hour; by email and in Tempo; cancel here in one step.
- **SettingRow** (TFV2-0307): "How you pay" (Polar line). "A question about money?" with a ghost link "Ask the founder".
- **StateLoading / StateError / StateOffline** (TFV2-0121 / 0122 / 0123).

### States
| State | What shows | Source |
|---|---|---|
| default | Banner, cycle switch, four tier cards, "Before any charge", how you pay. | TFV2-0284 SPEC; v3 |
| loading | Skeleton; label "Loading your plan". | TFV2-0284 SPEC; v3 |
| empty | n/a: the price table always shows. | v3 header |
| error | "Couldn't load your plan." + "Nothing was charged or changed. Try again in a moment." + Retry. | TFV2-0284 SPEC; v3 |
| offline | Banner + "You can read the prices. Changing your plan needs a connection." Prices stay readable. | TFV2-0284 SPEC; v3 |
| success | Choose opens Polar checkout in the same tab. No success panel on this screen. | v3 header |
| disabled | TierCard has a disabled state for early access. Choose buttons offline: behaviour OPEN. | TFV2-0282 SPEC |
| yearly | Switch to yearly: yearly prices and "a year, two months free" appear. | TFV2-0284 TESTS; TFV2-0282 |
| current plan | The current tier shows "Your plan", no choose button. | TFV2-0282 SPEC |

### Visible strings (EN / HE)

### From the ticket (TFV2-0284) — these win where the v3 file differs
| EN | HE |
|---|---|
| Plan and billing | מסלול ותשלום |
| Every price, in full, all the time. No surprises. | כל מחיר, במלואו, כל הזמן. בלי הפתעות. |
| Plans | מסלולים |
| Monthly | חודשי |
| Yearly, two months free | שנתי, חודשיים במתנה |
| Before any charge | לפני כל חיוב |
| Payments go through Polar, a payment service. Tempo never sees your card number. | התשלומים עוברים דרך Polar, שירות תשלומים. Tempo אף פעם לא רואה את מספר הכרטיס שלך. |

### Full string table from `docs/design/v3/screens/web/billing.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דלגי לתוכן |
| `rail.search` | Search or jump to | חיפוש או מעבר אל |
| `nav.today` | Today | היום |
| `nav.inbox` | Inbox | תיבת קליטה |
| `nav.coach` | Coach | מאמן |
| `rail.set` | Settings | הגדרות |
| `nav.profile` | Profile | פרופיל |
| `nav.prefs` | Preferences | העדפות |
| `nav.integ` | Connections | חיבורים |
| `nav.privacy` | Privacy | פרטיות |
| `nav.billing` | Plan and billing | מסלול ותשלום |
| `nav.notif` | Notifications | התראות |
| `nav.founder` | Ask the founder | לשאול את המייסד |
| `nav.dyslexia` | Reading font | גופן קריאה |
| `bl.title` | Plan and billing | מסלול ותשלום |
| `bl.sub` | Every price, in full, all the time. No surprises. | כל מחיר, במלואו, כל הזמן. בלי הפתעות. |
| `off.title` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי. |
| `off.body` | You can read the prices. Changing your plan needs a connection. | אפשר לקרוא את המחירים. כדי לשנות מסלול צריך חיבור. |
| `early.title` | You were approved early, so you have Max. | אושרת מוקדם, אז יש לך Max. |
| `early.body` | Everyone approved during early access gets the top tier included. You don't need to choose anything below. The prices are here so you always know them. | כל מי שאושרה בתקופת הגישה המוקדמת מקבלת את המסלול הגבוה ביותר. אין צורך לבחור כלום כאן למטה. המחירים מופיעים כדי שתמיד תדעי אותם. |
| `tiers.title` | Plans | מסלולים |
| `cycle.month` | Monthly | חודשי |
| `cycle.year` | Yearly, two months free | שנתי, חודשיים במתנה |
| `t.trial` | Trial | ניסיון |
| `t.trial.desc` | Try everything in Basic first. | לנסות קודם את כל מה שיש ב־Basic. |
| `per.3w` | for 3 weeks | ל־3 שבועות |
| `f.basicall` | Everything in Basic | כל מה שיש ב־Basic |
| `f.trialthen` | Then Basic at $10 a month, unless you choose otherwise | אחר כך Basic ב־10$ לחודש, אלא אם תבחרי אחרת |
| `f.trialnote` | We remind you 3 days, 1 day and 1 hour before it ends | נזכיר לך 3 ימים, יום אחד ושעה אחת לפני הסיום |
| `t.trial.cta` | For new accounts only. | לחשבונות חדשים בלבד. |
| `t.basic` | Basic | Basic |
| `t.basic.desc` | Pages, plans and the coach in writing. | דפים, תוכניות והמאמן בכתב. |
| `per.month` | a month | לחודש |
| `per.year` | a year, two months free | לשנה, חודשיים במתנה |
| `f.pages` | Pages, templates, tasks and habits | דפים, תבניות, משימות והרגלים |
| `f.coach` | The coach in chat, with memory you control | המאמן בצ׳אט, עם זיכרון שאת שולטת בו |
| `f.ptt` | Push-to-talk voice messages | הודעות קוליות בלחיצה |
| `choose.basic` | Choose Basic | לבחור Basic |
| `t.pro` | Pro | Pro |
| `t.pro.desc` | Talk it through out loud. | לדבר על זה בקול. |
| `f.live1` | Live voice calls with the coach, | שיחות קוליות חיות עם המאמן, |
| `f.live2` | minutes a day | דקות ביום |
| `choose.pro` | Choose Pro | לבחור Pro |
| `t.max` | Max | Max |
| `yours` | Your plan | המסלול שלך |
| `t.max.desc` | The most time to talk. | הכי הרבה זמן לדבר. |
| `max.cta` | Included with your early access. | כלול בגישה המוקדמת שלך. |
| `bc.title` | Before any charge | לפני כל חיוב |
| `bc.desc` | When a trial or plan is about to turn into a payment, we tell you three times: | כשניסיון או מסלול עומדים להפוך לתשלום, נגיד לך שלוש פעמים: |
| `bc.3d` | days before | ימים לפני |
| `bc.1d` | day before | יום לפני |
| `bc.1h` | hour before | שעה לפני |
| `bc.where` | By email and here in Tempo. You can cancel from this page any time, in one step. | במייל וכאן ב־Tempo. אפשר לבטל מהדף הזה בכל רגע, בצעד אחד. |
| `pay.label` | How you pay | איך משלמים |
| `pay.help` | Payments go through Polar, a payment service. Tempo never sees your card number. | התשלומים עוברים דרך Polar, שירות תשלומים. Tempo אף פעם לא רואה את מספר הכרטיס שלך. |
| `q.label` | A question about money? | שאלה על כסף? |
| `q.help` | Ask Amit directly. A person reads every message. | אפשר לשאול את עמית ישירות. אדם קורא כל הודעה. |
| `q.btn` | Ask the founder | לשאול את המייסד |
| `loading` | Loading your plan | טוען את המסלול שלך |
| `error.title` | Couldn't load your plan. | לא הצלחנו לטעון את המסלול. |
| `error.body` | Nothing was charged or changed. Try again in a moment. | שום דבר לא חויב ושום דבר לא השתנה. נסי שוב בעוד רגע. |
| `st.retry` | Retry | לנסות שוב |
| `tab.tasks` | Tasks | משימות |
| `rail.pages` | Pages | דפים |
| `tab.cal` | Calendar | לוח שנה |
| `tab.more` | More | עוד |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `cycle.label [aria-label]` | Billing period | תקופת חיוב |
| `tab.label [aria-label]` | Main | ראשי |
| `choose.note` | This would open a secure checkout with Polar. You already have Max, so nothing changes today. | כאן ייפתח תשלום מאובטח דרך Polar. כבר יש לך Max, אז היום שום דבר לא משתנה. |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Page gaps `--tp-space-8` (TFV2-0284 SPEC).
- Tier cards `--tp-paper`, border `--tp-line-strong`, radius `--tp-radius-lg`, padding `--tp-space-5`; grid gap `--tp-space-4` (v3 tempo.css).
- Tier name `--tp-font-serif` `--tp-text-xl`; description `--tp-text-sm` `--tp-ink-muted`.
- Price in `.tp-num` (LTR), `--tp-font-mono` digits (TFV2-0282).
- "Your plan" badge `--tp-done-wash` / `--tp-done`. Early-access banner done tone.
- Choose buttons secondary (`--tp-line-control`). No accent on this screen in v3.
- Segmented `--tp-sunken` / `--tp-accent-wash`. Offline banner `--tp-caution-wash`.

### Interactions, keyboard and screen reader
- Load: `billing.getMine` and `billing.listTiers` (TFV2-0284 STEPS 3).
- Choose: `billing.checkout({ tier, interval })`. Polar on web; opens in the same tab (v3 header).
- Never store or print card numbers (TFV2-0284 DO_NOT). Never hide a tier. Never hard-code a price: prices come from config (TFV2-0284 DO_NOT).
- Cycle switch is a radiogroup (`aria-label` "Billing period"); arrow keys swap in RTL.
- Each tier card is labelled by its name (`aria-labelledby`). Price changes on cycle switch are announced through the card text, not colour.
- Hebrew: RTL. Prices, minutes and the 3 / 1 / 1 numbers stay LTR in `.tp-num`.

### Motion
- Button press 120 ms. Cycle switch swaps prices instantly or with an opacity fade (≤ 180 ms). Max 250 ms (TFV2-0284 SPEC).
- Reduced motion: all instant.

### Layout at 390 px and 1280 px
- **390:** tier cards stack one per row (TFV2-0282 "stacks on phone"). Cycle switch full width. All four cards stay visible (TFV2-0284 TESTS).
- **1280:** rail + page (not narrow). Tier grid fills the page: cards have a 220 px minimum (`--tp-space-20` × 2.75), so four fit in one row (v3 tempo.css).
- Playwright checks both widths in EN and HE (TFV2-0284 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0284 | Billing screen | MVP | OPEN: price values |
| TFV2-0282 | TierCard | MVP | OPEN: price values |
| TFV2-0283 | BillingNotice | MVP | |

### OPEN
- OPEN billing-1: What are the prices? The ticket says UNKNOWN and forbids hard-coding. v3 and PRD F-110 show Trial $1 for 3 weeks, Basic $10, Pro $20, Max $40, yearly = 10 × monthly. (TFV2-0284 OPEN; TFV2-0282 OPEN; conflict 2)
- OPEN billing-2: The ticket route is `/settings/billing`, but `(tempo)/billing/page.tsx` exists on integration and APP-FLOW lists `/billing`. Move it, or redirect the old route? (TFV2-0284 SCOPE vs APP-FLOW; v3 "MOVED")
- OPEN billing-3: "Before any charge" says you can cancel from this page in one step, and v3 lists `billing.cancel`, but there is no cancel button in v3 and the ticket does not wire it. Where is the cancel control and what does it say? (v3 header vs TFV2-0284 STEPS 3)
- OPEN billing-4: The banner copy covers only early access. What does it say for a trial or paid person (for example the trial end date)? (TFV2-0283)
- OPEN billing-5: What happens when an early-access Max person presses "Choose Basic"? v3 only shows a demo toast. (v3 dictionary "choose.note")
- OPEN billing-6: Loading: APP-FLOW says the price shows "—" until loaded; the ticket and v3 use a skeleton. Which? (APP-FLOW states table vs TFV2-0284)
- OPEN billing-7: What shows if Polar checkout cannot open? The backend reports UNKNOWN and gives no copy. (TFV2-0262 errors)
- OPEN billing-8: The Trial card has no choose button in v3 ("For new accounts only."). Confirm. (v3 markup)
