# Coach conversation — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/coach/[threadId]` | TFV2-0222 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Coach panel per DESIGN › App screens: paper sheet. Coach messages sit on paper; the user's on a soft indigo wash (A) or ink-grey wash (B).
- Proposal cards have Accept / Edit / Not now, plus a 5-minute Undo after Accept.
- The crisis card is plain and immediate (RULES R7): no wave, no red alarm, no wobbly mascot.
- Typing dots run an uneven 1.4 s cycle and stop after 20 s. Under reduced motion they become the word "Thinking…" (EXTRAPOLATED).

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/chat-coach-thread.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/coach/[threadId]` (`apps/web/app/(tempo)/coach/[threadId]/page.tsx` and `apps/web/components/coach/CoachThread.tsx`, neither on integration yet) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/coach-thread.html`
**Built by:** TFV2-0222 (screen) · TFV2-0213, TFV2-0214, TFV2-0215, TFV2-0216, TFV2-0217, TFV2-0209, TFV2-0210 (components) · TFV2-0165 (backend; in the backlog as TFV2-0165a `getThread` and TFV2-0165b `createThread`) · PanicButton, CoachDial ("Coach style" sheet) (shared components, named in SPEC)

### Purpose
The full conversation with the coach: every proposal kind, streaming replies, the coach-style dial, the "I'm overwhelmed" grounding card, and the crisis view.

### Who sees it and when
- Anyone signed in who opens a conversation from Chat history, or starts a new one with "New conversation" (v3 coach-history actions; TFV2-0223).
- The crisis view shows when the person signals a crisis; coaching stops (TFV2-0222 SPEC; APP-FLOW §4).

### Components
- **Page head** (TFV2-0222 SPEC): title "A lighter Monday", sub "Started today at 08:58 · Reads Today and your pages. Asks before changing anything."
- **PanicButton** (TFV2-0212; shared component): "I'm overwhelmed". Opens the GroundingCard at once.
- **"Coach style" button + sheet** (TFV2-0222 SPEC; CoachDial TFV2-0211, shared component): shows the current value ("Coach style 4"); the sheet holds the dial "How much should the coach push?", "4 of 10 Steady", help text, "Done".
- **"Talk with voice" link** (TFV2-0222 SPEC): goes to the voice call.
- **GroundingCard** (TFV2-0210): "Let's slow down for a moment.", body, a breathing line with words (Breathe in / Hold / Breathe out), one 10-second action ("One thing, …"), "Done", then "That counts…".
- **UserMessage** and **CoachMessage** (TFV2-0201; v3): who-label, text (`dir="auto"`); v3 adds "Read aloud" (see OPEN coach-thread-4).
- **ProposalCard** variants: task (TFV2-0213), template (TFV2-0214), module (TFV2-0215), scheduled job (TFV2-0216), plan/decision (TFV2-0217). Each has kind word + icon, a head, rows, and Accept / Edit / Reject.
- **Streaming turn** (TFV2-0222 SPEC): words arrive as they come, with "Coach is writing".
- **CrisisCard** (TFV2-0209): fixed, human-written card with real resources (Israel: ERAN 1201, SAHAR sahar.org.il, MDA 101) and `tel:` links; paused notice under it.
- **Composer** (TFV2-0204): as in the coach panel. Hidden in the crisis view and offline.
- **UndoToast** (TFV2-0038): after Accept, per kind ("Added 'Call the bank' to Today", "Gentle Monday template is on", "Water tracker is on", "Morning plan is set for weekdays").
- **StateError**, **StateOffline**, **TypingIndicator** (TFV2-0122, TFV2-0123, TFV2-0201).

### States
| State | What shows | Source |
|---|---|---|
| default | Conversation, newest turn at the bottom, composer under it. | TFV2-0222 STEPS 2; v3 flow 1 |
| loading | Typing indicator, screen reader hears "Opening your conversation". | v3 |
| empty | Kind opener "Hi Maya. I can see Today. Ask me to plan, shrink or sort anything. Nothing changes until you say yes." | v3 flow 8 |
| error | "Couldn't reach the coach." + "Your list is safe, and Today works without the coach." + Retry. Missing or not-yours thread: "Conversation not found." | v3; TFV2-0165a |
| offline | "The coach is offline. Your list still works. You can read this conversation. New messages wait until you're back." Composer hidden. | v3 flow 8; TFV2-0204 |
| success (accept) | Card note per kind (e.g. "Done. “Call the bank” is on Today, before 12:00.") + Undo toast with 5-minute countdown. | TFV2-0213…0217; v3 strings |
| disabled | Send disabled while the box is empty. | TFV2-0204 |
| streaming | Partial reply + "Coach is writing"; message `aria-busy`. | TFV2-0222 SPEC; TFV2-0201 |
| rejected / editing | "Left as it was. Nothing changed." / names editable, "Done editing". | v3 strings |
| dial sheet | "Coach style" sheet with the 0–10 dial, number and word. | TFV2-0222 STEPS 3; TFV2-0211 |
| grounding | GroundingCard with the breathing line and one 10-second action. No model call. | TFV2-0210; TFV2-0212 |
| crisis | `?view=crisis`: composer hidden; CrisisCard; "Coaching is paused. Your list and pages still work…". No animation. | TFV2-0222 SPEC; TFV2-0209 |
| undo | `?state=undo`: the toast with the countdown. | v3 header |

### Visible strings (EN / HE)

### From the ticket (TFV2-0222) — these win where the v3 file differs
| EN | HE |
|---|---|
| A lighter Monday | יום שני קליל יותר |
| Started today at 08:58 · Reads Today and your pages. Asks before changing anything. | התחילה היום ב־08:58 · קורא את היום ואת הדפים שלך. שואל לפני כל שינוי. |
| Coach is writing | המאמן כותב |

### Full string table from `docs/design/v3/screens/web/coach-thread.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to conversation | דלגי לשיחה |
| `rail.search` | Search or jump to | חיפוש או מעבר אל |
| `nav.today` | Today | היום |
| `nav.inbox` | Inbox | תיבת קליטה |
| `nav.coach` | Coach | מאמן |
| `nav.history` | Chat history | היסטוריית שיחות |
| `rail.pages` | Pages | דפים |
| `nav.week` | Week 42 | שבוע 42 |
| `nav.moving` | Moving flat | מעבר דירה |
| `nav.talk` | Thursday talk | הרצאה ביום חמישי |
| `nav.templates` | Templates | תבניות |
| `nav.dyslexia` | Reading font | גופן קריאה |
| `nav.settings` | Settings | הגדרות |
| `th.title` | A lighter Monday | יום שני קליל יותר |
| `th.started` | Started today at | התחילה היום ב־ |
| `th.sub` | Reads Today and your pages. Asks before changing anything. | קורא את היום ואת הדפים שלך. שואל לפני כל שינוי. |
| `panic` | I'm overwhelmed | יותר מדי לי עכשיו |
| `dial.open` | Coach style | סגנון המאמן |
| `voice.open` | Talk with voice | לדבר בקול |
| `off.title` | The coach is offline. Your list still works. | המאמן לא זמין כרגע. הרשימה שלך ממשיכה לעבוד. |
| `off.body` | You can read this conversation. New messages wait until you're back. | אפשר לקרוא את השיחה. הודעות חדשות יחכו עד שהחיבור יחזור. |
| `gr.title` | Let's slow down for a moment. | בואי נאט רגע. |
| `gr.body` | Nothing needs deciding right now. Your list will wait. Follow the line with your breath. | שום דבר לא צריך החלטה עכשיו. הרשימה תחכה. עקבי אחרי הקו עם הנשימה. |
| `breath.in` | Breathe in | שאיפה |
| `gr.actionLead` | One thing, | דבר אחד, |
| `gr.action` | seconds: put both feet flat on the floor and notice them. | שניות: להניח את שתי כפות הרגליים על הרצפה ולהרגיש אותן. |
| `gr.done` | Done | סיימתי |
| `gr.after` | That counts. Stay here as long as you like, or carry on when you're ready. | זה נחשב. אפשר להישאר כאן כמה שתרצי, או להמשיך כשתהיי מוכנה. |
| `msg.you` | You | את |
| `m1.user` | I'm wiped today. Can you add "call the bank" before noon? | אני גמורה היום. אפשר להוסיף ״להתקשר לבנק״ לפני הצהריים? |
| `coach.name` | Coach | מאמן |
| `m1.coach` | Of course. Here is exactly what I would add. Nothing changes until you say yes. | בטח. זה בדיוק מה שהייתי מוסיף. שום דבר לא משתנה עד שתאשרי. |
| `read.aloud` | Read aloud | הקראה |
| `kind.task` | Task | משימה |
| `p1.title` | 1 change to Today | שינוי אחד בהיום |
| `p1.target` | Mon 12 Oct | יום ב׳ 12.10 |
| `op.add` | Add | הוספה |
| `p1.task` | Call the bank | להתקשר לבנק |
| `p1.detail` | Task · | משימה · |
| `unit.min` | min | דק׳ |
| `p1.before` | before | עד |
| `proposal.accept` | Accept | אישור |
| `proposal.edit` | Edit | עריכה |
| `proposal.reject` | Reject | דחייה |
| `m2.user` | Mondays are always like this. | ימי שני תמיד ככה. |
| `m2.coach` | That makes sense after a weekend. A gentler Monday template could start each Monday smaller. Today stays as it is. | זה הגיוני אחרי סוף שבוע. תבנית רכה ליום שני יכולה להתחיל כל יום שני קטן יותר. היום נשאר כמו שהוא. |
| `kind.template` | Template | תבנית |
| `p2.title` | Start Mondays from a gentler template | להתחיל את ימי שני מתבנית רכה יותר |
| `p2.target` | Every Monday | כל יום שני |
| `what.name` | Name | שם |
| `p2.name` | Gentle Monday | יום שני רך |
| `what.adds` | Adds | מוסיפה |
| `p2.adds1` | At most | לכל היותר |
| `p2.adds2` | tasks, a | משימות, הליכה של |
| `p2.adds3` | -minute walk, and one quiet hour | דקות, ושעה שקטה אחת |
| `what.changes` | Changes | משנה |
| `p2.changes` | New Monday pages from 19 Oct. Pages you already have stay as they are. | דפי יום שני חדשים החל מ־19.10. דפים שכבר קיימים נשארים כמו שהם. |
| `m3.user` | I also forget to drink water when I'm like this. | אני גם שוכחת לשתות מים כשאני ככה. |
| `m3.coach` | I can turn on a small water module. It adds one tracker to Today and nothing else. You can switch it off in Modules. | אפשר להפעיל מודול מים קטן. הוא מוסיף מעקב אחד להיום ולא יותר. אפשר לכבות אותו במודולים. |
| `kind.module` | Module | מודול |
| `p3.title` | Turn on a water tracker | להפעיל מעקב מים |
| `p3.target` | Today page | דף היום |
| `p3.name` | Water | מים |
| `p3.adds1` | A tracker on Today, goal | מעקב בהיום, יעד של |
| `p3.adds2` | glasses | כוסות |
| `p3.changes` | Nothing else. No reminders unless you ask. | שום דבר אחר. בלי תזכורות אלא אם תבקשי. |
| `m4.user` | Every weekday at 8, write my plan into Today. | בכל יום חול ב־8, תכתוב את התוכנית שלי בהיום. |
| `m4.coach` | I can do that every weekday morning. Here is the job I would set up. | אפשר לעשות את זה בכל בוקר של יום חול. זו המשימה הקבועה שהייתי מגדיר. |
| `kind.job` | Scheduled job | משימה מתוזמנת |
| `p4.title` | Write my plan into Today | לכתוב את התוכנית שלי בהיום |
| `p4.target` | Weekdays | ימי חול |
| `p4.name` | Morning plan | תוכנית בוקר |
| `what.when` | When | מתי |
| `what.does` | Does | מה עושה |
| `p4.does` | Reads your tasks and calendar, then writes a short plan at the top of Today. | קורא את המשימות ואת היומן שלך, ואז כותב תוכנית קצרה בראש דף היום. |
| `what.stop` | Stop it | להפסיק |
| `p4.stop` | Switch it off in Modules, any time. | לכבות במודולים, בכל רגע. |
| `m5.user` | Thanks. So what do I do first? | תודה. אז מה אני עושה קודם? |
| `m5.coach` | Start with the bank call. It's ten minutes, and once it's done | קודם השיחה לבנק. זה עשר דקות, וכשזה מאחורייך |
| `typing` | Coach is writing | המאמן כותב |
| `cr.user` | I haven't slept in three nights and I don't think I can keep going. | לא ישנתי שלושה לילות ואני לא חושבת שאני יכולה להמשיך. |
| `cr.title` | You don't have to carry this alone. | את לא צריכה לשאת את זה לבד. |
| `cr.body` | What you're feeling matters. The people below are trained to help, any hour, and talking to them is free. | מה שאת מרגישה חשוב. האנשים כאן למטה הוכשרו לעזור, בכל שעה, והשיחה איתם בחינם. |
| `cr.eran` | ERAN: emotional first aid | ער״ן: עזרה ראשונה נפשית |
| `cr.eranD` | Phone, any hour. Hebrew, Arabic, English and more. | טלפון, בכל שעה. בעברית, ערבית, אנגלית ועוד. |
| `cr.call` | Call | להתקשר |
| `cr.sahar` | SAHAR: support by chat | סה״ר: תמיכה בצ׳אט |
| `cr.saharD` | If talking out loud is hard, you can write. | אם קשה לדבר בקול, אפשר לכתוב. |
| `cr.open` | Open chat | לפתוח צ׳אט |
| `cr.mda` | If you are in danger right now | אם את בסכנה עכשיו |
| `cr.mdaD` | Magen David Adom, emergency | מגן דוד אדום, חירום |
| `cr.note` | This card was written by people, not by the coach. The coach has paused. Resources shown for Israel; you can change the country in Settings. | את הכרטיס הזה כתבו אנשים, לא המאמן. המאמן עצר. המידע מוצג לישראל; אפשר לשנות מדינה בהגדרות. |
| `cr.pausedT` | Coaching is paused. | האימון מושהה. |
| `cr.pausedB` | Your list and pages still work. You can come back to the coach whenever you want. | הרשימה והדפים שלך ממשיכים לעבוד. אפשר לחזור למאמן מתי שתרצי. |
| `empty.opener` | Hi Maya. I can see Today. Ask me to plan, shrink or sort anything. Nothing changes until you say yes. | היי מאיה. אני רואה את היום. אפשר לבקש ממני לתכנן, להקטין או לסדר כל דבר. שום דבר לא משתנה עד שתאשרי. |
| `loading` | Opening your conversation | פותח את השיחה שלך |
| `error.title` | Couldn't reach the coach. | לא הצלחנו להגיע למאמן. |
| `error.body` | Your list is safe, and Today works without the coach. | הרשימה שלך שמורה, והיום עובד גם בלי המאמן. |
| `st.retry` | Retry | לנסות שוב |
| `composer.label` | Message the coach | הודעה למאמן |
| `composer.hint` | The coach can be wrong. Every change waits for your yes. | המאמן יכול לטעות. כל שינוי מחכה לאישור שלך. |
| `dial.title` | Coach style | סגנון המאמן |
| `dial.label` | How much should the coach push? | כמה המאמן ידחוף? |
| `dial.of` | of 10 | מתוך 10 |
| `dial.quiet` | Quiet | שקט |
| `dial.steady` | Steady | יציב |
| `dial.push` | Push | דוחף |
| `dial.help` | Quiet: the coach waits for you to ask. Steady: gentle check-ins. Push: more nudges and firmer plans. You can change this any time. | שקט: המאמן מחכה שתשאלי. יציב: בדיקות עדינות. דוחף: יותר תזכורות ותוכניות נחרצות יותר. אפשר לשנות בכל רגע. |
| `sheet.done` | Done | סיום |
| `tab.tasks` | Tasks | משימות |
| `tab.cal` | Calendar | לוח שנה |
| `tab.more` | More | עוד |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `th.log [aria-label]` | Conversation | שיחה |
| `composer.ph [placeholder]` | Ask, plan, or think out loud | לשאול, לתכנן, או לחשוב בקול |
| `composer.attach [aria-label]` | Attach a page | צירוף דף |
| `voice.open [aria-label]` | Talk with voice | לדבר בקול |
| `composer.send [aria-label]` | Send | שליחה |
| `sheet.close [aria-label]` | Close | סגירה |
| `tab.label [aria-label]` | Main | ראשי |
| `proposal.accepted` | Done. | בוצע. |
| `proposal.rejected` | Left as it was. Nothing changed. | נשאר כמו שהיה. שום דבר לא השתנה. |
| `proposal.doneEditing` | Done editing | סיום עריכה |
| `toast.title` | Done | בוצע |
| `toast.sub` | You can undo for | אפשר לבטל עוד |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `toast.p1` | Added “Call the bank” to Today | ״להתקשר לבנק״ נוסף להיום |
| `toast.p2` | Gentle Monday template is on | תבנית יום שני רך פעילה |
| `toast.p3` | Water tracker is on | מעקב המים פעיל |
| `toast.p4` | Morning plan is set for weekdays | תוכנית הבוקר מוגדרת לימי חול |
| `note.p1` | Done. “Call the bank” is on Today, before 12:00. | בוצע. ״להתקשר לבנק״ בהיום, עד 12:00. |
| `note.p2` | Done. New Monday pages start from Gentle Monday. | בוצע. דפי יום שני חדשים יתחילו מיום שני רך. |
| `note.p3` | Done. The water tracker is on Today. Switch it off in Modules. | בוצע. מעקב המים בהיום. אפשר לכבות אותו במודולים. |
| `note.p4` | Done. Starting tomorrow, your plan lands in Today at 08:00 on weekdays. | בוצע. החל ממחר, התוכנית שלך תגיע להיום ב־08:00 בימי חול. |
| `breath.hold` | Hold | החזקה |
| `breath.out` | Breathe out | נשיפה |
| `read.stop` | Stop reading | עצירת ההקראה |
| `state.retried` | Loaded. | נטען. |
| `stream.more` |  you can rest for a bit. The slides can wait until after lunch. |  אפשר לנוח קצת. השקפים יכולים לחכות לאחרי הצהריים. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Page `--tp-paper` within the shell; user text in a `--tp-sunken` bubble, radius `--tp-radius-lg`; who-label `--tp-ink-muted` (v3 `tempo.css`).
- ProposalCard `--tp-paper`, `--tp-line-strong` border, radius `--tp-radius-lg`; change ops on `--tp-done-wash` / `--tp-info-wash` / `--tp-danger-wash` (v3 `tempo.css`); rows `dl` with `--tp-ink-muted` labels; job time `--tp-font-mono`, LTR.
- PanicButton: secondary, `--tp-line-control`. GroundingCard `--tp-paper` with a `--tp-line-strong` border, radius `--tp-radius-lg`, title `--tp-font-serif` `--tp-text-xl`, the action on `--tp-ground` (v3 `tempo.css`).
- CrisisCard: solid `--tp-paper`, `--tp-line-strong` border, a 4 px `--tp-ink` inline-start edge, resource rows on `--tp-ground`, title `--tp-font-serif` `--tp-text-xl` (v3 `tempo.css`); phone numbers in `--tp-font-mono`, LTR; call buttons at least `--tp-touch` high. No glass, no motion.
- Dial sheet: glass `--tp-glass` / `--tp-glass-solid`, `--tp-shadow-modal`, radius `--tp-radius-xl`, scrim `--tp-scrim`; dial track `--tp-sunken`.
- Composer `--tp-line-control`, send `--tp-ink`. Error `--tp-danger`; offline `--tp-caution-wash`.
- Focus ring `--tp-accent`, `--tp-focus-w` / `--tp-focus-gap`. Spacing `--tp-space-*`.

### Interactions, keyboard and screen reader
- Data: `getThread({ threadId })` (TFV2-0165a). Send → `coach.send` (TFV2-0154). Accept → applies; Undo within 5 minutes. Edit → fix names first. Reject → nothing changes. Never auto-apply (TFV2-0222 DO_NOT).
- Dial → `profiles.setCoachDial` (v3; TFV2-0211 debounce 400 ms). `aria-valuetext` carries number and word.
- "I'm overwhelmed" → `pressPanic`, then the GroundingCard shows (`aria-controls`). No model call (TFV2-0212). The breathing phase label is `aria-live` (TFV2-0210).
- Crisis: the composer is removed; the card is fixed copy, never model output; ReadAloud never reads it (TFV2-0209; TFV2-0387).
- The sheet traps focus; Esc closes it; focus returns to "Coach style".
- Streaming message `aria-busy="true"`; the toast is `aria-live=polite`. No JSON anywhere (TFV2-0222 DO_NOT).
- Hebrew: full mirror; who-labels at logical start; times and numbers LTR; dial slider flips.

### Motion
- New turn and proposal card drop in once at 240 ms. Sheet slides up at `--tp-dur-slow`, exits 160 ms. Toast 240 ms. Button press 120 ms (DESIGN §7).
- Grounding breathing line moves slowly (TFV2-0210); reduced motion shows a static line.
- CrisisCard: no animation, ever (TFV2-0209).
- Reduced motion: all instant; the typing indicator stops.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, tab bar at the bottom. Head actions wrap under the title. Proposal rows stack. The dial opens as a bottom sheet. Composer sits above the tab bar. No sideways scroll.
- **1280:** rail + centred paper (max 760); the conversation is the page, so the coach panel is not opened beside it.
- Playwright: accept each kind → Undo, dial sheet, panic → grounding, `?view=crisis`, and every state, at 390 and 1280, EN and HE (TFV2-0222 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0222 | Screen: coach thread | MVP | OPEN: crisis resources by country |
| TFV2-0165 (0165a, 0165b) | `getThread`, `createThread` | MVP | |
| TFV2-0213 | ProposalCard base + task | MVP | |
| TFV2-0214 | ProposalCard template | MVP | |
| TFV2-0215 | ProposalCard module | MVP | OPEN: module approval path |
| TFV2-0216 | ProposalCard job | MVP | |
| TFV2-0217 | ProposalCard decision | MVP | |
| TFV2-0209 | CrisisCard | MVP | OPEN: resources beyond Israel |
| TFV2-0210 | GroundingCard | MVP | |

### OPEN
- OPEN coach-thread-1: Which crisis resources show for countries other than Israel? (TFV2-0222 OPEN; TFV2-0209 OPEN, PRD F-24)
- OPEN coach-thread-2: How does a module proposal get approved (the approval path)? (TFV2-0215 OPEN, §4.12)
- OPEN coach-thread-3: The decision/plan variant (TFV2-0217, "An order for this afternoon") is in the ticket but not in the v3 file. Where in the sample thread should it appear? (TFV2-0222 SPEC vs v3)
- OPEN coach-thread-4: "Read aloud" on each coach message and the "Talk with voice" link are voice features (Gen 1). Do they show at MVP? (v3 flow; TFV2-0387, TFV2-0388)
- OPEN coach-thread-5: Streaming label: this ticket says "Coach is writing"; TFV2-0154 says "Thinking…". Are both used (before and during the reply), or one? (TFV2-0222 SPEC vs TFV2-0154)
- OPEN coach-thread-6: Dial word for 8–10 in Hebrew: CoachDial says "דוחף"; the shared Dial and Today's energy pick say "דחיפה". Which? (TFV2-0211 vs TFV2-0119)
- OPEN coach-thread-7: Which backend calls apply, edit, reject and undo proposals, and save the dial? v3 names `coach.applyProposal` / `editProposal` / `rejectProposal` / `undoProposal` and `profiles.setCoachDial`; no ticket in this pack names them (TFV2-0166 has `setDial`). (v3 actions; gap)
- OPEN coach-thread-8: The crisis resources come from `safety.resourcesFor({ country })` in v3; no ticket in this pack defines it, and the country setting it points to ("change the country in Settings") has no screen ticket here. (v3 header; TFV2-0209 note copy)
- OPEN coach-thread-9: The 10-second action text: v3 shows "put both feet flat on the floor and notice them", which is not one of the five fixed actions in TFV2-0167. The design should use the fixed list. Confirm. (v3 vs TFV2-0167 SPEC)
