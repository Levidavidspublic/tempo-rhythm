# Browser walk timings

## Playwright requests on Bun 1.3.9

Two 30 s runs of sequential `page.request.post` calls to local Node 24, chunked JSON with a flush before the end, 500 ms probe timeout. The response body was checked each time.

| Encoding | Complete | Timed out |
| --- | ---: | ---: |
| Default gzip | 30,966 | 2 |
| Identity | 43,854 | 0 |

The server also saw identity from `route.fetch` with its other test header intact. Chromium still offered gzip, deflate, br and zstd in both runs. No walk timeout changed for compression.

Outside the walk, the same Playwright clients occur in `tests/e2e/mcp.spec.ts` (15, 35), `tests/e2e/preview-smoke.spec.ts` (101, 115, 126 creates the health client, 196) and `tests/e2e/preview-surface.ts` (58). None in `*.browser.ts`.
