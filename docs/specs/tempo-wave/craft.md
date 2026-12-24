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
- A press beside a sheet does not close it, as before, so typed text is safe. Escape and Close do.
