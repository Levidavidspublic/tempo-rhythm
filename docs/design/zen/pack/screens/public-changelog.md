# Changelog — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | marketing | marketing | scenes | no | yes | `web: (marketing)/changelog` | TFV2-0305 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Marketing surface: full motion per DESIGN › Motion (blur-in load, fade in and out on scroll, scenes in view), watercolour washes, torn edges and pointer depth.
- Until launch, the public landing IS the coming-soon page, identical to `reference/A-ukiyo-e-glass.html` (see `public-coming-soon.md`).
- **Header and footer (all public pages):** copy them exactly from `example-pricing.html`: the logo plus "Tempo Flow"; Pricing · About · Contact · עברית · "Beta tester? Sign in" in a glass pill header; the footer with the logo line, the crisis line and Pricing · About · Contact · Privacy · Terms · עברית. The 2 Nov header strings (brand "Tempo", "What it is", "Sign in", the EN/עב pill) are replaced.
- **Depth:** match the example pages section for section: at least 3 planes per section and 6 in the hero (see `DEPTH-KIT.md`). A flat hero on a plain gradient fails.

**Screen-specific:**

- Use the same marketing chrome, hero recipe and depth as `example-about.html`; each release is a glass card on a wash, with tags as chips. The copy is the 2 Nov strings below.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/public-changelog.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/changelog` (`apps/web/app/(marketing)/changelog/page.tsx`, not on integration; `apps/web/app/changelog/page.tsx` exists) · **Layout:** Marketing (no app shell) · **v3 file:** `docs/design/v3/screens/web/changelog.html`
**Built by:** TFV2-0305 (screen) · TFV2-0293, TFV2-0300, TFV2-0316 (components) · no backend (built at deploy) · shared component: LanguageSwitch (TFV2-0301)

### Purpose
A plain list of what changed in Tempo, newest first, each change marked New, Better or Fixed.

### Who sees it and when
- Anyone who follows "What's new" in the site footer (TFV2-0300 copy).
- Whether `/changelog` is public for signed-out visitors is not settled: APP-FLOW §1 does not list it. See OPEN.

### Components
- **SiteHeader** (TFV2-0293) and **SiteFooter** (TFV2-0300): same as the landing page.
- **LanguageSwitch** (TFV2-0301).
- **Hero** (TFV2-0294, used in v3): eyebrow "Changelog", title "What's new in Tempo", lede "Small, steady changes. Newest first."
- **ChangelogEntry** (TFV2-0316), one per release: "Version {n}", date, and a short list of changes. Each change has an icon and a word: New, Better or Fixed.
- **Closing block**: "Want to try it?" + primary "Ask to join" (v3 flow 5).
- **StateOffline** (TFV2-0123): banner when offline.

### States
| State | What shows | Source |
|---|---|---|
| default | Header, hero, entries newest first, Ask to join, footer. | TFV2-0305 GOAL + SPEC; v3 |
| loading | n/a: built at deploy; the default page shows. | TFV2-0305 SPEC |
| empty | n/a: the default page shows. What shows with zero entries is not stated. | TFV2-0305 SPEC |
| error | n/a: the default page shows. | TFV2-0305 SPEC |
| offline | Banner "You're offline. You're reading a saved copy." | TFV2-0305 SPEC; v3 |
| success | n/a: read-only page. | — |
| disabled | n/a: no controls besides links. | — |
| Hebrew | `?lang=he`: RTL and Hebrew labels. | TFV2-0305 TESTS |

### Visible strings (EN / HE)

### From the ticket (TFV2-0305) — these win where the v3 file differs
| EN | HE |
|---|---|
| Version | גרסה |
| New | חדש |
| Better | טוב יותר |
| Fixed | תוקן |

### Full string table from `docs/design/v3/screens/web/changelog.html` (the ticket cites it as the string source)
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
| `offline.body` | You're reading a saved copy. | את/ה קוראים עותק שמור. |
| `hero.eyebrow` | Changelog | יומן שינויים |
| `hero.title` | What's new in Tempo | מה חדש ב-Tempo |
| `hero.lede` | Small, steady changes. Newest first. | שינויים קטנים ויציבים. החדש ביותר ראשון. |
| `ver` | Version | גרסה |
| `d4` | 9 October 2026 | 9 באוקטובר 2026 |
| `k.new` | New | חדש |
| `c4a` | Live voice with the coach. Talk out loud, cut in any time, and read every reply as text. | שיחה קולית עם המאמן. מדברים בקול, קוטעים מתי שרוצים, וקוראים כל תשובה כטקסט. |
| `c4b` | Hold to talk, like a walkie-talkie, if you'd rather not keep the mic open. | לחיצה ארוכה כדי לדבר, כמו ווקי-טוקי, אם מעדיפים לא להשאיר את המיקרופון פתוח. |
| `k.fixed` | Fixed | תוקן |
| `c4c` | Hebrew times and dates no longer flip around in the middle of a sentence. | שעות ותאריכים בעברית כבר לא מתהפכים באמצע משפט. |
| `d3` | 28 September 2026 | 28 בספטמבר 2026 |
| `c3a` | "What Tempo remembers": see every memory, forget one, or export them all as Markdown. | ״מה Tempo זוכר״: רואים כל זיכרון, מוחקים אחד, או מייצאים הכול כ-Markdown. |
| `k.better` | Better | שיפור |
| `c3b` | The coach now asks before it builds a new template, and shows exactly what it will add. | המאמן שואל עכשיו לפני שהוא בונה תבנית חדשה, ומראה בדיוק מה יתווסף. |
| `d2` | 14 September 2026 | 14 בספטמבר 2026 |
| `c2a` | Full Hebrew, right to left, everywhere in the app. | עברית מלאה, מימין לשמאל, בכל האפליקציה. |
| `c2b` | Undo now lasts 5 minutes for every change the coach makes. | אפשר לבטל עכשיו במשך 5 דקות כל שינוי שהמאמן עושה. |
| `c2c` | The reading font setting now sticks after you sign in again. | הגדרת גופן הקריאה נשמרת עכשיו גם אחרי כניסה מחדש. |
| `d1` | 1 September 2026 | 1 בספטמבר 2026 |
| `c1a` | First preview: Markdown pages, a daily template, and a coach you can type to. | גרסת תצוגה ראשונה: דפי Markdown, תבנית יומית, ומאמן שאפשר לכתוב לו. |
| `c1b` | Sign in with an email link. No password. | כניסה עם קישור במייל. בלי סיסמה. |
| `foot.lede` | Want to try it? | רוצים לנסות? |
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
- Ground `--tp-ground`. Header solid, `--tp-line` border.
- Hero title `--tp-font-serif` `--tp-text-4xl` (`--tp-text-3xl` under 768).
- Version heading `--tp-font-serif`; date `--tp-ink-muted`, digits in `.tp-num`.
- Change marks are pill badges (`--tp-radius-pill`, `--tp-text-xs`), icon + word, never colour alone (TFV2-0305 DO_NOT). From v3: New = info tone (`--tp-info-wash` / `--tp-info`) + sparkle icon; Better = plain badge (`--tp-sunken` / `--tp-ink-muted`) + arrow icon; Fixed = done tone (`--tp-done-wash` / `--tp-done`) + check icon.
- Text width `--tp-measure`. Entry spacing `--tp-space-*`.
- Primary `--tp-accent` / `--tp-on-accent`. Offline banner `--tp-caution-wash`.

### Interactions, keyboard and screen reader
- No data calls. Entries are Markdown files read at build time (TFV2-0305 STEPS 2).
- "Ask to join" → `/sign-up`. Language → `?lang=he|en`.
- Each entry is a section with its version as a heading; changes are a list. The mark word is real text, so a screen reader reads "New: …".
- Plain language only. No ticket numbers or code words (TFV2-0305 DO_NOT).
- Hebrew: RTL. Version numbers and dates stay LTR.

### Motion
- Button press 120 ms. Nothing else animates. Max 250 ms.
- Reduced motion: all instant.

### Layout at 390 px and 1280 px
- **390:** container gutter `--tp-space-4`. Header shows brand, "Sign in" and the language switch. Entries one column; the mark sits before each change.
- **1280:** container max 1120 px; entries keep a reading width of `--tp-measure`.
- Playwright checks EN and HE at both widths: newest entry first, each change has a word and icon (TFV2-0305 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0305 | Changelog screen | MVP | |
| TFV2-0293 | SiteHeader | MVP | OPEN: body typeface |
| TFV2-0300 | SiteFooter | MVP | |
| TFV2-0316 | ChangelogEntry | MVP | |

### OPEN
- OPEN changelog-1: The ticket reads `content/changelog/*.md`, but that folder does not exist. The existing `apps/web/app/changelog/page.tsx` reads `lib/changelog.ts`. Which is the source, and are the v3 entries (0.1–0.4) real or demo text? (TFV2-0305 STEPS 2 vs repo)
- OPEN changelog-2: `apps/web/app/changelog/page.tsx` already serves `/changelog`. The ticket asks for `(marketing)/changelog/page.tsx`. Which stays? (TFV2-0305 SCOPE vs repo)
- OPEN changelog-3: Should signed-out visitors reach `/changelog`? APP-FLOW's public list does not include it. (APP-FLOW §1; repo comment)
- OPEN changelog-4: How is each entry written in Hebrew: a second file per language, or both languages in one file? (TFV2-0305 SPEC)
- OPEN changelog-5: Which body typeface? (TFV2-0293 OPEN; conflict 5)
- OPEN changelog-6: The Hero is used in v3 but is not in Depends (TFV2-0294). Confirm it is used here. (v3 markup vs TFV2-0305 DEPENDS)
