# Craft base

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
