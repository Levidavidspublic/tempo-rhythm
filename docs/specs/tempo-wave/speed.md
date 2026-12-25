# Browser walk timings

Median seconds from three serial 1280 runs per variant on one local build. Timings between step reports include screenshots. The comparison used identity on both sides. Each Pages slice is the sum of its steps per run, excluding startup and sign-in.

| Step | Before | After |
| --- | ---: | ---: |
| Reach, Start moves to history on open Notifications | 20.42 | 0.63 |
| Reach, own words | 4.75 | 2.40 |
| Pages, 56 shared editor cases | 207.68 | 169.20 |
| K3 fence above checklist | 5.17 | 2.79 |
| K5 soft checklist | 4.97 | 2.99 |
| K7 click | 4.77 | 3.68 |
| Task twice | 4.71 | 3.45 |
| Blocks | 5.57 | 4.27 |
| Mixed Markdown | 5.18 | 3.92 |
| Proposal | 3.42 | 1.82 |

Pages slices 1–3 fell from 52.56, 63.75 and 69.61 to 41.50, 53.94 and 55.45. Slice 4 fell from 52.21 to 42.04 in the full-area trial. Legacy Markdown slowed from 4.87 to 5.90, so it, Tempo block and privacy kept their original pace. Three separate runs of the fourth slice gave 31.72 s before restoring slow typing. All key presses remain. Of the 56 shared cases, Heading in checklist and K6 trailing rose by 0.08 and 0.10 s respectively. Habits already advances its timers. The preliminary Postgres experiment saved only 0.6 s on Habits and was discarded.

Pages `typing` again waits 30 ms per key so a delayed caret jump can surface. In one run of slice 58/66 the step took 3.95 s at 1280 and 3.74 s at 390.

Scratch runs failed on the late block end, wrong custom wording, a corrupted saved title in all 56 editor cases, wrong second line, wrong block text, changed heading and wrong stored proposal. The original-pace cases caught a missing tea checkbox, missing milk and a copied private note. The list matches wave `68ff27f1` byte for byte at 328 steps per width.

## Previously unregistered browser files

- `drafts.browser.ts` was missing from discovery. Registered unchanged, 18 assertions in 5.30 s.
- `phone.browser.ts` still fails at line 25. The fixture aborts the CSS imports requested by `flow.css`. Left unregistered.
- `planner-forms.browser.ts` was excluded for a timeout. Registered unchanged, 26 assertions in 12.45 s.
- `reload.browser.ts` was excluded for exceeding 120 s on slow machines. Registered unchanged, 242 assertions in 52.62 s here. The original limit remains.

## Playwright requests on Bun 1.3.9

Two 30 s runs of sequential `page.request.post` calls to local Node 24, chunked JSON with a flush before the end, 500 ms probe timeout. The response body was checked each time.

| Encoding | Complete | Timed out |
| --- | ---: | ---: |
| Default gzip | 30,966 | 2 |
| Identity | 43,854 | 0 |

The server also saw identity from `route.fetch` with its other test header intact. Chromium still offered gzip, deflate, br and zstd in both runs. No walk timeout changed for compression.

Outside the walk, the same Playwright clients occur in `tests/e2e/mcp.spec.ts` (15, 35), `tests/e2e/preview-smoke.spec.ts` (101, 115, 126 creates the health client, 196) and `tests/e2e/preview-surface.ts` (58). None in `*.browser.ts`.
