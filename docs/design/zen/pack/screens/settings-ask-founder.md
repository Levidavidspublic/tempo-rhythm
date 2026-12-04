# Ask the founder — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/ask-founder` | TFV2-0291 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Plain settings sections on paper. A dyslexia-mode switch and text size S / M / L appear in Preferences.
- Preferences also gets a theme row ("Look": Ukiyo-e / Sumi-e) once Amit picks the ship theme (OPEN, RULES H9).
- Memory items show their tags, which can be edited here; tags are never shown in chat.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/settings-ask-founder.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/ask-founder` (`apps/web/app/(tempo)/ask-founder/page.tsx`, exists on integration) · **Layout:** TempoShell + PageLayout `--narrow` · **v3 file:** `docs/design/v3/screens/web/ask-founder.html`
**Built by:** TFV2-0291 (screen) · TFV2-0268 (backend) · shared components named in the SPEC: SettingsSection (TFV2-0306), Form (TFV2-0111), Field, Textarea (TFV2-0114), Radio (TFV2-0118), FormErrorSummary (no ticket), Notice (TFV2-0092), StatusPanel (TFV2-0056)

### Purpose
A person sends a message to Amit, with only their name and email attached.

### Who sees it and when
- A signed-in person who opens "Ask the founder" from the Settings group in the rail (APP-FLOW route table: `/ask-founder`).
- Also linked from Plan and billing ("A question about money?") and Trial ending ("Questions first?") (v3 billing, v3 trial-end).

### Components
- **TempoShell** (TFV2-0021) + **PageLayout `--narrow`** (TFV2-0086) + **PageHeader** (TFV2-0088): "Ask the founder" and "Amit builds Tempo and reads every message himself…".
- **SettingsSection** (TFV2-0306): "Your message", holds the form.
- **Form** (TFV2-0111) with **FormErrorSummary** (components.md §2.8) at the top.
- **Field / TextInput** (TFV2-0113): "Subject", `dir="auto"`, max 120 characters.
- **Textarea** (TFV2-0114): "Message", `dir="auto"`.
- **Radio** (TFV2-0118): "How soon does this matter?" Low / Medium / High, each with a plain hint.
- **Notice, info** (TFV2-0092): "What gets sent": the message, name and email (shown), nothing from pages, tasks or chats.
- **Button, primary** (TFV2-0032): "Send to Amit". The one accent action.
- **StatusPanel** (TFV2-0056), tone done: "Sent. Thank you, {name}." + body + "Write another" + "Back to Today".
- **StateLoading / StateError / StateOffline** (TFV2-0121 / 0122 / 0123).

### States
| State | What shows | Source |
|---|---|---|
| default | Form with three fields, the "What gets sent" notice, "Send to Amit". | TFV2-0291 SPEC; v3 |
| loading | Skeleton; label "Loading". Shown while `profiles.getMine` loads. | TFV2-0291 SPEC; v3 |
| empty | n/a: the form always shows. v3 shows the skeleton for `?state=empty`. | v3 header |
| error | "Couldn't send your message." + "Your words are still here. Try again in a moment." + Retry. | TFV2-0291 SPEC; v3 |
| field-errors | Summary at top, focused ("Two things need a look before sending"). Error under Subject and under Message. | TFV2-0291 SPEC + TESTS |
| offline | Banner + "You can write now. Your message is sent when you reconnect." Form stays. Send shows toast "You're offline. Your message will send when you're back." | TFV2-0291 SPEC + TESTS; v3 |
| success (sent) | StatusPanel with a copy of the subject, "Write another", "Back to Today". | TFV2-0291 SPEC + TESTS; v3 flow 5 |
| disabled | Not named by the ticket. Send while sending is OPEN. | — |

### Visible strings (EN / HE)

### From the ticket (TFV2-0291) — these win where the v3 file differs
| EN | HE |
|---|---|
| Ask the founder | לשאול את המייסד |
| Amit builds Tempo and reads every message himself. | עמית בונה את Tempo וקורא כל הודעה בעצמו. |
| Subject | נושא |
| Message | הודעה |
| How soon does this matter? | כמה מהר זה חשוב? |
| Low | נמוך |
| Medium | בינוני |
| High | גבוה |
| What gets sent | מה נשלח |
| Send to Amit | לשלוח לעמית |
| Sent. Thank you, Maya. | נשלח. תודה, מאיה. |

### Full string table from `docs/design/v3/screens/web/ask-founder.html` (the ticket cites it as the string source)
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
| `af.title` | Ask the founder | לשאול את המייסד |
| `af.sub` | Amit builds Tempo and reads every message himself. Questions, ideas, something that feels off: all welcome. | עמית בונה את Tempo וקורא כל הודעה בעצמו. שאלות, רעיונות, משהו שמרגיש לא בסדר: הכול מתקבל בברכה. |
| `off.title` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי. |
| `off.body` | You can write now. Your message is sent when you reconnect. | אפשר לכתוב עכשיו. ההודעה תישלח כשהחיבור יחזור. |
| `msg.title` | Your message | ההודעה שלך |
| `f.subj` | Subject | נושא |
| `f.subj.help` | A few words is plenty, like "Voice call cut out". | כמה מילים מספיקות, כמו ״השיחה הקולית נקטעה״. |
| `f.subj.err` | Add a few words so Amit knows what it's about. | הוסיפי כמה מילים כדי שעמית יבין על מה מדובר. |
| `f.body` | Message | הודעה |
| `f.body.help` | Write it however it comes out. Hebrew or English both work. | כתבי איך שזה יוצא. אפשר בעברית או באנגלית. |
| `f.body.err` | Write your message here. One line is fine. | כתבי כאן את ההודעה. גם שורה אחת מספיקה. |
| `f.pri` | How soon does this matter? | כמה מהר זה חשוב? |
| `p.low` | Low | נמוך |
| `p.low.h` | An idea or a thought. Whenever there's time. | רעיון או מחשבה. מתי שיש זמן. |
| `p.med` | Medium | בינוני |
| `p.med.h` | Something is in the way, but I can work around it. | משהו מפריע, אבל אני מסתדרת. |
| `p.high` | High | גבוה |
| `p.high.h` | I can't use Tempo, or something about money or my data is wrong. | אני לא יכולה להשתמש ב־Tempo, או שמשהו בתשלום או במידע שלי לא תקין. |
| `pn.title` | What gets sent | מה נשלח |
| `pn.body1` | Your message, plus your name and email so Amit can reply: | ההודעה שלך, יחד עם השם והאימייל שלך כדי שעמית יוכל לענות: |
| `pn.body2` | Nothing from your pages, tasks or chats is attached. | שום דבר מהדפים, מהמשימות או מהשיחות שלך לא מצורף. |
| `send` | Send to Amit | לשלוח לעמית |
| `sent.title` | Sent. Thank you, Maya. | נשלח. תודה, מאיה. |
| `sent.body` | Amit will read it himself. If he replies, you'll see it in Notifications and in your email. | עמית יקרא את זה בעצמו. אם הוא יענה, תראי את זה בהתראות ובמייל. |
| `sent.again` | Write another | לכתוב עוד הודעה |
| `sent.today` | Back to Today | חזרה להיום |
| `loading` | Loading | טוען |
| `error.title` | Couldn't send your message. | לא הצלחנו לשלוח את ההודעה. |
| `error.body` | Your words are still here. Try again in a moment. | המילים שלך עדיין כאן. נסי שוב בעוד רגע. |
| `st.retry` | Retry | לנסות שוב |
| `tab.tasks` | Tasks | משימות |
| `rail.pages` | Pages | דפים |
| `tab.cal` | Calendar | לוח שנה |
| `tab.more` | More | עוד |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `tab.label [aria-label]` | Main | ראשי |
| `err.one` | One thing needs a look before sending | דבר אחד צריך מבט לפני השליחה |
| `err.two` | Two things need a look before sending | שני דברים צריכים מבט לפני השליחה |
| `offline.wait` | You're offline. Your message will send when you're back. | אין חיבור כרגע. ההודעה תישלח כשתחזרי. |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Card `--tp-paper`, `--tp-line`, `--tp-radius-lg`, padding `--tp-space-5`.
- Inputs `--tp-line-control`; field errors `--tp-danger`; summary `--tp-danger-wash` with `--tp-danger` edge.
- Info notice `--tp-info-wash` / `--tp-info`; the email inside it in `.tp-num` LTR.
- Primary `--tp-accent` / `--tp-on-accent`, `--tp-radius-md`.
- StatusPanel done tone `--tp-done-wash` / `--tp-done`; title `--tp-text-xl`, body `--tp-ink-muted` (TFV2-0056).
- Offline banner `--tp-caution-wash`. Focus ring `--tp-accent`, `--tp-focus-w`, `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- Load: `profiles.getMine` for name and email (TFV2-0291 STEPS 3).
- Send: `askFounder.submit({ subject, body, priority })`. Not optimistic (v3 header). Backend rejects blank subject, blank body, bad priority; subject ≤ 120 chars (TFV2-0268).
- Attach nothing from pages, tasks or chats. Do not email from the UI (TFV2-0291 DO_NOT).
- Failed submit: focus to the summary; links jump to fields; errors tied with `aria-describedby`, fields get `aria-invalid`.
- Tab order: Subject → Message → priority radios → Send to Amit.
- After sending, focus moves to the sent panel title. "Write another" clears the form and returns focus to Subject.
- Hebrew: RTL. Subject and message `dir="auto"`. Email stays LTR.

### Motion
- Button press 120 ms. Summary and sent panel appear with opacity (`--tp-dur-base` 180 ms). Toast 240 ms in, 160 ms out. Max 250 ms (TFV2-0291 SPEC).
- Reduced motion: all instant.

### Layout at 390 px and 1280 px
- **390:** one column, `--tp-space-4` gutter, fields full width, Send full width. Tab bar at the bottom.
- **1280:** rail + narrow page.
- Playwright checks both widths in EN and HE (TFV2-0291 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0291 | Ask founder screen | MVP | |
| TFV2-0268 | askFounder.submit + queue (backend) | MVP | |

### OPEN
- OPEN ask-founder-1: The sent title is "Sent. Thank you, Maya." in the ticket. Should it use the person's call-me name from `profiles.getMine`? (TFV2-0291 SPEC)
- OPEN ask-founder-2: On a send failure, v3 replaces the form with the error block, yet says "Your words are still here." Should the form stay on screen with an alert instead? (v3 markup vs TFV2-0291 SPEC)
- OPEN ask-founder-3: While offline, does a waiting message survive a reload or a closed tab? (TFV2-0291 SPEC "send waits")
- OPEN ask-founder-4: Is "Send to Amit" disabled while sending? The ticket does not say. (TFV2-0291 SPEC)
- OPEN ask-founder-5: FormErrorSummary has no build ticket. Who builds it? (TFV2-0291 STEPS 2)
- OPEN ask-founder-6: The sent panel promises replies "in Notifications and in your email". No ticket in Depends builds founder replies. Keep that line? (v3 sent body)
