# Tempo Flow — Ukiyo-e Calm (design system, draft 4, 8 Nov 2026)

## White and indigo · 27 December 2026

Use white and indigo blue by day and night, inspired by Japanese wave and waterfall prints. Use original artwork only. No cream, parchment, orange or terracotta. Pair every state with words or a mark. Reserve red for danger. Text needs 4.5:1 contrast, large text and meaningful marks 3:1.

The values in `apps/web/app/globals.css` supersede all earlier colour directions and variants below. Use `--tp-*` names. Run `bun scripts/sync-colours.ts --write` to refresh mirrors.

The desk uses sunken, the sheet ground, and cards and floating surfaces paper. Shadows use day ink. Use ink or muted ink for small text on the accent wash. The mark is indigo on white.

Drawing pigments only, the same by day and night. Never place small text on them.

- `--tp-foam` · `#FFFFFF`
- `--tp-mist` · `#DCEAF5`
- `--tp-water` · `#5C97CC`
- `--tp-wave` · `#2F6CAB`
- `--tp-indigo` · `#1F4E8C`
- `--tp-deep` · `#163A6B`

| Token | Day | Night |
| --- | --- | --- |
| `--tp-ground` | `#F3F8FC` | `#0A182B` |
| `--tp-paper` | `#FFFFFF` | `#12263F` |
| `--tp-sunken` | `#E3EDF6` | `#071220` |
| `--tp-hover` | `#E8F1F9` | `#1A3352` |
| `--tp-ink` | `#10233F` | `#EAF3FB` |
| `--tp-ink-muted` | `#3F5877` | `#A9C3DD` |
| `--tp-ink-subtle` | `#4F6886` | `#93AEC9` |
| `--tp-line` | `#D3E0EC` | `#27436A` |
| `--tp-line-strong` | `#A9BFD5` | `#3F6190` |
| `--tp-line-control` | `#6481A0` | `#6F93BC` |
| `--tp-accent` | `#1F4E8C` | `#9CC8EE` |
| `--tp-on-accent` | `#FFFFFF` | `#0A182B` |
| `--tp-accent-wash` | `#DCEAF5` | `#1B3A5F` |
| `--tp-done` | `#2A6650` | `#8FD0B5` |
| `--tp-done-wash` | `#DFEFE9` | `#12362F` |
| `--tp-info` | `#2A5F96` | `#9CC8EE` |
| `--tp-info-wash` | `#DCEAF5` | `#1B3A5F` |
| `--tp-caution` | `#735200` | `#E3C56B` |
| `--tp-caution-wash` | `#F5EDD2` | `#33301A` |
| `--tp-danger` | `#A3262E` | `#F2A0A6` |
| `--tp-danger-wash` | `#F8E1E3` | `#3E1F2B` |
| `--tp-glass-solid` | `#FFFFFF` | `#12263F` |
| `--tp-input` | `#FFFFFF` | `#12263F` |
| `--tp-card` | `#FFFFFF` | `#12263F` |
| `--tp-floating` | `#FFFFFF` | `#12263F` |
| `--tp-edge-light` | `#FFFFFF` | `#3F6190` |
| `--tp-edge-dark` | `#A9BFD5` | `#071220` |
| `--tp-well` | `#E3EDF6` | `#071220` |
| `--tp-soft` | `#E8F1F9` | `#1A3352` |
| `--tp-seal` | `#1F4E8C` | `#9CC8EE` |
| `--tp-on-seal` | `#FFFFFF` | `#0A182B` |
| `--tp-sakura` | `#1F4E8C` | `#9CC8EE` |
| `--tp-sakura-chip` | `#DCEAF5` | `#1B3A5F` |
| `--tp-on-sakura-chip` | `#10233F` | `#EAF3FB` |
| `--tp-sakura-wash` | `#DCEAF5` | `#1B3A5F` |
| `--tp-wave-wash` | `#2F6CAB` | `#5C97CC` |
| `--tp-wave-light` | `#5C97CC` | `#27436A` |
| `--tp-wood` | `#DCEAF5` | `#DCEAF5` |
| `--tp-wood-dark` | `#5C97CC` | `#5C97CC` |
| `--tp-highlight` | `#FFFFFF` | `#FFFFFF` |
| `--tp-shade` | `#10233F` | `#10233F` |

One test for every choice: **what would Iroh do?** Patient, warm, a little funny, never rushed, never shaming. If a screen hurries the reader, it fails. The look is Edo-period calm: washi paper, sumi ink, wave indigo from ukiyo-e woodblock prints, cherry blossom as the one soft touch, and a small wooden metronome that shows how the user is doing.

Product: Tempo Flow, an executive-function coach and daily planner for adults with ADHD, autism or learning disabilities. A coach, not a therapist. English first, full Hebrew with right-to-left layout.

Markers: (EXTRAPOLATED) = Claude's own fill, not yet confirmed by Amit.

The day and night themes share one palette. Companion files: `RULES.md` (what may never break), `SCHEMA.md` with `tokens.json` and `screens.json`, and the reference pages in `reference/`.

## Visual theme and atmosphere

- Feeling: a quiet morning with tea. Lots of empty space (Japanese "ma"). One idea per screen.
- Surfaces: white ground, pale blue sheets and indigo text.
- Decoration lives only on marketing pages: watercolour washes, an ink-wash mountain band, a cherry-blossom branch entering from one top corner, a few drifting petals, and the **wave family** (`WAVES.md`): the layered overwhelm set (three waves, foam fingers, spray) only for the overwhelm moment, calm ripples under steady and resting, and low swell bands at the bottom of dark bands.
- App screens stay plain: paper, ink, one accent. No washes behind working content.
- **Layered 2.5D, premium (round 2, 8 Nov):** the page is built in depth planes, front to back: floating liquid-glass cards → the mascot in its ensō → a frosted glass disc → soft watercolour blobs → layered ink mountains. Planes move at different speeds while scrolling. This "2.5D + liquid glass" depth is what "3D" means for Tempo; there are no true 3D renders.
- **Watercolour and water-brush layer (round 4, both variants):** every section sits on soft watercolour washes made of a wide blurred wash plus a thin, darker pigment edge (the way real watercolour pools at its rim), placed at two depths. Each section heading has the same translucent water-brush swash behind it. The metronome section and the closing band have torn, brush-edged paper borders instead of straight lines. A faint paper-fibre texture covers the whole page. Variant A uses wave blue, sakura and indigo washes; Variant B uses diluted ink greys with one faint vermilion bloom.
- **Depth minimum (round 2, after Open Design came back flat):** every marketing section has at least 3 planes (ground, watercolour, content); every hero has at least 6 (ground, two watercolour depths, branch or petals, art stack, horizon). Copy the pieces from `tempo-kit-svg.html`; the example pages show the target. A hero on a plain gradient, or cards on plain paper, fails.
- **2.5D pointer depth:** with a mouse, the washes, hero art and closing metronome drift a few pixels against the pointer at different depths (12–34 px), easing over 0.9 s. Off for touch screens and reduced motion.
- References for mood, never copied: Hokusai's woodblock prints (public domain), Heritage Grove footer (motionsites.ai), Prestige UI's two-tone headlines, Brainrot's mascot-as-story, Instacook's pain-first copy, NotePlan's calm product shots.
- Iroh is a spirit, not a character: no likeness, no name, no quotes. The resting metronome holds a cup of tea, and that is the whole nod.

One indigo button per screen. Everything else is an outline or a text link.

## Typography

| Role | Latin | Hebrew | Notes |
|---|---|---|---|
| Headings | Newsreader 500 | Frank Ruhl Libre 500 | tracking −0.02em on display, 0 in Hebrew |
| Body and UI | Source Sans 3 400/600 | Assistant 400/600 | body 17 px, line height 1.6 |
| Times, numbers, codes | IBM Plex Mono | same | always left-to-right |
| Dyslexia mode | Atkinson Hyperlegible | Assistant + extra spacing | line height 1.8, letter spacing +0.035em, word spacing +0.12em |

- Scale (px): 13 · 15 · 17 · 20 · 26 · 32 · 42 · 56, marketing display up to 68. Floor is 13 px.
- Two-tone headline pattern: first sentence in ink, the rest in `--tp-ink-subtle` ("Find your rhythm. / Get things done. Don't burn out.").
- Eyebrow labels: IBM Plex Mono, 13 px, uppercase, 0.08em tracking, indigo. Hebrew drops uppercase and tracking.
- Measure: 68 characters max (60 in dyslexia mode).
- Never use "Asian-style" display fonts, brush-script fonts or decorative kanji.

## Spacing, layout and composition

- Spacing scale (4 px base): 4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48 · 64 · 80.
- Radius: 6 controls · 10 inputs · 14 cards · 20 sheets and the paper page · 999 pill buttons and chips.
- Shadows: warm and soft (`0 1px 2px rgba(27,25,22,.05), 0 4px 10px -8px rgba(27,25,22,.16)` for cards). No hard drop shadows.
- Marketing page: centred column, max 1200 px wide, 24 px side padding, sections 72 px apart, 4-card grids that wrap to one column at 390 px.
- App: rail 264 px + paper page max 760 px + coach panel 400 px (unchanged from v3). Glass only on floating chrome (top bar, palette, coach button, sheets, toasts), with a solid fallback.
- Breakpoints: 390 · 768 · 1024 · 1280. Nothing scrolls sideways at 390.

## Components and interaction states

- **Primary button:** pill, 48 px tall, indigo fill, `--tp-on-accent` label, 600 weight. Hover: 1 px lift. Press: 1 px down, 98% scale. Focus: 2 px indigo ring, 2 px gap.
- **Secondary button:** pill outline, 1.5 px ink border, transparent fill.
- **Text input:** 48 px, 10 px radius, `--tp-input` fill, 1.5 px `--tp-line-control` border, visible label above (never placeholder-only). Email fields stay left-to-right in Hebrew.
- **Chip:** 32 px pill. Selected = `--tp-sakura-chip` with `--tp-on-sakura-chip` text. Done = `--tp-done-wash` with `--tp-done` text and a check.
- **Card:** paper fill, 1 px `--tp-line` hairline, 14 px radius, soft shadow, 24 px padding.
- **Logo (8 Nov, Amit: "it needs to be like a T-shaped metronome"):** a indigo rounded square (7/32 radius) holding a white metronome. The metronome body is a trapezoid on a wide base, and the arm cut out of it is a capital T: the crossbar is the top of the arm and the stem runs down to a indigo pivot dot. The wordmark "Tempo Flow" follows in Newsreader 500. Use `assets/brand/logo-a.svg`. Sizes: 22 px in notifications, 30 px in headers, 48 px on the palette sheet; at 16 px and below the mark keeps its shape. Never rotate the T or swing the arm in the logo: the logo is always still.
- **Ensō frame:** one hand-drawn ink circle around the hero mascot. Once per page.
- **Marketing header and footer (every public page):** a sticky glass pill header with the logo plus "Tempo Flow" on one side, and Pricing · About · Contact · עברית · a dark "Beta tester? Sign in" pill on the other (the active page is underlined in deep sakura). The footer has the logo line, the crisis line, and Pricing · About · Contact · Privacy · Terms · עברית. These replace the 2 Nov header strings ("Tempo", "What it is", the EN/עב pill). The coming-soon page keeps its own approved header.
- **Waitlist form:** label "Your email", button "Join the waitlist", success line in moss: "You're on the list. We'll send one email when your spot opens."
- **Beta sign-in:** a quieter outline pill "Beta tester? Sign in" that sends a magic link. No passwords anywhere.
- **Liquid glass:** `background: var(--tp-glass); backdrop-filter: blur(18px) saturate(150%); border: 1px solid var(--tp-line); box-shadow: var(--tp-shadow-lift)`. A softer variant (blur 14 px, .66 fill) for pain cards and pills. Glass always sits over a watercolour blob so the blur shows. Falls back to solid paper `--tp-paper` with no backdrop-filter support or under `prefers-reduced-transparency`.
- **Floating hero cards:** 2–3 small glass cards around the mascot at different depths (a "Next up" card, a nudge in the user's own words, a time chip), bobbing slowly. They show the product, not decoration.
- **Product demo window:** a glass app window (three grey dots, mono address line, no fake status bar) with three tabs: 1 · Pour it out → 2 · Tempo finds the beat → 3 · Stay in rhythm. Auto-advances every 5.2 s until the user clicks a tab; never auto-advances under reduced motion. Rows enter with a short staggered rise.
- **Metronome story cards:** four cards, always the same height; the overwhelm card's wave sits inside the card at the bottom edge, never hanging below it. Each card plays its own short scene **when it scrolls into view** (35% visible), never on page load: steady settles, wobbly overflows under a rising wave, leaning sags, resting puts the kettle on (details in Motion).
- **Comparison table:** glass card, Tempo column headed in indigo with a light indigo tint down the column, short honest cells for competitors, a dated source line under the table ("checked 8 Nov 2026"). Scrolls sideways inside its own box on phones.
- **Honesty strip:** one glass band of short serif statements ("No streaks. No red “overdue”. No 47-step setup. No guilt.").
- **Mascot (the metronome):** water-blue `--tp-wood`, darker base `--tp-wood-dark`, ink outline 3 px, indigo weight, indigo pivot, sakura cheeks. States:
  - `steady`: small smile, arm at rest. On arrival (and once on hover) the arm swings and settles to rest in about 3 s — it never ticks on a loop. Means: in flow.
  - `wobbly`: arm tips over with a few big swings and stays tilted, body shakes 4 times, sweat drips 3 times, stress marks flash, then everything stops. Means: too much.
  - `leaning`: body tilts −5°, arm stopped at 24°, tired eyes, flat mouth. On arrival the arm sags slowly from upright into its lean (2.8 s, one tiny overshoot) and the body slumps 5 px. Means: running low. Never a failure.
  - `resting`: arm upright and still, closed happy eyes, tea cup with steam. On arrival the arm eases down to rest (3.4 s) and two wisps of steam rise from the cup twice, then stay. Means: on a break.
  - Files: `assets/tempo-metronome-<state>.svg`. Each SVG has a text label for screen readers.

## Motion and reduced motion

- App: nothing exceeds 250 ms. One animation per interaction. Only transform and opacity animate.
- Marketing page (EXTRAPOLATED): section reveals up to 600 ms, fade plus 8 px rise, ease `cubic-bezier(0.16, 1, 0.3, 1)`. Petals drift slowly (14–19 s per fall, at most 4 on screen).
- Scroll story: calm metronome → wave rises and the arm swings fast → wave settles, arm steady → sign up.
- Depth: scroll-driven parallax (`animation-timeline: scroll()`) moves the blobs, blossom branch and mountain planes at different speeds (30–150 px over the first 900 px). Sections fade and rise in as they enter view (`animation-timeline: view()`). Browsers without scroll timelines simply show everything still.
- Hover: cards tilt slightly in perspective (about 4–5°) and lift 4 px, 240 ms.
- Cartoon cues: the overwhelmed metronome drips sweat (three drops, staggered, 3 times then stops) and flashes stress marks a few times; the demo shows voice-note bars that run 4 times.
- Floating cards drift 9 px over 11–17 s.
- Sections enter with a soft 3D tilt (rotateX about 9°, 36 px rise) as they scroll into view.
- The closing metronome has no card: it sits in a feathered paper glow beside the text, larger, and fades in while zooming slightly closer (82% → 100%, blur 8 px → 0) as it scrolls into view. The hero art does the same once on load.
- **No looping rhythm (Amit, 8 Nov):** a steady repeating beat (the metronome ticking, pulsing bars) triggered Amit's hand. Nothing on the page may repeat a regular rhythm forever: metronome swings settle once, voice bars run 4 times, sweat drips 3 times. Only very slow, irregular drift (petals, floating cards) may loop.
- **Round 5 (8 Nov): motion and texture everywhere.**
  - Load: the header slides down, then hero lines blur in one after another (blur 10 px → 0, 90 ms apart).
  - Scroll: every section fades and un-blurs in as it enters, then fades and blurs out as it leaves the top. Cards and table rows arrive staggered. The hero fades back and drifts up as you scroll past it (first 640 px).
  - Keynote line under the hero: its words ink in one by one as it scrolls into view.
  - Buttons: a slow light sheen crosses once on hover.
  - Textured characters: every metronome has a paper-grain and slightly rough ink-edge filter; in Variant B the ink is rougher.
  - Textured headings: a faint woodblock mottle (low-frequency noise, max about 12% paper colour) with a 1 px rough edge. Checked: headline contrast stays 15:1. A fine high-frequency speckle was tried and rejected because it cut contrast to 5:1 and read as static.
  - Variant B dry-brush strokes run along the stroke (horizontal bristles); the round ensō uses a non-directional brush texture so it never looks striped.
- **Round 6 (8 Nov): scenes start in view, and the wave is a real event.**
  - Every metronome card, and the closing metronome, holds its first frame until it is 35% on screen (IntersectionObserver adds `tf-on`), then plays once. Nothing important happens off-screen.
  - Overwhelm set, in order (`WAVES.md`): the far swell rises (0 s) → the middle curl (0.25 s) → the big front wave (0.5 s), each 1.7 s with a small overshoot → crest lines draw (0.7–1.2 s) → foam fingers and spray pop one by one, 75 ms apart → speed lines draw. Then only the bottom water line drifts, unevenly, over 17 s.
  - Calm cards (steady, resting) draw three ripple lines once in view. The closing band has a low three-layer swell drifting at 19 s and 23 s, out of step.
  - Variant B uses the same wave shape in sumi ink (88% ink with the `tf-ink` brush edge, paper-white foam and dry-brush back line), so both themes tell the same story.
  - App note: these scenes are for marketing and onboarding. Inside the app the mascot changes state with a 240 ms cross-fade only (see "App screens").
- Under `prefers-reduced-motion: reduce`: every animation stops. The metronome shows a still pose, petals sit still, no parallax.
- No autoplay sound. No confetti, ever.

## App screens: how the brand carries into the product

The marketing pages are the loud version. The app is the quiet one: same paper, ink, type and mascot, almost no decoration, so the content does the work. Every rule here applies to all 82 screens in `screens.json`.

- **Shell (TempoShell):** washi ground; the rail (264 px) and the paper page (max 760 px) are plain; liquid glass is used only on floating chrome — top bar, command palette, coach button, sheets, toasts — always with the solid fallback. The top bar holds the logo (30 px), the page title and the mascot status (below).
- **Mascot as status, not decoration:** a 28 px metronome in the top bar and a larger one on Today show the user's current state — `steady` (in flow), `wobbly` (too much on the plate), `leaning` (low energy), `resting` (on a break). The state always has a word next to it ("Steady", "A lot today", "Running low", "On a break"). State changes cross-fade in 240 ms; the arm never swings inside the app. Which signal sets which state: see `SCHEMA.md` (EXTRAPOLATED).
- **Overwhelm mode:** when the coach or the user flags "too much", Today shows the wave once — a low, still wave band along the bottom of the Next up card, plus the wobbly mascot — and offers one action: "Make it smaller". The wave never appears anywhere else in the app.
- **Headings in the app:** Newsreader page titles may use the woodblock texture (`tf-text-a`, contrast verified at 15:1); section titles, body text, task rows and inputs are never textured. Variant B page titles use Shippori Mincho B1 with the same rule. (EXTRAPOLATED: keeps working text crisp.)
- **Watercolour in the app:** only on empty states, onboarding and the coming-soon/landing pages — never behind lists, the editor, the calendar or the coach thread.
- **Cards and rows:** paper cards with a hairline, 14 px radius; task rows 44 px minimum; one indigo (A) or vermilion (B) main button per screen.
- **Coach panel:** paper sheet, coach messages on paper, the user's messages on a soft indigo wash (A) or ink-grey wash (B), proposal cards with Accept / Edit / Not now and a 5-minute Undo. A crisis card never uses the wave, red alarms or the wobbly mascot: it is calm, plain and immediate.
- **Motion in the app:** ≤ 250 ms per interaction, transform and opacity only; page-to-page is a 180 ms fade with a 6 px rise (EXTRAPOLATED, the old brief left it open); sheets slide 240 ms; no looping indicators except the coach typing dots, which run at an uneven 1.4 s cycle and stop after 20 s (EXTRAPOLATED); under reduced motion the dots become the word "Thinking…".
- **Onboarding is the bridge:** it may use the marketing motion (the four metronome scenes, the wave once, watercolour) because it introduces the mascot; from the first Today screen on, app rules apply.

## Accessibility (ADHD- and dyslexia-friendly is a must)

- WCAG 2.2 AA: body text ≥ 4.5:1, large text and control outlines ≥ 3:1 (measured above).
- Touch targets 44 px minimum; buttons 48 px.
- Every icon has a text label. Colour is never the only signal.
- One decision per screen, one main button, short labels, plain words, one idea per line.
- Dyslexia mode and text size S / M / L, stored per user.
- Read-aloud works on every block of copy (Speechify-friendly: real text, no text baked into images).
- Visible focus ring that sticky chrome never hides. Every control reachable by keyboard.

## Hebrew and right-to-left

- `lang="he"` sets `dir="rtl"`. Use logical CSS properties only (`inline-start`, `inline-end`).
- Mirror: navigation order, the blossom branch (enters from top-left), arrows and chevrons, the coach panel side.
- Never mirror: numbers, times, email fields, the "Tempo Flow" wordmark and the metronome itself.
- Hebrew copy uses plural address (gender-neutral): "מצאו את הקצב", "הצטרפו לרשימת ההמתנה".
- User-written text uses `dir="auto"`.

## Copy voice

- Warm, direct, specific, never shaming. Name the moment of pain in the reader's own words, then show how it works in 3 steps (Instacook method).
- Never: "failed", "overdue", "streak lost", "must", "hustle", "crush it", "optimize".
- Prefer: small, gentle, steady, beat, rhythm, pause, next step.
- Nags use only the user's own words. No stock phrases, no emoji in the product.
- Health claims: "clinically backed" only once a clinical partner has signed off; never "clinically proven".
- Marketing rhythm (learned from T3 Code's site): short punchy headlines, one feature per section with a one-line punchline ("One brain dump in. One calm day out."), honest "no catch" lists ("No streaks. No guilt."), gentle self-mockery ("We tried the scoreboard apps. Our brains hated them."), and a closing line that names the enemy ("Your brain deserves better than another to-do list.").
- Never invent testimonials, quotes, user counts or press logos. Social proof goes in only once real beta users say it.
- Comparisons stay fair: say what competitors do well, date the check, and invite corrections.


## Historical variant B (retired)

Built 8 Nov at Amit's request ("a version with the red, black, and white palette… I want to see the brush strokes"). Same layout, copy and components as Variant A; only the skin changes.

- **Retired palette:** rice paper `#F4EFE6` (panels `#FAF7F0`, wash `#D8D1C5`, band `#ECE6DB`), sumi ink `#161412` (16.0:1), ink grey `#3A3632` (10.5:1), muted `#57524C` (6.8:1), subtle `#6A645D` (5.1:1), vermilion `#B3261E` (5.7:1 on paper; white on vermilion 6.5:1). No blue, no pink.
- **Brush strokes everywhere:** dry-brush ensō, a red sun disc with a soft bleeding edge, a sparse plum branch with vermilion blossoms, ink-wash mountains fading with distance, an ink brush wave, paper-fibre grain over the whole page. All are SVG with turbulence filters (`tf-dry`, `tf-ink`, `tf-bleed`, `tf-wet`, `tf-grain`), so they stay sharp and editable.
- **Typography texture (one style per level, everywhere):**
  - **Every header (H1, H2):** Shippori Mincho B1 800 (Frank Ruhl Libre for Hebrew), with a subtle ink-bleed filter on the letters, and every H2 has the same dry-brush swipe underneath. No exceptions.
  - **Every subheader / section label:** IBM Plex Mono, uppercase, white on a vermilion brush stamp.
  - **Card titles (H3):** Shippori Mincho B1 600, no filter.
  - **Marked:** a hand-drawn vermilion ring around one key phrase per section at most ("rhythm.", "Starting is.").
  - **Highlighted:** a pale ink or blush brush swipe behind a short phrase ("keep it steady.", benefit endings).
  - **Bold:** sumi ink, 700, for the one phrase a skim-reader must catch ("one next step").
- **Panels:** deckled paper slips (slightly rotated, soft shadow) instead of glass; the metronome story uses four equal-height hanging scrolls with dark rods top and bottom.
- **Buttons:** the main button is a vermilion brush stroke with white text; secondary actions are 2 px ink outlines with square corners.
- **Mascot:** the same metronome drawn in ink: rough sumi outline, paper-grey body, vermilion weight, black pivot.

## Review output (for Open Design and any design tool)

- Review controls (language, width, state, theme, motion) live in a **separate strip above the page**, at most 44 px tall, outside the page's own layout. They never float over page content. Or produce one HTML file per state.
- No cover, hub or "review set" page with its own invented copy. If an index is needed, it is a plain list titled "Review index (not a product page)".
- Each page is judged next to its example or reference page at the same width.

## Do and don't

| Do | Don't |
|---|---|
| Leave space empty on purpose | Fill every corner with petals |
| One indigo button per screen | Red or pink buttons for main actions |
| Use the layered overwhelm set once, for overwhelm | Use one flat wave shape, or the wave as wallpaper |
| Start a scene when it scrolls into view | Play animations below the fold where nobody sees them |
| Keep the logo still: a T-shaped metronome | Animate, rotate or swing the logo |
| Show the metronome's state with words too | Rely on the animation alone |
| Draw original art in the ukiyo-e spirit | Copy a museum print, a character, or decorative kanji |
| Keep app screens plain | Put watercolour washes behind working content |
| Stop all motion under reduced motion (parallax included) | Autoplay sound or confetti |
| Build depth with glass over watercolour, in planes | Flat cards in a grid that look AI-made |
| Show the real product working (demo, floating cards) | Explain the product only in text |
| Give glass a solid fallback | Put small text on glass with nothing behind it to blur |
