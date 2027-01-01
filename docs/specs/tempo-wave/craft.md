# Craft base

## For the screen builders

Arrange parts. Never style a control. See them all with `parts.fixture.tsx`, drawn by `tests/unit/wave-parts.test.tsx`.

| You need | Use |
|---|---|
| The one thing to press | `<Button className="primary">`, one on a sheet. The next ones turn quiet by themselves |
| Another button | `Button`. `link` for words in a line, `quiet-button` for an icon, `remove` for Remove |
| What cannot be taken back | `AlertDialog`, with `variant="destructive"` on its action |
| To write or choose | `Field`, `Area`, `Select`, `Checkbox`, `Switch`. For a day `DatePicker`: `Field type="date"` still opens the browser's own calendar |
| Views of one thing | `Tabs`, or `<Links segmented>` between screens |
| A list | `ItemGroup` with `Item role="listitem"`: `ItemMedia` (checkbox), `ItemContent` (`ItemTitle`, `ItemDescription`), `ItemActions`. The lines and the ink stroke come with it |
| A group to pick from | The same, with `aria-current="true"` on the chosen row |
| A part of a page | A `section` with an `h2`. No box |
| One thing that stands out | `Card`. Never a card in a card |
| How far | `Progress` with `value` and `max`, and the same in words. `Badge` for one word |
| Nothing yet | `<Empty action={{ label, onClick }}>One useful sentence.</Empty>` |
| It is on its way | `<Loading retry={reload}>Loading your pages…</Loading>` |
| It went wrong | `<Problem action={{ label: "Try again", onClick }}>Your pages did not load.</Problem>` |
| Something above the page | `DropdownMenu` (an icon on each row), `Popover`, `Sheet` of `ui.tsx`, `Tooltip`, `toast` with one `Toaster` |

Do not style yourself: colours, borders, shadows, corners, fonts, focus, hover, movement. Remove such rules from your area css when you use the part. Yours are place, order, width and space. Show dates in words.

## Stage 1: the parts

Every control that `components/flow/ui.tsx` and `ProposalCard.tsx` draw is a shadcn/ui part from `components/ui`, on Radix, in Tempo's own tokens. No screen file changed. Awaiting independent review.

### How a screen builder uses the parts

1. First use what `flow/ui.tsx` has: `Button`, `To`, `Links`, `Field`, `Area`, `Select`, `Form`, `Sheet`, `Empty`, `Missing`. Same names and props as before.
2. `className="primary"`, `link`, `text`, `remove` and `quiet-button` pick the look of a `Button`. No word means the quiet one with an edge. One `primary` on a screen.
3. `<Empty action={{ label, onClick }}>One useful sentence.</Empty>` adds one button.
4. `Select` still gives `onChange` an `e.target.value`. A test presses it and presses the option. `data-value` on it says what is chosen.
5. For anything else import from `@/components/ui/<name>`. Do not add your own, and do not change a part for one screen: pass `className`.
6. Colours are `bg-card`, `bg-accent-wash`, `text-muted-foreground`, `border-border`, `bg-done`. `destructive` is the seal red, only for what cannot be taken back. No raw colours and no `dark:`: the tokens turn by themselves.
7. Text is `text-base` (17), `text-sm` (15, and 16 on a phone) and `text-xs` (13).
8. What floats opens inside the Workspace by itself (`portal.ts`), so it keeps the theme and is off while a save runs.
9. Unlayered rules in `flow.css` and the area css beat Tailwind classes. When a class seems to do nothing, look there first.
10. When a screen's last own control is a part, take its `:not([data-slot])` rule out of `flow.css`.

### Choices

- `components.json` follows shadcn's documents for Tailwind 4: no config path, style `new-york`, `lucide`, and `radix-ui` in every part.
- `combobox`: the registry's needs Base UI, a second primitive base. Ours is shadcn's older recipe, popover and command. `date-picker` is a recipe too: popover and calendar.
- `chart` is not here. It needs `recharts` 3, which brings Redux, and HARD_RULES section 2 forbids that. The habits builder can use `progress`, `table` and plain SVG.
- `questionnaire` is not in this style of the registry, and `message-scroller` needs another base (`@shadcn/react`). Both are left out.
- Not added: the registry's `cn`, `next-themes` and `date-fns` as our own dependencies. The app has its own class helper and theme.
- The registry's sidebar writes a cookie by itself. Ours does not: the shell decides what it remembers.
- Colour does not fade. When it did, a change of theme left dark text on dark for seconds on a slow machine.
- `Progress` takes `value` and `max` (100 when left out). No `value` means waiting. 0 of 0 is an empty bar.
- `Slider` with no value starts at its lowest one, a range `Field` in the middle, as the browser's own does. Each sends one entry. With two handles each sends one, under `name[]`: read them with `getAll("name[]")`. One that is off sends nothing.
- When a `Sheet` closes, the focus goes back to what opened it, as soon as the save is done and it is on again. If that is gone or moved to another list: the next row, else the list's heading, else the page. Whoever went somewhere else stays there. For this, keep a list in a `section`, `ul` or `ol` with its heading, and give its rows the same tag and `className`.
- A checkbox, a switch and a radio button are drawn small, and their press area is larger: 44 px high for the first two, 31 for a radio, so two in a column do not overlap. Keep rows at least 44 px high.
- A press beside a sheet does not close it, as before, so typed text is safe. Escape and Close do.

### The bar

| Bar | State | Evidence |
|---|---|---|
| B1 | Met | Every part came from `shadcn add` 4.24.1 after a dry run. `radix-ui` is the only primitive base. Tailwind 4 settings in `components.json` |
| B1b | Met | Older users: 25 files import button, 8 card, 6 dialog, 6 input, 6 label. Names, variants, `ButtonProps` and `hideCloseButton` still work. `TimeBlockDialog.test.tsx` passes unedited |
| B2 | Met, two parts left out | See Choices. Gzip, before and after: all JavaScript 1,327.8 to 1,367.5 KB, a Workspace screen about +6 KB of entry JavaScript and +10 KB of CSS. No code of calendar, drawer, toast, command or resizable is in any built file. Their CSS classes are, because Tailwind reads the folder |
| B3 | Met | Only tokens. A test refuses raw colours and `dark:`. Shadcn's names are worked out again on `.tf`, in `globals.css` |
| B4 | Met | Same exports and props, no screen file changed. New: `Empty` takes `action`. Its default words are now "What you add will show up here." |
| B5 | Met | `tests/unit/wave-parts.test.tsx`: keyboard, focus, names, 44 px rows at 390. The walk does the same against the real server |
| B6 | Met for the parts | The test measures every text in light and dark. No sideways scrolling on the six screens |
| B7 | Met, not in one single run | Below |
| B8 | Met | `flow.css` 1,570 to 1,511 lines |

### The walk

The last full walk (302 steps pass, exit 1) had these that did not pass:

- `OTP alone` and `diagnostics`, both widths. The proof runs of earlier branches have the same four.
- `pending chat and jobs` at 1280 (with `pending wave 3`, which needs it), `reach: other account` at 1280, `reach: five a day` at 390, `today: open small task` at 1280. Each only timed out, at a load of about 20. `open small task` at 390 then failed on the tick that 1280 had left behind.

`today`, `reach` and `parts` run again alone: exit 0, both widths. `pending chat and jobs` and `pending wave 3` passed in the full walk before that one. They cannot run alone.

### Tests

- `wave-parts`: 19 pass, five runs in a row. An earlier version failed now and then: it pressed a key before the list had moved its focus. It now checks the focus after each key. The existing files that render a flow screen or an older user of these parts: 473 pass, 1 fails. `wave-jobs`, "a corrected retry keeps the explanation", fails the same on the start commit.
- `drafts.browser.ts` passed before and fails now. No standard command runs it. It loads the bundle as a classic script, so Radix's own `dispatchEvent` function takes the place of the browser's. The app loads modules, so nothing is wrong there. With `type: "module"` in its `addScriptTag` it passes. That line names no control, so it is left for the lead.
- `reload.browser.ts` runs past its 120 seconds, on the start commit too. With more time it passes, 232 checks. `phone.browser.ts` fails on the start commit too: it cannot load the css imports.
- Changed lines, all because a list or a dialog is another element: `planner-forms`, `practice`, `reload` and `review` `.browser.ts`, `scripts/connect/browser.ts`, `scripts/walk/capture.ts`, `scripts/walk/reach.ts`, `tests/e2e/flow-local.ts`, `tests/e2e/flow-plan.ts`. Each still checks the same thing.

### Packages

All MIT: `radix-ui` 1.9.1, `cmdk` 1.1.1, `react-day-picker` 10.0.3 (brings `date-fns`), `react-resizable-panels` 4.28.1, `sonner` 2.0.8, `vaul` 1.1.2. `@radix-ui/react-dialog`, already here, went from 1.1.15 to 1.3.6, the copy our parts and `cmdk` use. `vaul` (the drawer) still brings 1.1.15, so try a menu or dialog inside a drawer before you rely on it. What they bring is MIT or BSD-3-Clause.

### What each screen still draws by itself

- Today, Tasks, Plan: checkboxes. Tasks and Life: `progress`. Today and Pages: `details`.
- Calendar (all day), Capture, Explore, Memory, Pages, Reach, Settings (three switches): checkboxes with their own label.
- Connections: one submit button.
- Chat, rooms and AI providers: everything, in the older shell's `tp-` classes. The chat has the one native select left on the six screens, three radio buttons, a text box and a file field.
- Better words are needed where `<Empty />` stands alone: Access 1, Explore 7, Life 4, Memory 1, Pages 1, Personal 2, Reach 1, Settings 1, Tasks 4.

### Unknown

- Section 8b of `tempo-wave.md` and the drawing's `calendar`, `habits` and `project` are not in this repository's branches: `proto/tempo-wave-20261223` stands at 68da303 here. The parts follow section 8, the drawing as it is there, and the route.
- `practice.browser.ts`, `scripts/connect/browser.ts`, `tests/e2e/flow-local.ts` and `flow-plan.ts` have changed lines and were not run. They need servers this route does not start.
- A real phone and a real screen reader were not tried.
- Table, avatar, sidebar, message, bubble, attachment, drawer, resizable, toast and context menu have our tokens, but no screen shows them yet, so nobody has seen them in place.

## Stage 2 · Workspace shell · 25 December

Branch `wave4/tempo-craft-shell`, starting at `47fd1bb`. Builder evidence for the lead and independent reviewer. No remote or deployment. Shell work did not edit existing selectors. The lead authorized merging the Stage 1 repairs at `7ae4c5b` and `59c83cc`. Local checks cover code head `9bddf41`. The external report records the final documentation commit.

### Evidence by decision

| Goal | Evidence and limits |
|---|---|
| B1 | Sidebar with six places, agents, approvals for effects, More and Settings. The fold preference is local to the browser. The resizable panel mounts the existing Coach and keeps it mounted while closed. In Chromium, the Tasks input stayed editable at 1280 and both widths retained the coach draft. The practice run opened ten destinations from each of More and Find at both widths. The unit test compares every fixed member destination and checks the original rail names. Existing paths and ID resolution are unchanged. Updates opens Who is doing what. The test mailbox is outside Workspace routing. Its entry accepts the personal link for this origin and account each time, with no persistence. No signed link was tried. |
| B2 | At 390 the dock shows Today, Tasks, a central plus for More, Pages and Coach. Find is in the header. The practice run recorded zero horizontal overflow on the sheet, rail and dock for all 40 navigation samples across both widths. |
| B3 | Desk, sheet, card and floating tokens include paired warm shadows. Generic sections, composers and proposal wrappers use dividers. The walk counts nested shadcn cards. Screen-owned surfaces still need visual review. |
| B4 | The original 172 px SVG grain tiles on a fixed desk and stationary sheet backings. The sheet scrolls separately. No browser paint trace was taken. |
| B5 | Original SVG seal and wooden metronome. The task row stroke transitions only when a checkbox becomes checked. Device and system reduced-motion rules disable the transition. |
| B6 | Serif headings, 17 px body, 15 px small text, 16 px phone dock. The dateWords helper uses the account calendar and takes an explicit reference instant for tests. |
| B7 | Shared buttons distinguish filled, quiet and underlined links. Later primary actions in a group become quiet. Disabled buttons accept disabledReason and expose visible associated text. A generic fallback cannot explain every screen-specific condition. |
| B8 | MessageBox is a standalone part for chat to adopt. Text, Add, effort, microphone and Send have accessible names. Disconnected tools show “Not on yet”. Chromium measured 132.5 px empty at 1366×768. The browser test checked width at 390, Enter and Shift+Enter. |
| B9 | Chromium practice fixture, Today and Tasks. A second screenshot with text fill transparent sampled the pixel beneath each visible text range's center against its computed foreground. Lowest sampled ratio on textured surfaces was 6.25 light and 6.35 dark, 238 samples. Keyboard focus returned to the opener at both widths. This samples two screens and does not certify every possible state. Real assistive devices untested. |
| B10 | Before the Stage 1 sync, the same minified Bun browser bundle of review.fixture.tsx plus compiled globals, tokens and Flow CSS, gzip bytes before 863037 + 58349 and after 899182 + 60236. Increase 38032 bytes before SVG savings. This includes Find even though it loads on demand. Actual cold production Today network transfer and latency remain UNKNOWN. |
| B11 | The only edit to the walk runner registers craft. The earlier selector changes all came from the authorized Stage 1 merge and are listed below. |

### Picture evidence

The external craft-shell folder contains the drawing at 1366×768, 1280×900 and 390×844, light and dark. The before and practice-after folders use the same local review fixture at 1280×900 and 390×844. The practice captures use synthetic data with Chat and Jobs in practice mode. The after folder has signed-in captures from the first full walk before the panel visibility fix. The final focus repair is not pictured. The two text files record the contrast samples and the keyboard navigation run.

### Screen follow-ups

- Today needs the coach greeting, three rows and a timeline beside them.
- Tasks needs a tighter filter strip, task-specific disabled reasons and a checkbox part.
- Chat needs to adopt MessageBox, simplify the transcript and keep the composer visible.
- Coach needs its compact conversation view and an agreed handoff between full page and panel.
- Pages needs inline change review and focusable block handles.
- Jobs needs flatter plan details and one clear next action.
- Plan needs the time ruler and a shadcn checkbox for selection.
- Calendar needs to check narrow panels and the all-day checkbox.
- Habits needs its progress display and small-day controls.
- Projects needs a narrow board layout.
- Rooms needs to migrate the older embedded controls.
- Updates needs to check its empty state and long activity rows.
- AI providers needs to migrate the older controls.
- Memory needs specific reasons for disabled bulk actions.
- Skills needs a shared attachment control.
- Settings needs shared switches and review of the older connection form.

### Test results (cloud agent sandbox)

Bun 1.3.9. Heavy commands through the shared scheduler. No new dependency or hosted service. The standalone build is reserved for merge proof.

| Command | Exit | Evidence |
|---|---|---|
| `bun --version` | 0 | 1.3.9 |
| `bun install --frozen-lockfile` | 0 | 1324 installs checked, no changes |
| `bun run lint` | 0 | 5 packages |
| `bun run typecheck` | 0 | 5 packages. An earlier interrupted run exited 143. |
| `env -u CLAUDECODE bun test tests/unit/wave-craft.test.tsx` with direct importers | 1 | 367 passed, 2 failed across 12 files. All 5 new checks passed. The two failures were in wave-updates.test.tsx lines 156 and 159. They assert old paragraph markup where Stage 1 introduced Empty. Those are outside this shell's selector changes. The authorized merge later repaired these checks. |
| `bun run scan:forbidden-tech && bun run scan:ram-only-audit && bun run scan:design-tokens && bun run check:notices` | 0 | Four checks, 78 notices |
| `env -u CLAUDECODE bun run test` | 1 | 5911 passes across the browser and unit commands, 3 TODOs, 2 failures in Updates |
| `env -u CLAUDECODE bun test ./apps/web/components/flow/review.browser.ts` | 0 | All 10 passed. Without the leading ./ Bun treated the filename as a filter, exit 1. |
| `bun scripts/tempo-walk.ts` | 1 | 460 passed, 39 failed, 55 dependent steps not run. 1280 and 390. See below. |
| `bun run lint`, scans and notices after the pane fix | 0 | All completed |
| `env -u CLAUDECODE bun test tests/unit/wave-craft.test.tsx` | 0 | 5 passed, 0 failed |
| `env -u CLAUDECODE bun run test` at 5763a04 | 1 | 5901 passed, 3 TODOs, 2 failed. The two Updates assertions passed. A hook in tempo-pages-checkbox exceeded 15 seconds and the demo fixture could not start Postgres on its fixed port. No test config changes. |
| `TEMPO_WALK_AREAS=craft bun scripts/tempo-walk.ts` at 5763a04 | 0 | All 22 steps passed at the two widths, including all four shell steps. 40 nested card counts were zero. Results in playwright-report/tempo-walk-tuGY41. |
| Second local full walk | 143 | Withdrawn from the queue before it started, as the lead requested. The lead took over the final full checks. |
| Final local `bun run lint` and `bun run typecheck` | 0 each | Five tasks successful per command |
| Final local `bun run scan:forbidden-tech && bun run scan:ram-only-audit && bun run scan:design-tokens && bun run check:notices` | 0 | All four checks |
| Final local `env -u CLAUDECODE bun test tests/unit/wave-craft.test.tsx` | 0 | All five shell tests |

### First walk, before the repairs

All walks used PG_BIN=/usr/lib/postgresql/16/bin and TEMPO_WALK_WEB_PORT=3120, TEMPO_WALK_PG_PORT=55520, TEMPO_WALK_INSFORGE_PORT=47220, TEMPO_WALK_CONVEX_PORT=47221. Full results in playwright-report/tempo-walk-JkhTzi. Signed-in navigation and all five parts steps passed at both widths. More and Find checked ten screens each, light and dark respectively, at both widths. Each check counted zero nested shadcn cards.

The closed panel had zero width but still exposed its children. The phone page underneath had the same problem. The original walk caught both. Commit 779270b overrides the panel library's inline display and hides the phone page while keeping its popups available. After the fix the local Chromium probe saw a zero-width coach with display none on its parent, an editable task field at 1280 and a hidden task field at 390. Both retained the draft and restored focus. The original walk also logged canceled room-link requests during rapid navigation. Commit 92d1faa waits for the room list and network idle before moving on.

Checks outside the moved shell used native selects in scripts/walk/pages.ts lines 452 and 542, coach.ts line 85 and updates.ts lines 70 and 156. The older shell redirected to sign-in for OTP alone, chat, rooms, needs-you and AI keys. Logout could not find the email input. Diagnostics recorded 82 and 81 events. The walk runner has no individual selector for these legacy steps. No selector, assertion, baseline or test configuration was removed or relaxed. The lead’s note then authorized merging the Stage 1 repairs and requested a second full walk.

### Stage 1 merge at 5763a04

The lead requested `git merge wave4/tempo-craft-base` at 7ae4c5b. Exit 0, clean merge. The following lines in that merge are the only differences beyond the shell allowlist. Locations use the starting tree, with added helper locations in the merged files.

- scripts/walk/coach.ts L85 selects the named task through the combobox.
- scripts/walk/pages.ts L450–452 and L542 select the linked page through the combobox.
- scripts/walk/updates.ts L70, 91, 153, 155–159, 161, 204 and 351 address the new controls. Merged L16–23 and L231–245 cover interaction and keyboard checks.
- tests/unit/wave-updates.test.tsx L21, 31, 155–156 and 159 update imports and the loading and practice checks. Merged L33 and L37–63 add test support.

The shell and the full walk use the local mock provider only. No replacement data has been written to a hosted account. The merge proof owns the standalone build.

### Final Stage 1 merge at 9bddf41

At 05:50 UTC the lead authorized `git merge wave4/tempo-craft-base` at 59c83cc. Exit 0, clean merge. It changes Select and portal focus handling, adds checks at scripts/walk/updates.ts L326–328 and tests/unit/wave-parts.test.tsx L358–411, and adjusts the test DOM at apps/web/components/templates-library/TemplatesLibrary.test.tsx L353–354 and L356–364. No shell-owned changes outside the allowlist. No test removed, skipped or relaxed by the shell builder.

The lead requested only lint, typecheck, scans, notices and shell unit tests locally at this point. The final whole suite, walk and any outstanding timeout verification are with the lead. Their results are UNKNOWN here. The earlier failures are retained to distinguish them from final-head evidence.

### Changes from the starting commit

`git diff --stat 47fd1bb..HEAD`

```
 apps/web/components/flow/App.tsx                   | 290 +++++++++++++-----
 apps/web/components/flow/Zen.tsx                   | 178 ++++++++----
 apps/web/components/flow/art/fibre.svg             |   7 +
 apps/web/components/flow/art/tempo-seal.svg        |   3 +
 apps/web/components/flow/art/tempo-wood.svg        |  14 +
 apps/web/components/flow/flow.css                  | 323 +++++++++++++++++----
 apps/web/components/flow/shell/Directory.tsx       |  40 +++
 apps/web/components/flow/shell/Find.tsx            | 101 +++++++
 apps/web/components/flow/shell/MessageBox.tsx      | 113 +++++++
 apps/web/components/flow/shell/dateWords.ts        |  27 ++
 apps/web/components/flow/shell/places.ts           |  13 +
 apps/web/components/flow/ui.tsx                    |  67 ++++-
 .../templates-library/TemplatesLibrary.test.tsx    |  11 +
 apps/web/components/ui/portal.ts                   |   6 +-
 apps/web/components/ui/select.tsx                  |  61 +++-
 docs/specs/tempo-wave/craft.md                     | 127 ++++++++
 packages/ui/src/theme/tempo-flow-tokens.css        |  24 ++
 scripts/tempo-walk.ts                              |   2 +-
 scripts/walk/coach.ts                              |   4 +-
 scripts/walk/craft.ts                              | 109 +++++++
 scripts/walk/pages.ts                              |   8 +-
 scripts/walk/updates.ts                            |  46 ++-
 tests/unit/wave-craft.test.tsx                     | 149 ++++++++++
 tests/unit/wave-parts.test.tsx                     |  54 ++++
 tests/unit/wave-updates.test.tsx                   |  51 +++-
 25 files changed, 1599 insertions(+), 229 deletions(-)
```

whole test and walk: checking machine, asked at 05:50 UTC

## Stage 3 · One style everywhere · 26 December

Branch `wave5/tempo-style`, from `7bae554`. No screen file and no area css changed. Awaiting independent review.

### What fell short, seen on the page with every part, and what was done

| It was | Now |
|---|---|
| Quiet buttons were bare blue words, or stretched over the whole page | The drawing's small raised piece of card, as wide as its words |
| A card had no upper edge by day. A field had the same hard outline all round | A thin line, light along the top and darker along the foot. A field has a darker line to write on |
| Shadows of the parts came from the older app: grey, and wrong when the Workspace alone was dark | Warm two-part shadows on `.tf`, light from above left |
| By night the lines were brown on blue, and a card was hardly lighter than the sheet | The drawing's values. Each layer is lighter than the one below |
| "Save" in a dialog lost its fill when the page had a filled button | One filled button on the sheet, one in the dialog |
| List rows had no lines. Done was a blue box | Thin lines, a box drawn by hand, a green tick, one ink stroke as long as the words |
| Tabs looked different in two places. Badges were filled pills | One look for both. Badges are quiet words with small corners |
| Progress was a green bar | The wooden bar with the weight on it |
| Errors were grey boxes, also under a field. Loading was a bare word | One form for empty, loading and error. An error under a field is a line of words |
| The proposal card had no card | A card. Its quoted text has a line beside it, not a box |
| Menu, alert, tooltip, sheet and toast each had their own edge, corner and size | One floating layer, serif titles, rows 44 high. On a phone the toast stands above the bar |
| Waiting parts pulsed and spun | They come up once and stand still |

### Measured by `tests/unit/wave-parts.test.tsx`

- Lightness (L*, 0 to 100). Day: desk 89.3, sheet 96.8, card 99.3, floating 99.6. By day card and floating are nearly white both, so the foot and shadow tell them apart: 79 at the foot of a card, 66 at the foot of what floats. Night: 6.6, 12.6, 17.8, 24.2.
- Words on the paper as drawn, on the page and on eight open layers: lowest 5.30 by day and 5.11 by night at 1280, 5.63 and 5.11 at 390.
- The marks of "still looks like HTML" that can be counted: 0. "Half the screen is empty" is for a person to judge.

### What each screen still needs from its builder

- Tasks and Projects: rows as `Item`. The checkboxes are native, drawn to match. The day field is the browser's own.
- Plan, Brain dump, Calendar, Explore, Memory, Pages, Reach, Settings: `Checkbox` or `Switch`, and `DatePicker` for a day.
- Today: its own box, stroke and wooden ruler can go where the part now has the same. Habits "Add a habit" can be an `Empty`.
- Coach: the text box still has an outline inside the message box. `scripts/walk/craft.ts` checks that edge, so change both together. Coach and Chat still use the older shell's parts.
- Calendar: its view switch keeps its own tone and square corners. Use `Tabs`.
- Projects: `projects-wood` draws its own weight. `Progress` has one now.
- Habits: `habit-peek` is a box of its own. Use `Card`.
- Every screen: replace `<output>Loading…</output>` with `Loading`, and a bare `role="alert"` with `Problem`.
- `ProposalCard.tsx` says days as `2026-12-28`. That is one of the marks. It was outside this branch.
