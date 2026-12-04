# Tempo Flow — design RULES (draft 2, 8 Nov 2026)

**Verdict:** 18 RULES that never break, 12 HEURISTICS that are the default unless Amit overrides them for a task, and the GUIDELINE numbers. Any screen, ticket or agent output that breaks a RULE is rejected, however good it looks.

How to use: attach this file to every design or build ticket next to `DESIGN.md` and `SCHEMA.md`. Order of authority when files disagree: **RULES.md > ticket > DESIGN.md > PRD > chat prompt.** GitHub wins over all of these for what the code actually does.

Words, as Amit uses them:
- **RULE:** never broken unless Amit rewrites it.
- **HEURISTIC:** the default. Amit can switch it off for one task by saying so. If he has not said so, follow it, or stop and ask.
- **GUIDELINE:** a day-to-day number. It switches to the exact value in formal contexts, such as an audit or a store submission.

(EXTRAPOLATED) = Claude's fill, not yet confirmed by Amit.

---

## RULES (never broken)

**R1. No looping rhythm.** Nothing repeats a steady beat forever: no ticking metronome, no pulsing bars, no blinking dots on a fixed cycle. Every swing, drip, shake or flash plays a set number of times and stops. Only slow, uneven drift may loop (petals, floating cards, the wave's back line: 11–19 s, uneven keyframes).
*Why:* "The rhythm of the metronome was triggering my hand." (Amit, 8 Nov)
*Check:* list every animation running 10 s after load. Any infinite animation under 11 s, or with even keyframes, fails.

**R2. Reduced motion stops everything.** Under `prefers-reduced-motion: reduce`, or with the page's motion switch off, every animation is off, parallax included. Each scene shows its final, still frame.
*Check:* load the page with reduced motion on; `document.getAnimations()` must return none running.

**R3. Contrast (WCAG 2.2 AA).** Body text ≥ 4.5:1. Large text (24 px+, or 18.66 px+ bold), control outlines, focus rings and meaningful icons ≥ 3:1. Measure *after* texture filters, not before. A textured heading counts at its measured value.
*Check:* the contrast tables in `DESIGN.md` and `SCHEMA.md`, plus a pixel measurement of any filtered text.

**R4. Colour is never the only signal.** Every state carries a word or an icon with a text label: done, selected, error, every mascot state.

**R5. Never shame.** These words never appear on any surface: "failed", "overdue", "late", "streak lost", "must", "hustle", "crush it", "optimize". There are no red warnings about the user. "Not now" is never a failure.

**R6. Nags use the user's own words.** No stock phrases, no emoji, no icon in a nag. The coach proposes; the user accepts, edits or rejects. Every accepted change has a 5-minute Undo.

**R7. The crisis card is calm and immediate.** It needs no model call, and has no wave, no red alarm and no wobbly mascot. It shows the country's resource (ERAN in Israel) and a breathing exercise. Wording: "coach, not a therapist".

**R8. Honest claims only.** Say "clinically backed" or "scientifically backed", never "clinically proven". No invented testimonials, quotes, user counts or press logos. Comparisons are dated and invite corrections.

**R9. No copied art.** The design takes Hokusai's spirit, not his prints. Iroh is a spirit, not a character: no likeness, no name, no quotes. No decorative kanji, no "Asian-style" display fonts, and no other studio's characters.

**R10. Magic link only.** Sign-in is by emailed magic link (Resend). There are no password fields anywhere, and guest sign-in appears only on preview, never live.

**R11. No developer words on screen.** JSON, ids, model names and stack terms never reach the user. The backend is Markdown plus JSON; the UI shows notes, events and tasks.

**R12. Right-to-left done properly.** Use logical CSS properties only. Mirror navigation, arrows, the blossom branch and the coach panel side. Never mirror numbers, times, email fields, the wordmark, the logo or the metronome. User text uses `dir="auto"`.

**R13. Minimum sizes.** Text is never smaller than 13 px. Touch targets are at least 44 px, and buttons 48 px. The focus ring is always visible and never hidden by sticky chrome.

**R14. The logo stays still.** It is a T-shaped metronome in a rounded square. It never rotates or swings, and its shape never changes. It is always paired with "Tempo Flow" in Newsreader, except at 22 px and below.

**R15. Depth minimum.** Every marketing section has at least 3 planes and every hero at least 6 (DESIGN › Visual theme). Glass always sits over a watercolour blob. Big sections are separated by a torn edge or a colour band, not a hairline.
*Why:* Open Design's first round came back "very, very, very flat" (Amit, 8 Nov).
*Check:* the flatness check in `examples/00-EXAMPLES.md`, side by side with the example page at the same width.

**R16. Waves are layered.** Every wave has at least 3 layers. The overwhelm set appears once per page, only for overwhelm, and stays still inside the app (`WAVES.md` W1–W10).

**R17. Review controls never cover the page.** Language, width, state and motion switches sit in a strip above the page or in separate files, never floating over content.

**R18. No invented pages or copy.** No cover or hub pages with new headlines. Copy comes from the spec files and example pages; new copy is marked EXTRAPOLATED and needs Amit's yes.

---

## HEURISTICS (default; Amit can override per task)

**H1.** One main button per screen: indigo in A, vermilion in B. Everything else is an outline or a text link.
**H2.** In-app motion is at most 250 ms per interaction and animates transform and opacity only. Page-to-page is a 180 ms fade (EXTRAPOLATED).
**H3.** Marketing reveals take up to 600 ms. Scenes (metronome cards, the wave) start only when 35% visible and play once.
**H4.** Waves follow `WAVES.md`: the overwhelm set once per page, only for overwhelm; ripples and swell bands are decoration with their own limits.
**H5.** Watercolour washes go behind headings, hero art, empty states and onboarding only, never behind lists, the editor, the calendar or the coach thread.
**H6.** Texture goes on the ground, the characters (the metronome) and page titles. Body text, rows and inputs stay crisp (EXTRAPOLATED for the app).
**H7.** Liquid glass is for floating chrome only, always over something to blur, and always with a solid fallback.
**H8.** In the app, the mascot shows the user's state as a status (28 px in the top bar), always with a word, and changes by cross-fade. It never swings.
**H9.** Variant A is the default theme; Variant B is the alternate (EXTRAPOLATED until Amit picks).
**H10.** One idea per screen, one decision at a time, short labels, plain words.
**H11.** Today follows the "board" idea: at most 4 big things, with the most important one marked (from Amit's board rule with his mum; EXTRAPOLATED for Tempo).
**H12.** A header is one style per level everywhere, and so is a subheader. No one-off heading treatments.

---

## GUIDELINES (day-to-day numbers)

- **Type scale:** 13 · 15 · 17 · 20 · 26 · 32 · 42 · 56 px; marketing display up to 68. Body 17 px, line height 1.6 (1.8 in dyslexia mode).
- **Spacing:** 4 px base: 4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48 · 64 · 80.
- **Radius:** 6 controls · 10 inputs · 14 cards · 20 sheets · 999 pills; logo 7/32 of its size.
- **Layout:** rail 264 · page max 760 · coach panel 400 · marketing column max 1200. Breakpoints 390 · 768 · 1024 · 1280.
- **Scene timings:** settle 3.2 s · tip 2.2 s · sag 2.8 s · rest 3.4 s · wave rise 1.7 s · crest 0.9 s · spray steps 75 ms · slow drift 11–19 s.
- **Pointer depth:** 12–34 px over 0.9 s. Mouse only.
- **Performance targets:** INP ≤ 200 ms · LCP ≤ 2.5 s · CLS ≤ 0.1.

---

## What to check (tick before any design or screen is accepted)

- [ ] Nothing loops a steady rhythm (R1)
- [ ] Reduced motion: zero running animations (R2)
- [ ] Every text pair passes, measured after filters (R3)
- [ ] Every state has a word (R4)
- [ ] No banned words anywhere, English or Hebrew (R5)
- [ ] Nags and coach changes: own words, Undo (R6)
- [ ] Crisis card: plain, no model call, local resource (R7)
- [ ] No fake proof; claims say "backed", not "proven" (R8)
- [ ] All art original (R9)
- [ ] Magic link only; no password field (R10)
- [ ] No JSON or ids visible (R11)
- [ ] EN and HE at 390 and 1280, mirrored correctly (R12)
- [ ] 13 px floor, 44 px targets, visible focus (R13)
- [ ] Logo correct and still (R14)
- [ ] Depth: 3+ planes per section, 6+ in the hero; glass over washes (R15)
- [ ] Every wave layered; overwhelm set once, still in the app (R16)
- [ ] Review controls outside the page (R17)
- [ ] No invented pages or headlines (R18)

## Open questions

1. Is H6 right for the app: textured page titles, crisp everything else?
2. Should H11's "4 big things" become a RULE in Today, or stay a HEURISTIC?
3. Which theme ships, A or B? (H9)
