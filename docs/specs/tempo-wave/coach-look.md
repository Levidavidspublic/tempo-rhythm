# Coach in the Workspace

Builder evidence for wave4/tempo-coach-look from 3cc6662. Independent review and the integration decision belong to the reviewers. All work was local (WALK). No deployment, live service, paid answer or backend change.

## What to inspect

| Bar | Implementation and evidence |
| --- | --- |
| B1 | Both Workspace registry entries resolve to Coach. Opening a chat renders all returned turns and restores proposals through the original calls. The browser fixture opens 60 messages. The walk exercises memory proposals, forget, corrections, stuck steps, Reject and Undo. Shared ProposalCard still owns Accept, Edit, Reject and Undo. The two shell links remain. |
| B2 | CoachThread uses Message and MessageContent. Only the user bubble has a fill. A footer gives the effort, sources when present, personal key when used and the reading action. The fixture checks that the private model name stays out of the reply. |
| B3 | The test checks the bounding box, Hebrew Shift+Enter and Enter, a fresh document at the other address and failure recovery. The draft stays in tab session storage under the account and practice mode. A storage error is stated. The dial and model choice are in Coach Settings. Voice says “Not on yet”. |
| B4 | One controller guards each ask. Waiting lasts until response headers. Answering covers reading the body. Stopping aborts the client request. A failed or stopped turn keeps the message and offers one retry. The server sends a single JSON answer, so the answering state can be brief and there are no partial tokens to display. Stopping cannot guarantee that server work stops. |
| B5 | Your chats opens search, active chats, archive and restore. Older reveals 12 more at a time in each list. Titles omit a truncated last word. Rename stores up to five words per account and chat on this device. Server search still uses the original text. |
| B6 | Only the message area scrolls. A reader more than 24 pixels from the end stays in place. New answer below returns to the end. |
| B7 | The same component is mounted in a 380 px parent, a 1366 px page and a 390 px viewport in wave-coach-look. Shell integration beside Today needs the shell owner. |
| B8 | A sentence and three buttons open a step, a local action or grounding. Practice replaces the online step with the intensity control. |

## Before and after at both widths

The original JSX and English string inventory is in the external picture folder in inventory.md. Both widths use the same controls. Small day does not branch in either screen.

- Coach’s introduction now sits above the three starting actions. “Chat with Tempo” becomes the open composer. “I’m stuck” opens the task picker, Something else, the optional obstacle, first step, duration, Done so far, Done, next step, Make it smaller and That’s enough for now. A selected task opens this immediately.
- “I feel overwhelmed” still offers the ten-second grounding exercise and Return. Voice moves to the microphone, with the original explanation, Use text and Tracking. Crisis words still replace all actions with the emergency text and Clear text.
- Draft an action uses the message field. Plan tasks, Note, Template, review, Accept and save, Cancel, Find a skill and Use steps as draft remain there. Add reopens these actions during a conversation and offers Add a file. File types, limits, readiness and upload errors stay with uploads.
- Settings holds What Tempo remembers, Coach history, Coach intensity, Bad day, Save dial, Nowledge lookup, Connections and the confirmation to save. Model selection moves here. Fast, Think and Super thinking are now Quick, Think and Think deeply. Model names leave the reply. The generic chat introduction, empty message and speaker labels are replaced by the opening sentence, placement and the usage line.
- New chat stays in the heading. Your chats contains Search chats, dates, open, Archive, Archived, Bring back, Rename and Older. Messages retain sources, read aloud and stop reading, OpenUI checklists, cards, tables and fallback text. The separate read-aloud preference is unchanged. Thinking and generic send errors now have explicit states and retry.
- Remember this, replacement details, forget confirmation, Forget it, Keep it, memory and day proposal fields, edit, save and accept, reject, undo and error states use the original card operations. Practice has no chat calls, uploads, connected skills or external memory. It retains local review, grounding, intensity, history and help.

## Existing selector changes against BASE

- scripts/walk/coach.ts L85 opens the moved stuck form and chooses the same exact task through the shared combobox. L424 opens Your chats before search. L448 and L475 open Your chats before the same exact saved-title lookups.
- tests/unit/tempo-chat-artifacts.test.tsx L214 and L228 count or exclude the shared checkbox role in place of the input type.
- No other existing test edits by this route. The requested shared merge brings its own files and tests. The original wave tip 65e8a62 was already an ancestor. The new wave tip 654e99a was merged in 1908fd9 with identical tree 71847b3 before and after. The shared merge f26a3a0 includes b8e8184 and 58c65e5.

## Needs me

- blocked: scope overflow apps/web/components/flow/Zen.tsx and routes.ts own the separate menu entries and the shell owns mounting a panel beside another screen.
- blocked: scope overflow apps/web/lib/server/ops/chat.ts has no rename or paging operation. insforge/migrations/20261221035000_tempo-chat-history.sql caps lists and open at 200. No cross-device rename or proof of retrieval beyond those limits.
- The separate prototype outside Workspace retains its own view. No changes to rooms, provider settings, the shell, backend operations or visibility rules.

## Pictures and measurements

Open the external coach-look/index.html for the approved drawing and local before and after fixtures together. The 1366 × 768 Today drawing contains a timeline, so the gallery includes the Page drawing with its actual side panel too. At 390 × 844 it uses phone-coach. Both themes are included. Before and after pictures render the real components and compiled CSS in a minimal Workspace frame with a simulated reply, without the surrounding navigation. An earlier sample reply lacked proposals, triggering a card error. The gallery uses the corrected fixture.

Empty composer height was 106 px on desktop and 121 px on phone. Document overflow was zero at both widths. Lowest sampled contrast for text and placeholder against solid computed backgrounds was 7.44 in light mode and 6.86 in dark mode. Texture and other dialogs remain unmeasured.

## Test results (cloud agent sandbox)

Bun 1.3.9. The focused six-file run before integration recorded 112 tests, zero failures. The expanded browser case caught the Stop button turning into a submit within the click. After giving those buttons distinct keys and preventing default, the case completed with 17 assertions. Lint found two label associations and two hook dependencies, fixed before rerunning. The first review invocation lacked the leading ./ required by Bun for a .browser.ts path.

Each row lists the run, exit code and command. All ran through the shared heavy queue.

~~~
targeted 0 env -u CLAUDECODE bun test tests/unit/wave-coach-look.test.tsx tests/unit/wave-coach.test.tsx tests/unit/tempo-chat-history.test.tsx tests/unit/tempo-chat-artifacts.test.tsx tests/unit/tempo-read-aloud.test.tsx tests/unit/tempo-universal-chat.test.tsx
photos 0 bun test /tmp/coachLook/tests/unit/pics.test.ts
install-final 0 bun install --frozen-lockfile
lint 1 bun run lint
typecheck 0 bun run typecheck
scan:forbidden-tech 0 bun run scan:forbidden-tech
scan:ram-only-audit 0 bun run scan:ram-only-audit
scan:design-tokens 0 bun run scan:design-tokens
check:notices 0 bun run check:notices
width 1 env -u CLAUDECODE bun test tests/unit/wave-coach-look.test.tsx
review 1 env -u CLAUDECODE bun test apps/web/components/flow/review.browser.ts
lint2 0 bun run lint
types2 0 bun run typecheck
final-pictures 0 bun test /tmp/coachLook/tests/unit/pics.test.ts
width2 0 env -u CLAUDECODE bun test tests/unit/wave-coach-look.test.tsx
review2 0 env -u CLAUDECODE bun test ./apps/web/components/flow/review.browser.ts
walk 1 env -u TZ TEMPO_WALK_AREAS=coach,capture,today bun scripts/tempo-walk.ts
all 1 env -u CLAUDECODE bun run test
build 0 env NEXT_PUBLIC_CONVEX_URL=https://example.convex.cloud bun run build
coach-only 0 env -u TZ TEMPO_WALK_AREAS=coach bun scripts/tempo-walk.ts
lint3 0 bun run lint
types3 0 bun run typecheck
review3 0 env -u CLAUDECODE bun test ./apps/web/components/flow/review.browser.ts
all2 1 env -u CLAUDECODE bun run test
walk2 1 env -u TZ TEMPO_WALK_AREAS=coach,capture,today bun scripts/tempo-walk.ts
forbidden-final 0 bun run scan:forbidden-tech
ram-final 0 bun run scan:ram-only-audit
tokens-final 0 bun run scan:design-tokens
notices-final 0 bun run check:notices
today-only 0 env -u TZ TEMPO_WALK_AREAS=today bun scripts/tempo-walk.ts
~~~

- The first combined walk reported 58 successful steps, eight failures and 56 dependent steps unrun. Today’s first-step database assertion at scripts/walk/today.ts L282 failed at both widths. The Chat route did not preload coach_settings. The fixture now models that omission. The intensity setting loads from the existing client when Settings opens. No other reads or writes changed.
- The Coach-only rerun with TZ unset recorded 52 successful steps, including all 17 Coach steps at each width. It uses local Postgres and fake answers. Additional Workspace JPGs in coach-look/ show the step, the answer and the pending memory card at both widths.
- Review browser rerun recorded 10 tests and no failures. Build, lint and typecheck each exited 0. First whole suite had four failures in the unit group. Two requested the practice wording “Live replies”, now restored. Two assert the old Empty markup in Agent Map.
- blocked: scope overflow tests/unit/wave-updates.test.tsx L156 and L159 expect a paragraph where the shared part now renders a shadcn Empty.
- Whole suite rerun after restoring the practice notice, including the browser suites, recorded 5,859 successful tests, 3 todo, 2 failures. Both are the Agent Map assertions above. The revised Coach fixture with the missing dial table and both language variants in Flow.test.tsx now succeed.
- Local walk environment uses TEMPO_WALK_WEB_PORT=3115, TEMPO_WALK_PG_PORT=55515, TEMPO_WALK_INSFORGE_PORT=47217, TEMPO_WALK_CONVEX_PORT=47218, PG_BIN=/usr/lib/postgresql/16/bin and no TZ. The shared runner launched the long commands sequentially. An earlier queue wait ended with signal 15 before any long command ran.
- Combined rerun recorded 117 successful steps including all 34 Coach and all 20 Capture steps. One Today request timed out at scripts/walk/today.ts L624 on desktop. Its four dependent steps were not run there. The small-day assertion from the first run succeeded at both widths.
- Rerun scans for dependencies, RAM-only audit and design tokens, plus notices, all exited 0. No baseline changes.
- The check tree has the wave tip at the time checks started, plus the required shared repairs. Later rooms and mailbox work through 2a5974d and later focus changes in craft-base were outside these runs.
- Today alone exited 0 with 68 successful steps, including the timed-out edit and all four dependents. The combined command itself exited 1.

## Change summary

git diff --stat 3cc6662..HEAD includes the requested shared merge and this report.

~~~
 apps/web/components/chat/ChatHistory.tsx           | 186 +++++++++---
 apps/web/components/chat/CoachThread.tsx           | 280 ++++++++++++++++++
 apps/web/components/chat/ReadAloudButton.tsx       |   6 +-
 apps/web/components/chat/UniversalChat.tsx         | 164 +++++++++--
 .../components/chat/openui/ChatOpenUiLibrary.tsx   |  12 +-
 apps/web/components/flow/Coach.tsx                 | 323 +++++++++++++--------
 apps/web/components/flow/areas/coach.css           | 173 +++++++++++
 apps/web/components/flow/reload.browser.ts         |   5 +
 apps/web/components/flow/ui.tsx                    |  21 +-
 apps/web/components/ui/progress.tsx                |  13 +-
 apps/web/components/ui/slider.tsx                  |  17 +-
 docs/specs/tempo-wave/coach-look.md                | 124 ++++++++
 docs/specs/tempo-wave/craft.md                     |   6 +-
 scripts/walk/coach.ts                              |  11 +-
 tests/unit/tempo-chat-artifacts.test.tsx           |   4 +-
 tests/unit/wave-coach-look.test.tsx                | 146 ++++++++++
 tests/unit/wave-parts.test.tsx                     | 256 +++++++++++++++-
 17 files changed, 1514 insertions(+), 233 deletions(-)
~~~

## UNKNOWN

CI=1 bunx playwright test --reporter=line requires port 3000 in playwright.config.ts. The assigned web port is 3115 and overrides are prohibited. No hosted checks, real model, physical phone, screen reader or independent review.
