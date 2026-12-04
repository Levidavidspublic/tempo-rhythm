# About — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | marketing | marketing | scenes | no | yes | `web: (marketing)/about` | TFV2-0304 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Marketing surface: full motion per DESIGN › Motion (blur-in load, fade in and out on scroll, scenes in view), watercolour washes, torn edges and pointer depth.
- Until launch, the public landing IS the coming-soon page, identical to `reference/A-ukiyo-e-glass.html` (see `public-coming-soon.md`).
- **Header and footer (all public pages):** copy them exactly from `example-pricing.html`: the logo plus "Tempo Flow"; Pricing · About · Contact · עברית · "Beta tester? Sign in" in a glass pill header; the footer with the logo line, the crisis line and Pricing · About · Contact · Privacy · Terms · עברית. The 2 Nov header strings (brand "Tempo", "What it is", "Sign in", the EN/עב pill) are replaced.
- **Depth:** match the example pages section for section: at least 3 planes per section and 6 in the hero (see `DEPTH-KIT.md`). A flat hero on a plain gradient fails.

**Screen-specific:**

- Build it to match `example-about.html` exactly: hero with the resting metronome in a feathered glow, the keynote line, "Why it exists" with the coach proposal and undo cards beside it, five promise cards with ensō numerals on a torn-edge band, the calm "What Tempo is not" card, the closing band. The copy is the 2 Nov strings below.

## Polish checks (run the loops in `VERIFICATION-LOOPS.md`)

- [ ] Uses only `tokens.json` values; no new colours, sizes or fonts.
- [ ] EN and HE at 390 and 1280; Hebrew mirrored with logical properties; numbers, times and emails stay LTR.
- [ ] Every state from the original spec below is drawn.
- [ ] Contrast measured after filters: body ≥ 4.5, large text and controls ≥ 3.
- [ ] One main button; every state has a word; no banned words.
- [ ] Reduced motion: no running animations.
- [ ] Scenes start at 35% in view and play once; nothing loops a steady rhythm.

---

## Original spec (2 Nov 2026, from BACKLOG-v2) — purpose, components, states and exact strings

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/public-about.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/about` (`apps/web/app/(marketing)/about/page.tsx`, not on integration; `apps/web/app/about/page.tsx` exists) · **Layout:** Marketing (no app shell) · **v3 file:** `docs/design/v3/screens/web/about.html`
**Built by:** TFV2-0304 (screen) · TFV2-0293, TFV2-0294, TFV2-0300 (components) · no backend (static) · shared component: LanguageSwitch (TFV2-0301)

### Purpose
The About page says why Tempo exists, makes five promises, and ends with one action: Ask to join.

### Who sees it and when
- Anyone who follows "About" from the landing header (TFV2-0293 copy; v3 landing).
- Whether `/about` is public for signed-out visitors is not settled: APP-FLOW §1 does not list it. See OPEN.

### Components
- **SiteHeader** (TFV2-0293) and **SiteFooter** (TFV2-0300): same as the landing page (v3 flow 1).
- **LanguageSwitch** (TFV2-0301): in header and footer.
- **Hero** (TFV2-0294): eyebrow "About Tempo", title "A calm place for a busy brain", lede (who it is for; a coach, not a therapist) (v3).
- **"Why it exists"** section: three short paragraphs (v3 flow 2).
- **"What we promise"**: five Cards (TFV2-0034): "Calm by default", "You decide", "Everything can be undone", "Prices you can always see", "Your words stay yours". Each has a one-line body (TFV2-0304 SPEC; v3).
- **"What Tempo is not"** section: not therapy; what happens in a crisis (v3 flow 4).
- **Button, primary** (TFV2-0032): "Ask to join" at the end.
- **StateOffline** (TFV2-0123): banner when offline.

### States
| State | What shows | Source |
|---|---|---|
| default | Header, hero, why, five promise cards, what Tempo is not, Ask to join, footer. | TFV2-0304 SPEC; v3 |
| loading | n/a: nothing is fetched; the default page shows. | v3 header |
| empty | n/a: the default page shows. | v3 header |
| error | n/a: the default page shows. | v3 header |
| offline | Banner "You're offline." + "This page still works. Asking to join needs a connection." | TFV2-0304 SPEC; v3 |
| success | n/a: "Ask to join" is a link to `/sign-up`. | v3 header |
| disabled | n/a: no control is disabled. | TFV2-0304 SPEC |
| Hebrew | `?lang=he`: RTL and Hebrew copy. | TFV2-0304 TESTS |

### Visible strings (EN / HE)

### From the ticket (TFV2-0304) — these win where the v3 file differs
| EN | HE |
|---|---|
| Calm by default | רגוע כברירת מחדל |
| You decide | אתה מחליט |
| Everything can be undone | הכול אפשר לבטל |
| Prices you can always see | מחירים שתמיד גלויים |
| Your words stay yours | המילים שלך נשארות שלך |

### Full string table from `docs/design/v3/screens/web/about.html` (the ticket cites it as the string source)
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
| `hero.eyebrow` | About Tempo | אודות Tempo |
| `hero.title` | A calm place for a busy brain | מקום רגוע למוח עסוק |
| `hero.lede` | Tempo is an executive function aid for adults with ADHD, autism or learning disabilities. It is a coach, not a therapist or counselor. | Tempo הוא כלי עזר לתפקודים ניהוליים למבוגרים עם ADHD, אוטיזם או לקויות למידה. הוא מאמן, לא מטפל ולא יועץ. |
| `why.title` | Why it exists | למה הוא קיים |
| `why.p1` | Most planners are made for brains that already start, switch and remember on their own. When that is the hard part, a long list just becomes one more thing to feel bad about. | רוב המתכננים בנויים למוחות שכבר מתחילים, עוברים בין דברים וזוכרים לבד. כשזה החלק הקשה, רשימה ארוכה הופכת לעוד דבר להרגיש רע בגללו. |
| `why.p2` | Tempo started as a tool its maker needed for his own brain. It keeps your notes and plans as simple pages, and adds a coach that remembers, paces you, and nudges you in your own words. | Tempo התחיל ככלי שהיוצר שלו היה צריך בשביל המוח שלו. הוא שומר את הפתקים והתוכניות כדפים פשוטים, ומוסיף מאמן שזוכר, קובע קצב ומזכיר במילים שלך. |
| `why.p3` | The coach can also change the app itself: add a task, fill a template, or build a new one. It never does this without showing you first. | המאמן יכול גם לשנות את האפליקציה עצמה: להוסיף משימה, למלא תבנית או לבנות חדשה. הוא אף פעם לא עושה את זה בלי להראות לך קודם. |
| `pr.title` | What we promise | מה אנחנו מבטיחים |
| `p1.t` | Calm by default | רגוע כברירת מחדל |
| `p1.b` | No streaks, no badges, no red numbers. One next step at a time. | בלי רצפים, בלי תגים, בלי מספרים אדומים. צעד אחד בכל פעם. |
| `p2.t` | You decide | את/ה מחליטים |
| `p2.b` | The coach suggests. You accept, edit or reject. Nothing changes behind your back. | המאמן מציע. מאשרים, עורכים או דוחים. שום דבר לא משתנה מאחורי הגב. |
| `p3.t` | Everything can be undone | אפשר לבטל הכול |
| `p3.b` | Every change shows an Undo for 5 minutes. | כל שינוי מציג אפשרות ביטול למשך 5 דקות. |
| `p4.t` | Prices you can always see | מחירים שתמיד רואים |
| `p4.b` | No hidden plans. We remind you before a trial ends. | אין מסלולים נסתרים. נזכיר לפני שתקופת הניסיון נגמרת. |
| `p5.t` | Your words stay yours | המילים שלך נשארות שלך |
| `p5.b` | See everything Tempo remembers, forget any of it, and export it all as Markdown. | רואים כל מה ש-Tempo זוכר, מוחקים כל דבר, ומייצאים הכול כ-Markdown. |
| `not.title` | What Tempo is not | מה Tempo לא |
| `not.p1` | Tempo is not therapy and does not treat any condition. If you go three nights without sleep, or things feel like a crisis, Tempo stops coaching and shows real places to get help where you live. | Tempo הוא לא טיפול ולא מטפל באף מצב. אם עברו שלושה לילות בלי שינה, או שמרגיש כמו משבר, Tempo מפסיק לאמן ומראה מקומות אמיתיים לקבל עזרה במקום שבו את/ה גרים. |
| `cta.join` | Ask to join | בקשה להצטרף |
| `foot.terms` | Terms | תנאים |
| `foot.privacy` | Privacy | פרטיות |
| `foot.contact` | Contact | יצירת קשר |
| `foot.changelog` | What's new | מה חדש |
| `foot.small` | Tempo Flow. A coach, not a therapist. | Tempo Flow. מאמן, לא מטפל. |
| `nav.label [aria-label]` | Main | ראשי |
| `lang.label [aria-label]` | Language | שפה |
| `foot.label [aria-label]` | Footer | כותרת תחתונה |

### Design tokens used
- Ground `--tp-ground`. Header solid `--tp-ground`, `--tp-line` bottom border.
- Hero title `--tp-font-serif` `--tp-text-4xl` (`--tp-text-3xl` under 768); lede `--tp-text-lg` `--tp-ink-muted`.
- Section headings `--tp-font-serif`. Body text width `--tp-measure`, `--tp-leading-body`.
- Promise cards `--tp-paper`, border `--tp-line`, `--tp-radius-lg`, padding `--tp-space-4` (v3 `.tp-card`). Grid gap `--tp-space-4`.
- Sections: padding `--tp-space-12`, `--tp-line` top border, gap `--tp-space-6` (v3 page CSS).
- Primary `--tp-accent` / `--tp-on-accent`, `--tp-radius-md`.
- Offline banner `--tp-caution-wash`. Focus ring `--tp-accent`, `--tp-focus-w`, `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- No data calls (v3 header).
- "Ask to join" → `/sign-up`. Language → `?lang=he|en`.
- Skip link to `#main`. One `<h1>`. The five promises are a list so a screen reader announces "list, 5 items".
- No invented founding stories; no copied wording (TFV2-0304 DO_NOT).
- Hebrew: RTL, logical properties.

### Motion
- Button press 120 ms. Cards do not animate unless they are links. Max 250 ms.
- Reduced motion: all instant.

### Layout at 390 px and 1280 px
- **390:** container gutter `--tp-space-4`. Header shows brand, "Sign in" and the language switch. Promise cards stack.
- **1280:** container max 1120 px (`--tp-space-20` × 14). Promise cards in a grid, each at least 280 px (`--tp-space-20` × 3.5), so three per row (v3 page CSS).
- Playwright checks EN and HE at both widths: 5 promise cards and "Ask to join" render; Hebrew flips RTL (TFV2-0304 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0304 | About screen | MVP | OPEN: body typeface |
| TFV2-0293 | SiteHeader | MVP | OPEN: body typeface |
| TFV2-0294 | Hero | MVP | OPEN: body/display typeface |
| TFV2-0300 | SiteFooter | MVP | |

### OPEN
- OPEN about-1: Which body (and display) typeface? DESIGN §12 records Source Sans 3, but the tickets mark it UNKNOWN. (TFV2-0304 OPEN; conflict 5)
- OPEN about-2: `apps/web/app/about/page.tsx` already serves `/about` on integration. The ticket asks for `(marketing)/about/page.tsx`. Both cannot exist. Which stays? (TFV2-0304 SCOPE vs repo)
- OPEN about-3: Should signed-out visitors reach `/about`? APP-FLOW's public list does not include it, and the existing page says the public-route list is an open owner decision. (APP-FLOW §1; repo comment)
- OPEN about-4: The ticket GOAL names only "why" and five promises. v3 adds "What Tempo is not", which describes crisis behaviour ("three nights without sleep"). Keep it, and does it match the real crisis feature? (TFV2-0304 GOAL vs v3)
- OPEN about-5: v3 uses plain Cards for the promises; the ticket names no component. Confirm Card (TFV2-0034). (v3 markup)
