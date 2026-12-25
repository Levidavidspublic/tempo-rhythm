# Guide · goal 12

The sample registration form works with `AI_PROVIDER=fake`. The real guide shows **Not on yet** before offering capture.

## What the shared call needs

In `apps/web/lib/ai/provider.ts`, `ChatMessage.content` accepts a string. The smallest shared change is an optional image part on a **user** message, translated by `buildChatBody` into text and image content parts. Keep the text field for existing callers. The selected model must explicitly support pictures. That capability and the live model are still unverified. No picture goes through a text prompt.

After that change, the guide needs to enable capture for the supported model, attach the validated PNG in the step operation and replace the sample field choices with a validated single-step response. The live path must retain the shared budget guard and use a provider that does not retain pictures.

## What runs now

- The person types or dictates a goal. Speech output starts off. Both speech controls use browser features. The paper sparrow responds once to each state change. The app and device motion settings both apply.
- A window is read once on sharing, then checked locally every 1.5 seconds. Only a change or **Done, next** sends another frame. Camera and file selection each authorize one picture. Stop, browser end, page exit and account change invalidate pending work and close all tracks.
- The browser normalizes PNG, JPEG and WebP files to a fresh canvas PNG, at most 1,280 pixels on either side and 340 KiB. The server checks the PNG structure, checksums, dimensions and bounded decompression. No migration or guide session is needed.
- The approved-session route supplies the owner. The step operation checks site spending and calls `chatWithBudget`, whose fake path checks the account and records usage before inference. Only usage metadata goes to SQL. The goal and up to 20 previous step texts stay in browser memory between requests.
- The fake reader checks the sample form’s header and ink in each box. The fake model selects one field, completion or a request for a clearer picture. It cannot run tools. This is a fixture, not general image recognition.

## Reproduce

Run `bun test tests/unit/wave-guide.test.tsx` with the fake provider, then `TEMPO_WALK_AREAS=guide bun scripts/tempo-walk.ts`. The walk uses local Postgres and a detached canvas. At 1280 it shares the form and fills Name. At 390 it sends the two pictures through the file chooser. It checks the step changes to Email, stops, queries public and auth tables, checks browser storage and scans the walk folder for PNG data. The runner’s JPEG screenshots show the guide UI only.
