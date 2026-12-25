# Guide · goal 12

The browser asks the person which window to share. Phones and browsers without display capture offer a file or camera. A picture from either picker authorizes one request. The browser may send dictated sound to its maker. Reading aloud starts off.

## When it looks

- The first shared frame goes immediately. Local comparisons use a 160 × 90 grayscale sample twice a second. Seven neighbouring changed tiles in a 5 × 4 region must settle for two seconds. Repeated motion updates only its local reference. A small change can be missed. **Done, next** asks explicitly.
- During sharing, requests must be at least ten seconds apart, including **Done, next**. An early press queues one look. The sixtieth ends sharing. Stop, browser end, page exit and account change close tracks, cancel queued work and discard late answers.
- Only a press of **Done, next** confirms the displayed step. The last 20 confirmations travel as `done`. An unconfirmed step travels separately as `current`. The words and voice remain until the replacement arrives. An offline request pauses automatic looks until the person retries.
- The guide has no tools and cannot change the device. Its only result is a short JSON description and one step, or a finished answer with no step. The server rejects links, markup, extra fields and combined instructions. English and Hebrew use the first letter of a mixed goal to choose the language.

## Picture transport and cost

Only Tempo’s built-in DeepInfra connection and [DeepSeek V4.1 Flash 1214](https://deepinfra.com/deepseek-ai/DeepSeek-V4.1-Flash-1214) enable real pictures. A personal key alone does not enable capture. Other configurations show **Not on yet**. The fake provider reads only the sample PNG form and labels itself on screen.

A user message can carry one base64 image. The [DeepInfra vision format](https://docs.deepinfra.com/chat/vision.md) uses text and image_url parts without detail. The provider sends once, with no retry or fallback. It discards error bodies. Text-only requests retain their original format and retry behavior.

DeepInfra bills images as input tokens. **UNKNOWN** how many tokens a particular picture will cost before the call. The guide uses the shared `chatWithBudget` reservation against both limits. It takes the higher of the serialized byte estimate and the non-picture estimate plus 3,000 input tokens. The ledger books returned usage against the hold. A refusal sends nothing.

The browser draws a fresh canvas up to 4,096 pixels on the long side. PNG is tried first, then JPEG from quality 0.92 down to 0.32 before shrinking by 12%. The server limits decoded files to 370 KiB, checks PNG chunks and bounded inflation, or checks baseline JPEG markers, dimensions, scan and exact end without decoding. It rejects EXIF, comments, thumbnails and other application segments apart from the fixed JFIF header. No picture enters SQL, chat, logs, browser storage or a guide session. No migration is needed.

## Measurements and checks

Chromium, invented inputs, including a 2,000-character Hebrew goal, 20 previous steps of 160 characters and a current step. The route limit is 524,288 bytes.

- A busy 1920 × 1080 screen stayed 1920 × 1080. The JPEG request measured 512,766 bytes. At native size the form numbers and 12–14 px field labels were readable.
- A simulated noisy phone photo of a tilted form went from 3024 × 4032 to 2342 × 3122. The JPEG request measured 411,998 bytes. The printed name and address lines and member numbers were readable.

The checks inspect decoded crops in memory. The automated test checks output dimensions and JSON sizes. No sample picture is committed. A local fetch stand-in checks the full request, billing, refusal, echoed failure, timeout and cancellation. **UNKNOWN** live model behavior, real camera quality and provider retention. Browser Stop cancels the client request. The shared route does not forward an abort signal to its area handler, so an already dispatched inference may finish and count.

Run `AI_PROVIDER=fake bun test tests/unit/wave-guide.test.tsx` and `TEMPO_WALK_AREAS=guide bun scripts/tempo-walk.ts`. The walk checks a pretend stream at 1280 and file selection at 390. It queries public and auth tables and checks browser storage and the walk folder for the submitted PNG. The runner’s JPEG screenshots show only the guide UI.
