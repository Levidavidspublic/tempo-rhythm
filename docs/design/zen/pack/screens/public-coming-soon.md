# Coming soon (public landing until launch) — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** this page must be **identical** to the reference (Amit, 8 Nov: "The landing page needs to be identical"). Rebuild it as HTML that matches `reference/A-ukiyo-e-glass.html` (Version A) and `reference/B-sumi-e.html` (Version B) in structure, copy, spacing, layers and motion, using the `--tp-*` variables from `tokens.css`. Do not redesign, reword, add or remove anything. The Hebrew hero is `reference/A-hebrew-hero.html`.

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | marketing | marketing | scenes | yes | yes | `web: (marketing)/` until launch | OPEN: needs a ticket |

## How "identical" is checked

- Screenshot your build and the reference at 1280 × 900 and at 390 × 844, full page, with the motion finished (every scene played). Compare section by section: same order, same copy, same element positions within 8 px, same colours (tokens only).
- The motion list in `DESIGN.md` › Motion is met item by item: blur-in load, fade in and out on scroll, keynote words, four metronome scenes in view, the wave sequence, the closing metronome zoom-in, pointer depth, button sheen, and no looping rhythm.
- Live parts work: the waitlist form shows its success line; the demo tabs auto-advance every 5.2 s and stop once clicked; "Beta tester? Sign in" goes to sign-in.
- Under reduced motion, everything is still and fully readable.

## What the buttons do (8 Nov sign-up rule)

- **Join the waitlist** (hero and closing band): saves the email as a free beta request. Amit approves each person; approved testers get premium free and receive a magic link. In the full app this is the sign-up → approval-pending flow; the $1-trial shortcut is offered on those next screens, not on the landing, so the landing stays identical (see open question).
- **Beta tester? Sign in:** the magic-link sign-in for approved testers and paying users.

## Exact copy, in page order (from the reference; do not change)

### 1. Header (glass pill, sticky)

- Logo + "Tempo Flow"
- See it work
- עברית
- Beta tester? Sign in

### 2. Hero

- Coming soon · Private beta
- Find your rhythm. / Get things done. Don't burn out.  (H1, two-tone: first line ink, rest subtle)
- Brain-dump everything. Tempo turns it into one next step, plans the day around your energy, and nudges you in your own words. Kind by default. Built for ADHD brains.
- Your email  [Join the waitlist]
- Success: You're on the list. We'll send one email when your spot opens.
- Beta tester? Sign in with a magic link · No spam, ever.
- Floating glass cards: "Next up · Email Dana · 10 min · draft ready" · "Tempo · now — "Teapot on? Then Dana. Ten minutes, tops." — Your words. Tempo just sends them." · chip "16:00 Walk + groceries"
- Benefit pills: One next step, not fifty. · A coach that remembers you. · Nudges that sound like a friend.

### 3. Keynote line (words ink in one by one)

- You already know what to do. Your brain just needs a starting beat. Tempo gives you one small step, then the next, then a pause.

### 4. The problem

- The problem
- Planning was never the problem. / Starting is.
- Twelve tabs open. Nothing started. — You know what needs doing. Your brain just won't pick the first thing.
- The list that keeps score. — Red badges. Lost streaks. “Overdue.” Another app that makes you feel behind.
- Reminders you stopped seeing. — “Drink water” worked for two days. Then it became wallpaper.
- It's 4pm. Where did the day go? — Time slips. That isn't laziness. It's how your brain keeps time.

### 5. Meet your metronome (four scenes, each plays once in view)

- Meet your metronome
- This is your day.
- The metronome shows how you're doing. Tempo's job is to keep it steady.
- steady — This is you, in rhythm. — Steady beat. One thing, then the next.
- wobbly + wave — Then the day piles up. — Pings, plans, a wave of “I should”. The beat races.
- leaning — You run low. — Not failing. Just out of fuel. The beat slows.
- resting — Tempo brings the beat back. — Small steps, a pause, and a cup of tea.

### 6. See it work (demo window, 3 tabs, auto-advance 5.2 s until clicked)

- See it work
- One brain dump in. / One calm day out.
- Talk or type. Messy is fine. · Steps sized to today's energy, not an ideal day. · Undo anything for five minutes. · Works in English and Hebrew.
- Tabs: 1 · Pour it out · 2 · Tempo finds the beat · 3 · Stay in rhythm
- Tab 1: ugh. dentist call, Dana's email, groceries, the tax form thing, I promised mum I'd call… also gym?  (Voice note · 0:14) → That's a lot for one head. Let's put it all down here first.
- Tab 2: Six things. Let's not do six at once. Here's a medium-energy day: 10:00 Call the dentist 5 min · 11:30 Email Dana · I drafted it 10 min · 16:00 Groceries on the walk home 20 min · Parked for tomorrow: tax form, gym, call mum (Sunday, like you said). [Undo]
- Tab 3: ✓ Call the dentist Done · 11:30 Email Dana Next up · Tempo · 11:28 "Teapot on? Then Dana. Ten minutes, tops." [Start] [Not now] · "Not now" moves it gently. No red, no streaks, no guilt.

### 7. Honesty strip

- No streaks. · No red “overdue”. · No 47-step setup. · No guilt.
- We tried the scoreboard apps. Our brains hated them.

### 8. Compare (glass table, scrolls sideways on phones)

- Compare
- Why not just use ChatGPT, Notion or Todoist?
- They're great tools. They're just not built around a brain that knows what to do and still can't start.
- Rows and cells exactly as in the reference (5 rows × Tempo, ChatGPT, Notion, Todoist, NotePlan).
- Based on each product's public pages and help docs, checked 8 Nov 2026. Products change; tell us if we got one wrong.

### 9. Closing band (torn top edge, closing metronome fades in close)

- Your brain deserves better than another to-do list.
- We're letting people in slowly, so the coach gets to know each of you. Pour the tea and save your spot.
- [Join the waitlist]  [Beta tester? Sign in]

### 10. Footer

- Logo · Tempo Flow · Find your rhythm.
- Tempo is a coach, not a therapist. If you're in crisis, contact your local emergency line.
- Privacy · Terms · Contact · עברית

## Polish checks (run the loops in `VERIFICATION-LOOPS.md`)

- [ ] Identical to the reference at 1280 and 390 (the check above)
- [ ] All motion items present; nothing loops a steady rhythm
- [ ] Reduced motion: still and readable
- [ ] Contrast measured after filters (hero title 15:1)
- [ ] Hebrew hero matches `A-hebrew-hero.html`, right-to-left, with the email field LTR
- [ ] Logo is the still T-metronome

## Open questions

1. Should the landing also show a "$1 trial — start now" button, or is it enough that sign-up and approval-pending offer it? (Adding it changes the reference.)
2. Version A or B for launch?
3. Full Hebrew landing beyond the hero: needed for alpha?
