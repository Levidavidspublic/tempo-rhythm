# Guide · goal 12

The browser asks the person which window to share. Phones and browsers without display capture offer a file or camera. A picture from either picker authorizes one request. The browser may send dictated sound to its maker. Reading aloud starts off.

## When it looks

- Sharing sends one picture when it starts. After that, the guide sees a new page only when the person presses a guide button. There is no background sampling. This gives up hands-free updates. Typing, scrolling, video and page changes leave the last step on screen until the person asks for another look.
- **Done, next** confirms the displayed step and requests one look. **Look again** requests a fresh view without confirmation, including when a step asks for a clearer picture. **Try again** does the same after a failed request. Going back online sends nothing. The last 20 confirmations travel as `done` and an unconfirmed step travels separately as `current`. The words and voice remain until the replacement arrives.
- All shared pictures are at least ten seconds apart. Early presses queue one look. Pressing **Done, next** while **Look again** is waiting adds the confirmation once and keeps the original send time. While an answer is pending, the look buttons are disabled and **Stop sharing** stays available. The sixtieth picture ends sharing. Stop, browser end, page exit and account change close tracks, cancel queued work and discard late answers.
- The guide has no tools and cannot change the device. A model reply gives a short JSON description and one step, or a finished answer with no step. The prompt asks for the language of the goal. Button names may use any language.
- The server reads JSON with or without a code fence, ignores extra keys and strips simple emphasis and backticks. Each line is at most 300 characters. A step takes precedence over a finished flag. Links, markup and clear lists are refused. All accepted words pass through `guideWords` before display or speech.
- Every step has the app’s reminder **Type it only on the page itself. Never tell it to me.** in English or Hebrew according to the goal. This includes ordinary steps and both shared windows and photos. The app reads it aloud once with the first spoken step of a share or photo goal. The goal box always reminds the person to leave private details out. There is no word matching or `sensitive` flag. Model output cannot change the reminder.
- An unusable answer shows **I got no clear step. Try again.** A rejected picture gets **I couldn’t read that. Try another picture.** If the model cannot see enough it should say so and ask for a clearer picture.

## Help and fixed replies

Typed and spoken goals use the same help check as Coach. A clear concern blocks sharing and both picture pickers every time. For a possible concern, closing the panel lets the person press again for that same goal. Editing the goal resets that choice. Help is available even when a request fails.

On the server, `conversationRoute` can answer the goal directly before any reservation or model call. Otherwise the shared filter reads the goal, confirmed steps and current step. The picture stays on the user message. The model receives the shared safety rule. Either mark replaces the whole answer with Tempo’s words, with help taking priority. A medicine in either model line also replaces both lines. There is no second call. A cut JSON answer fails.

A fixed reply has no step, completion claim or typing reminder. Voice reads the whole reply. Phone numbers in Tempo’s fixed lines are links and an emergency includes the help panel. **Look again** asks for a fresh view without a confirmation. Stop takes focus when sharing starts. Later looks return focus to the same action if available, otherwise to the reply. A reply or the end of sharing restores focus only if it is still on the page body or the guide scene.

## Picture transport and cost

Only Tempo’s built-in DeepInfra connection and [DeepSeek V4.1 Flash 1214](https://deepinfra.com/deepseek-ai/DeepSeek-V4.1-Flash-1214) enable real pictures. A personal key alone does not enable capture. Other configurations show **Not on yet**. The fake provider reads only the sample PNG form and labels itself on screen.

A user message can carry one base64 image. The [DeepInfra vision format](https://docs.deepinfra.com/chat/vision.md) uses text and image_url parts without detail. The provider sends once, with no retry or fallback. It discards error bodies. Text-only requests retain their original format and retry behavior.

DeepInfra bills images as input tokens. **UNKNOWN** how many tokens a particular picture will cost before the call. The guide uses the shared `chatWithBudget` reservation against both limits. Before sending, it reserves the text estimate, 1,500 answer tokens and 3,000 picture tokens. The ledger books reported usage or the same estimate if usage is absent. A timeout can leave this hold until the day ends. A refusal sends nothing.

The browser draws a fresh canvas up to 4,096 pixels on the long side. PNG is tried first, then JPEG from quality 0.92 down to 0.32 before shrinking by 12%. The server limits decoded files to 370 KiB, checks PNG chunks and bounded inflation, or checks baseline and progressive JPEG markers, dimensions, scan boundaries, restart markers and exact end without decoding. Only thumbnail-free JFIF and one ICC colour profile segment up to 32 KiB are accepted as application segments. All other JPEG application segments, comments and bytes after the end marker are discarded. PNG keeps only IHDR, PLTE, tRNS, IDAT and IEND. This removes Apple and Photoshop metadata, including EXIF orientation. Animated PNGs, second pictures, invalid dimensions and truncated pictures are refused. Marker checks cannot verify compressed pixel contents. No picture enters SQL, chat, logs, browser storage or a guide session. No migration is needed.

## Measurements and checks

Chromium, invented inputs, including a 2,000-character Hebrew goal, 20 previous steps of 160 characters and a current step. The route limit is 524,288 bytes.

- A busy 1920 × 1080 screen stayed 1920 × 1080. The JPEG was 376,425 bytes and the request was 512,766 bytes.
- A busy 2560 × 1440 screen became 2253 × 1267. The JPEG was 372,898 bytes and the request was 508,066 bytes.
- A noisy 4000 × 3000 photo simulation became 3520 × 2640. The JPEG was 367,356 bytes and the request was 500,674 bytes.

The real route sent all three drawn JPEGs to the local provider stand-in. In decoded crops the 12–14 px field names and form numbers were legible on both screens, softer on the second. Printed names and member numbers were legible on the simulated photo. Separate small canvas checks exercised Chromium, Firefox and WebKit.

The automated tests check dimensions and JSON sizes, 20 English and 20 Hebrew replies, a minute of changing scenes without another request, the reminder under each step and one spoken reminder per session, refusal of lists and links, and byte-for-byte removal of picture metadata. No sample picture is committed. A local fetch stand-in checks the full request, billing, refusal, echoed failure, timeout and cancellation. **UNKNOWN** live model behavior, real camera quality and provider retention. Browser Stop cancels the client request. The shared route does not forward an abort signal to its area handler, so an already dispatched inference may finish and count.

Run `AI_PROVIDER=fake bun test tests/unit/wave-guide.test.tsx` and `TEMPO_WALK_AREAS=guide bun scripts/tempo-walk.ts`. The walk checks a pretend stream at 1280 and file selection at 390. It also checks the goal help panel and the fake help mark. It queries public and auth tables and checks browser storage and the walk folder for the submitted PNG. The runner’s JPEG screenshots show only the guide UI.
