# Templates — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| MVP | app | app | status | no | no | `mobile: (tempo)/templates.tsx` | TFV2-0332 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- The same tokens via NativeWind (names match `tokens.json`). A 390 px frame, the mobile tab bar, and a floating capture button (44 px+).
- The mobile top bar carries the logo and the mascot status (28 px + word). Sheets are glass with a solid fallback and slide up in 240 ms.
- In-app motion rules apply (≤ 250 ms). Onboarding may use marketing scenes.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/mobile-templates.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 1 · **Route:** `apps/mobile/app/(tempo)/templates.tsx` (exists on integration) · **Layout:** mobile shell (MobileTopBar; v3 says `MobileTabs`) · **v3 file:** `docs/design/v3/screens/mobile/templates.html`
**Built by:** TFV2-0332 (screen) · TFV2-0319 (TabBar + TouchRow), TFV2-0321 (i18n + RTL) · backend: none in the pack (uses existing `templates` functions)

### Purpose
A person sees ready-made page templates and makes a new page from one with a single tap.

### Who sees it and when
- A signed-in person on the phone app. v3 flow 1: opened from the More sheet.
- The ticket does not say how it is reached. The tab bar in TFV2-0319 has four tabs and no More (see OPEN).

### Components
- **MobileTopBar** (components.md §2.17; shared component): back chevron, title "Templates", avatar link to Settings (v3).
- **PageHeader** (components.md §2.1; shared component): title "Templates" and a one-line subtitle (v3).
- **Ask-the-coach card + Button, primary** (v3 flow 1): "Ask the coach for a template". The one accent action on the screen.
- **SearchInput** (components.md §2.4; shared component): label "Search templates" (v3).
- **Segmented filter** (components.md §2.4; shared component): All, Built-in, Yours (v3 flow 2).
- **Section** headers with a count: Built-in, Yours (v3).
- **Template card** (v3 flow 3–5): name, Badge ("Built-in" with a lock, or who made it and when), short description, what it adds, and a "Use" button.
- **Badge** (components.md §2.1; shared component): "Built-in", "Made with the coach", "Made by you".
- **UndoToast** (DESIGN §9; shared component): after Use, "New page made from …" with Undo for 5 minutes (v3 flow 5).
- **StateLoading / StateEmpty / StateError / StateOffline** (components.md §2.18; StateOffline is TFV2-0123).
- **TabBar** (TFV2-0319): only if this screen shows the tab bar (see OPEN).

### States
| State | What shows | Source |
|---|---|---|
| default | Ask-the-coach card, search, filter, Built-in section (Daily page, Weekly page, Project page, Plain note), Yours section. | TFV2-0332 TESTS; v3 flow 1–5 |
| loading | Skeleton rows, screen-reader text "Loading templates". | TFV2-0332 SPEC; v3 flow 6 |
| empty | "No templates yet." The built-ins still show (v3 says the empty case means none of your own). | TFV2-0332 SPEC + TESTS; v3 flow 6 |
| error | "Couldn't load your templates. Your data is safe." + Try again. | TFV2-0332 SPEC; v3 flow 6 |
| offline | Banner "You're offline." Content stays. v3: built-ins still work; new pages save later. | TFV2-0332 SPEC + TESTS; v3 flow 6 |
| success | No separate screen. After Use, the Undo toast shows for 5 minutes. | v3 flow 5 |
| disabled | Not named by the ticket. OPEN: is Use disabled while offline? | — |
| filtered-to-nothing | Search or filter matches nothing: "No templates match that. Try a shorter word, or ask the coach." | v3 file (no-match line) |
| undo | Toast with Undo and Dismiss; Undo removes the new page. | v3 flow 5; v3 `@actions` |

### Visible strings (EN / HE)

### From the ticket (TFV2-0332) — these win where the v3 file differs
| EN | HE |
|---|---|
| Templates | תבניות |
| No templates yet. | אין תבניות עדיין. |
| Couldn't load your templates. Your data is safe. | לא הצלחנו לטעון את התבניות שלך. הנתונים שלך בטוחים. |
| You're offline. | אין חיבור. |

### Full string table from `docs/design/v3/screens/mobile/templates.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דלגי לתוכן |
| `top.title` | Templates | תבניות |
| `offline.title` | You're offline. | אין חיבור כרגע. |
| `offline.body` | Changes save when you're back. | השינויים יישמרו כשהחיבור יחזור. |
| `page.title` | Templates | תבניות |
| `page.sub` | Ready-made pages, so you don't start from blank. | דפים מוכנים, כדי שלא תצטרכי להתחיל מדף ריק. |
| `ask.title` | Need a page that isn't here? | צריכה דף שאין כאן? |
| `ask.body` | Tell the coach what the page is for, in your own words. She drafts it and shows you a preview. Nothing is saved until you say yes. | ספרי למאמן בשביל מה הדף, במילים שלך. המאמן ינסח אותו ויראה לך תצוגה מקדימה. שום דבר לא נשמר עד שתאשרי. |
| `ask.btn` | Ask the coach for a template | לבקש תבנית מהמאמן |
| `search.label` | Search templates | חיפוש תבניות |
| `filter.all` | All | הכול |
| `filter.builtin` | Built-in | מובנות |
| `filter.mine` | Yours | שלך |
| `load.label` | Loading templates | טוענים תבניות |
| `err.title` | Couldn't load your templates. | לא הצלחנו לטעון את התבניות שלך. |
| `state.safe` | Your data is safe. | הנתונים שלך בטוחים. |
| `err.body` | This is on our side, not yours. | זה אצלנו, לא אצלך. |
| `state.retry` | Try again | לנסות שוב |
| `empty.title` | No templates of your own yet. | עוד אין לך תבניות משלך. |
| `empty.body` | That's completely fine. The built-in ones are always here, and the coach can make one with you whenever a page keeps repeating. | זה לגמרי בסדר. התבניות המובנות תמיד כאן, והמאמן יכול ליצור איתך תבנית בכל פעם שדף חוזר על עצמו. |
| `empty.builtin` | Show the built-in templates | להציג את התבניות המובנות |
| `g.builtin` | Built-in | מובנות |
| `t.daily` | Daily page | דף יומי |
| `badge.builtin` | Built-in | מובנית |
| `t.daily.d` | Today's page: next up, tasks, time blocks and an energy check-in. | הדף של היום: הדבר הבא, משימות, בלוקים של זמן ובדיקת אנרגיה. |
| `use` | Use | להשתמש |
| `t.weekly` | Weekly page | דף שבועי |
| `t.weekly.d` | The week at a glance, three things that matter, and a short look back on Sunday. | השבוע במבט אחד, שלושה דברים שחשובים, ומבט קצר אחורה ביום ראשון. |
| `t.project` | Project page | דף פרויקט |
| `t.project.d` | Why it matters, the next small step, open tasks and notes, all on one page. | למה זה חשוב, הצעד הקטן הבא, משימות פתוחות ופתקים, הכול בדף אחד. |
| `t.note` | Plain note | פתק פשוט |
| `t.note.d` | A blank page with a title. For anything that doesn't fit elsewhere. | דף ריק עם כותרת. לכל מה שלא מתאים למקום אחר. |
| `g.mine` | Yours | שלך |
| `t.moving` | Moving day checklist | רשימת יום המעבר |
| `badge.coach` | Made with the coach | נוצרה עם המאמן |
| `t.moving.w` | Sun 11 Oct | א׳ 11 באוק׳ |
| `t.moving.d` | Before the van, on the day, and the first night in the new flat. | לפני המשאית, ביום עצמו, והלילה הראשון בדירה החדשה. |
| `t.moving.a1` | A checklist for each part of the day | רשימה לכל חלק של היום |
| `t.moving.a2` | Who to call: Dana, the van, the building | למי להתקשר: דנה, המשאית, הבניין |
| `t.talk` | Talk prep | הכנה להרצאה |
| `badge.you` | Made by you | נוצרה על ידך |
| `t.talk.w` | Thu 8 Oct | ה׳ 8 באוק׳ |
| `t.talk.d` | The one point, three slides, and a calm-down list for the hour before. | הנקודה האחת, שלושה שקפים, ורשימת הרגעה לשעה שלפני. |
| `t.talk.a1` | Outline with three parts | מתווה עם שלושה חלקים |
| `t.talk.a2` | A short checklist for the day | רשימה קצרה ליום עצמו |
| `search.none` | No templates match that. Try a shorter word, or ask the coach. | אין תבניות שמתאימות. אפשר לנסות מילה קצרה יותר, או לבקש מהמאמן. |
| `tab.today` | Today | היום |
| `tab.tasks` | Tasks | משימות |
| `tab.coach` | Coach | מאמן |
| `tab.notes` | Notes | פתקים |
| `tab.more` | More | עוד |
| `more.title` | More | עוד |
| `more.journal` | Journal | יומן |
| `more.habits` | Habits | הרגלים |
| `more.calendar` | Calendar | לוח שנה |
| `more.routines` | Routines | שגרות |
| `more.templates` | Templates | תבניות |
| `more.settings` | Settings | הגדרות |
| `top.back [aria-label]` | Back | חזרה |
| `top.avatar [aria-label]` | Settings for Maya Ronen | הגדרות של מאיה רונן |
| `search.ph [placeholder]` | Search templates | חיפוש תבניות |
| `filter.label [aria-label]` | Show | הצגה |
| `tab.label [aria-label]` | Main | ראשי |
| `more.close [aria-label]` | Close | סגירה |
| `made` | New page made from | נוצר דף חדש מהתבנית |
| `made.sub` | You can undo for | אפשר לבטל עוד |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `toast.sub` | You can undo for | אפשר לבטל עוד |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Ground `--tp-ground`; cards `--tp-paper`, radius `--tp-radius-lg`, shadow `--tp-shadow-card`.
- Text `--tp-ink`; descriptions and dates `--tp-ink-muted`; section counts `--tp-ink-subtle`.
- Primary button `--tp-accent` with `--tp-on-accent`. "Use" buttons are secondary: `--tp-line-control` outline.
- Badge "Built-in" on `--tp-accent-wash`. Offline banner `--tp-caution-wash` with `--tp-caution`.
- Top bar and tab bar glass `--tp-glass-solid`, height `--tp-topbar-h` / `--tp-tabbar-h` (TFV2-0319).
- Toast glass `--tp-glass`, `--tp-glass-edge`, blur `--tp-glass-blur`, shadow `--tp-shadow-float`.
- Spacing `--tp-space-*`; touch target `--tp-touch` (44 px); focus ring `--tp-accent`, `--tp-focus-w` / `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- Load: `templates.list` (real args: `scope` = all / starter / mine). The v3 name `templates.list({ filter, search })` does not match the backend (see OPEN).
- Use: `templates.applyToNote({ templateId })` makes a new page. Undo within 5 minutes removes it (v3 says `pages.remove`; the existing file header says `notes.remove`).
- Ask the coach: goes to `/coach?ask=template`. Nothing is saved until accepted (v3).
- Filter: each option is `role="radio"`; arrow keys move; RTL swaps arrow direction (DESIGN §10).
- Search has a visible or screen-reader label. Each "Use" button names its template for screen readers (v3 uses the template name).
- Toast region is `aria-live="polite"`. The badge carries a word, never colour alone.
- Hebrew: `I18nManager.forceRTL` from the locale (TFV2-0321). Back chevron flips. Dates in `tp-num`.

### Motion
- Allowed: button press (120 ms), toast rises (240 ms, `--tp-ease-out`), toast exit 160 ms `--tp-ease-in`. Max 250 ms (TFV2-0332 NUMBERS; DESIGN §7).
- Reduced motion: all instant; skeletons do not shimmer.

### Layout at 390 px and 1280 px
- **390:** single column. Top bar, header, coach card (full-width button), search, filter, then sections of cards. Content keeps room for the tab bar (tab bar + 64). No sideways scroll.
- **1280:** this is a native Expo screen. The ticket still asks for runs at 390 and 1280 (TESTS) and lists 768/1024/1280. TFV2-0319 says the tab bar is not rendered at 768 and up. What the screen looks like at 1280 is not defined (see OPEN).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0332 | Mobile Templates screen | Gen 1 | |
| TFV2-0319 | MobileTabBar + TouchRow + `(tabs)` layout | Gen 1 | four tabs, no More |
| TFV2-0321 | Mobile i18n EN/HE + RTL baseline | Gen 1 | |

### OPEN
- OPEN templates-1: How does a person reach Templates? v3 opens it from a "More" sheet on a five-tab bar, but TFV2-0319 has four tabs and no More. Does this screen show the tab bar at all? (TFV2-0319 vs v3 flow 1)
- OPEN templates-2: The v3 actions `templates.list({ filter, search })` and `templates.apply` do not exist. The backend has `templates.list({ scope })` and `templates.applyToNote`. Confirm the design follows the real names, and that search runs on the phone. (v3 header vs `convex/templates.ts`)
- OPEN templates-3: v3 shows "Made with the coach" / "Made by you" and a date on your own templates. The existing file says templates do not record who made them. Keep the badge, or drop it? (v3 flow 4 vs existing code header)
- OPEN templates-4: Undo removes the new page with `pages.remove` (v3) or `notes.remove` (code). Which is right? (v3 `@actions`)
- OPEN templates-5: Ticket copy is shorter than v3 copy. Offline is "You're offline." only (v3 adds "Changes save when you're back."); empty is "No templates yet." (v3: "No templates of your own yet." with a "Show the built-in templates" next step). Which wins on screen? (TFV2-0332 SPEC vs v3)
- OPEN templates-6: The ticket gives no copy for the subtitle, the coach card, search, filter, badges, "Use", the toast and the no-match line. Use the v3 copy and its Hebrew? (TFV2-0332 SPEC)
- OPEN templates-7: Built-in template names and descriptions come from the backend in English only (existing code header). How do they show in Hebrew? (existing code header; v3 has Hebrew names)
- OPEN templates-8: Is "Use" disabled when offline, or does the new page save later as v3 says? (v3 flow 6; no ticket rule)
- OPEN templates-9: What should this native screen look like at 768–1280 (Expo web run)? (TFV2-0332 SPEC breakpoints; TFV2-0319)
