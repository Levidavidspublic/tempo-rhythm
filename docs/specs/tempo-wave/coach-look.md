# Coach in the Workspace

Builder evidence for wave4/tempo-coach-look from 3cc6662. Independent review and the integration decision belong to the reviewers. All work was local (WALK). No deployment, live service, paid answer or backend change.

## What to inspect

| Bar | Implementation and evidence |
| --- | --- |
| B1 | Both Workspace registry entries resolve to Coach. Opening a chat renders all returned turns and restores proposals through the original calls. The browser fixture opens 60 messages. The walk exercises memory proposals, forget, corrections, stuck steps, Reject and Undo. Shared ProposalCard still owns Accept, Edit, Reject and Undo. The two shell links remain. |
| B2 | CoachThread uses Message and MessageContent. Only the user bubble has a fill. A footer gives the effort, sources when present, personal key when used and the reading action. The fixture checks that the private model name stays out of the reply. |
| B3 | The test checks the bounding box, Hebrew Shift+Enter and Enter, a fresh document at the other address and failure recovery. The draft stays in tab session storage under the account and practice mode. A storage error is stated. The dial and model choice are in Coach Settings. Read answers aloud is in Settings. |
| B4 | One controller guards each ask. Waiting lasts until response headers. Answering covers reading the body. Stopping aborts the client request. A failed or stopped turn keeps the message and offers one retry. The server sends a single JSON answer, so the answering state can be brief and there are no partial tokens to display. Stopping cannot guarantee that server work stops. |
| B5 | Your chats opens search, active chats, archive and restore. Older reveals 12 more at a time in each list. Titles omit a truncated last word. Rename stores up to five words per account and chat on this device. Server search still uses the original text. |
| B6 | In short windows the page scrolls. In taller windows the message area scrolls. A reader more than 24 pixels from the end stays in place. New answer below returns to the end. |
| B7 | The same component is mounted in a 380 px parent, a 1366 px page and a 390 px viewport in wave-coach-look. Shell integration beside Today needs the shell owner. |
| B8 | A sentence and three buttons open a step, a local action or grounding. Practice replaces the online step with the intensity control. |

## Before and after at both widths

The original JSX and English string inventory is in the external picture folder in inventory.md. Both widths use the same controls. Small day does not branch in either screen.

- Coach’s introduction now sits above the three starting actions. “Chat with Tempo” becomes the open composer. “I’m stuck” opens the task picker, Something else, the optional obstacle, first step, duration, Done so far, Done, next step, Make it smaller and That’s enough for now. A selected task opens this immediately.
- “I feel overwhelmed” still offers the ten-second grounding exercise and Return. The unavailable microphone is hidden. Tracking moved to Settings. Crisis words still replace all actions with the emergency text and Clear text.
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

## Fix round 1

WALK on wave4/tempo-coach-look. Started at 8793133. Merged b54a7fd locally in be648e6 without conflicts. The merge includes the shared parts and Agent Map assertion repairs. No remote, schema, operation or dependency changes by this builder. Independent review is pending.

### Changes to the bar and control inventory

- B1 and M3. Crisis help still exposes only Clear text. The hidden conversation keeps its card instances. The browser test checks edited memory text and an accepted card with Undo after clearing. The Coach walk now also checks the accepted status and Undo immediately after help.
- B2 and S6. The line under an answer gives known sources, effort and personal key use. It no longer guesses that a reply used this chat.
- B3, M2, S4 and S7. The composer uses the Workspace draft store, which clears on exit or session invalidation. It follows the existing two-hour reload policy and keeps practice in memory. An outstanding question appears only in the thread. Failure or Stop restores the original text. Send and Stop return focus to Message. A persistent atomic polite region receives the complete answer once on success. Opening history never populates it.
- B4 and M1. The server sentence precedes “Your message is still here.” Budget, invalid input and invalid model errors have no retry. Budget offers Add your own key, which opens the existing AI providers screen. Offline and stopped requests keep Try again. The server-side duplicate after an interrupted save remains with the lead.
- B5, M4 and S9. A 200-turn open says “This chat opens with the latest 200 messages.” The list says “Search finds older chats.” only at its 200-row end outside search. The server gives no total or continuation flag. These words describe the limit without asserting that a 201st record exists. Shorter results omit both lines. Names are grouped by local day. Rename and Archive appear on hover or keyboard focus and remain visible on touch. The name field explains that search uses the original words.
- B6 and S5. Fresh Send follows the question to the end. Scrolling up while waiting still leaves the reader in place. The existing retry test retains the scroll-position and New answer below checks.
- B7, S3 and S10. Short windows let the content scroll. The notice fixture with compiled CSS measures 200 px of reading space at 390 × 500 and 683 × 384. At 390 × 844 the composer ends at 768 and the dock starts at 780 with a Reload notice. The browser fixture also covers a 380 px parent.
- B8, S1 and S8. Settings and Voice temporarily hide the stuck form and restore the obstacle, current step and Done so far. The action panel explains why Send is off and returns to messages after saving. Quick is plain text with its arrow. The textarea has one outer focus ring. Voice status is smaller, enabled Send uses the accent, and secondary actions in Settings, Add and Draft use less framing.

### Browser evidence

The new cases failed before implementation. The long-message alert omitted the reason, Send lost focus, the live-region observer recorded zero replies, Clear text lost the edit, and no search hint appeared after Older. The initial 200-row fixture had unstable ordering. Fixed timestamps put the same chat first at every hour. The existing two “Small steps” locators now require exact text so they identify the visible answer separately from the prefixed announcement. No assertions were removed. The first two focused runs timed out in the history case. Playwright logging showed Chromium hanging at the fifth process launch. Reusing one process with isolated browser contexts resolved it. All 132 tests in seven files completed, including the 200-row case.

New pictures are outside the repository in coach-look/fix1-index.html, with the original after pictures beside the new views and drawing. The notice pictures use a simulated notice and dock. The fixture uses local replies. No physical phone, actual zoom, speech hardware, real model or paid budget was used.

### Test results (cloud agent sandbox)

Bun 1.3.9. The shared heavy queue ran one command at a time for this branch. Port assignments were web 3115, Postgres 55515, InsForge 47217 and Convex stub 47218 with PG_BIN=/usr/lib/postgresql/16/bin. The Coach walk unsets TZ. The separate CI Playwright launcher requires port 3000. That port is outside the route and overriding its base URL is prohibited.

- Frozen install, lint, typecheck, forbidden tech, RAM-only audit, design tokens, notices and build each exited 0. Review browser ran 10 tests with zero failures. Focused tests ran 132 with zero failures. The two existing answer selectors are at tests/unit/wave-coach-look.test.tsx lines 117 and 153.
- The first walk timed out waiting for the desktop forget answer. The phone check then found the same test fact in the other account. The second walk timed out during a desktop validation POST before fixture cleanup. Its phone check then found an existing test memory. The third walk used the same code and a fresh local database. It exited 0 with all 52 steps, including all 17 Coach steps at each width. Both widths verified saved state and Undo after Clear text. The six corresponding Workspace pictures start with fix1-1280 or fix1-390.
- The first whole suite exited 0 with 5,914 successful tests, 3 existing TODOs and zero failures. The count sums the separate Bun test processes.
- The final whole suite after the clean walk also exited 0 with 5,914 successful tests, 3 existing TODOs and zero failures. No changes to tests or implementation between the two whole runs.
- The empty box measured 106 px on desktop and 121 px on phone. The minimal fixture measured zero horizontal overflow at both widths. Lowest sampled solid-background contrast was 7.44 in light mode and 6.86 in dark mode.

Commands below include intended red runs and reruns. The columns are run name, exit code and command.

~~~
install 0 bun install --frozen-lockfile
red 1 env -u CLAUDECODE bun test tests/unit/wave-coach-look.test.tsx
redLimits 1 env -u CLAUDECODE bun test tests/unit/wave-coach-look.test.tsx -t history limits|one announcement
focused 1 env -u CLAUDECODE bun test tests/unit/wave-coach-look.test.tsx tests/unit/wave-coach.test.tsx tests/unit/tempo-chat-history.test.tsx tests/unit/tempo-source-search.test.tsx tests/unit/tempo-chat-artifacts.test.tsx tests/unit/tempo-read-aloud.test.tsx tests/unit/tempo-universal-chat.test.tsx
lint 0 bun run lint
typecheck 0 bun run typecheck
scan:forbidden-tech 0 bun run scan:forbidden-tech
scan:ram-only-audit 0 bun run scan:ram-only-audit
scan:design-tokens 0 bun run scan:design-tokens
check:notices 0 bun run check:notices
review 0 env -u CLAUDECODE bun test ./apps/web/components/flow/review.browser.ts
photos 0 env STAGE=fix1-after bun test /tmp/fixcoach/tests/unit/pics.test.ts
focused2 1 env -u CLAUDECODE DEBUG=pw:api bun test tests/unit/wave-coach-look.test.tsx tests/unit/wave-coach.test.tsx tests/unit/tempo-chat-history.test.tsx tests/unit/tempo-source-search.test.tsx tests/unit/tempo-chat-artifacts.test.tsx tests/unit/tempo-read-aloud.test.tsx tests/unit/tempo-universal-chat.test.tsx
focused3 0 env -u CLAUDECODE bun test tests/unit/wave-coach-look.test.tsx tests/unit/wave-coach.test.tsx tests/unit/tempo-chat-history.test.tsx tests/unit/tempo-source-search.test.tsx tests/unit/tempo-chat-artifacts.test.tsx tests/unit/tempo-read-aloud.test.tsx tests/unit/tempo-universal-chat.test.tsx
lint-final 0 bun run lint
typecheck-final 0 bun run typecheck
scan:forbidden-tech-final 0 bun run scan:forbidden-tech
scan:ram-only-audit-final 0 bun run scan:ram-only-audit
scan:design-tokens-final 0 bun run scan:design-tokens
check:notices-final 0 bun run check:notices
photos-final 0 env STAGE=fix1-after bun test /tmp/fixcoach/tests/unit/pics.test.ts
review-final 0 env -u CLAUDECODE bun test ./apps/web/components/flow/review.browser.ts
walk 1 env -u TZ TEMPO_WALK_AREAS=coach bun scripts/tempo-walk.ts
walk2 1 env -u TZ TEMPO_WALK_AREAS=coach bun scripts/tempo-walk.ts
build 0 env NEXT_PUBLIC_CONVEX_URL=https://example.convex.cloud bun run build
all 0 env -u CLAUDECODE bun run test
walk3 0 env -u TZ TEMPO_WALK_AREAS=coach bun scripts/tempo-walk.ts
all-final 0 env -u CLAUDECODE bun run test
~~~

### Scope

The full comparison includes the required shared merge. The builder's changes since be648e6 are limited to the five Coach and chat implementation files, scripts/walk/coach.ts, tests/unit/wave-coach-look.test.tsx and this specification.

~~~
git diff --stat 3cc6662..HEAD
 apps/web/components/chat/ChatHistory.tsx           | 219 ++++++---
 apps/web/components/chat/CoachThread.tsx           | 309 ++++++++++++
 apps/web/components/chat/ReadAloudButton.tsx       |   6 +-
 apps/web/components/chat/UniversalChat.tsx         | 179 +++++--
 .../components/chat/openui/ChatOpenUiLibrary.tsx   |  12 +-
 apps/web/components/flow/Coach.tsx                 | 347 ++++++++-----
 apps/web/components/flow/areas/coach.css           | 242 +++++++++
 apps/web/components/flow/areas/rooms.css           | 153 ++++++
 apps/web/components/flow/reload.browser.ts         |   5 +
 apps/web/components/flow/ui.tsx                    |  90 +++-
 apps/web/components/rooms/AgentSetup.tsx           | 231 +++++++++
 apps/web/components/rooms/AgentStrip.tsx           |  41 +-
 apps/web/components/rooms/ApprovalCard.tsx         |  70 ++-
 apps/web/components/rooms/RoomBrief.tsx            |  49 +-
 apps/web/components/rooms/RoomComposer.tsx         |  34 +-
 apps/web/components/rooms/RoomList.tsx             |   4 +-
 apps/web/components/rooms/RoomView.tsx             |  37 +-
 apps/web/components/ui/checkbox.tsx                |   2 +-
 apps/web/components/ui/progress.tsx                |  13 +-
 apps/web/components/ui/radio-group.tsx             |   2 +-
 apps/web/components/ui/slider.tsx                  |  17 +-
 apps/web/components/ui/switch.tsx                  |   2 +-
 apps/web/lib/ai/fakes/rooms.ts                     |  12 +-
 apps/web/lib/i18n-groups/rooms.ts                  |   5 +-
 apps/web/lib/rooms/apps.ts                         |  22 +
 apps/web/lib/rooms/brief.ts                        |  18 +
 apps/web/lib/rooms/needs-you.ts                    |   4 +
 apps/web/lib/server/ops/flow/rooms.ts              |  20 +-
 apps/web/lib/server/ops/room-adapters/builtin.ts   | 129 ++++-
 apps/web/lib/server/ops/room-adapters/executor.ts  |  14 +-
 apps/web/lib/server/ops/room-apps.ts               | 109 +++++
 apps/web/lib/server/ops/room-brief.ts              |  23 +-
 apps/web/lib/server/ops/rooms-db.ts                |   4 +
 apps/web/lib/server/ops/rooms.ts                   |  71 ++-
 docs/contracts/tempo-status.md                     |  30 +-
 docs/specs/tempo-wave/coach-look.md                | 253 ++++++++++
 docs/specs/tempo-wave/craft.md                     |   8 +-
 docs/specs/tempo-wave/link.md                      |  17 +-
 docs/specs/tempo-wave/rooms.md                     | 538 +++++++++++++++++++++
 .../migrations/20261225110000_rooms-agent-apps.sql | 171 +++++++
 insforge/tests/rooms-wave3.sql                     |  87 ++++
 insforge/undo/rooms_agent-apps.sql                 |  11 +
 scripts/link/check.ts                              |  63 +++
 scripts/link/front.ts                              | 137 +++++-
 scripts/link/insforge.ts                           |   2 +
 scripts/link/state.ts                              |   4 +-
 scripts/tempo-link.ts                              |  12 +-
 scripts/walk/coach.ts                              |  15 +-
 scripts/walk/parts.ts                              |  33 ++
 scripts/walk/rooms.ts                              | 295 ++++++++++-
 tests/unit/tempo-chat-artifacts.test.tsx           |   4 +-
 tests/unit/tempo-link.test.ts                      | 327 +++++++++++++
 tests/unit/wave-coach-look.test.tsx                | 313 ++++++++++++
 tests/unit/wave-parts.test.tsx                     | 397 ++++++++++++++-
 tests/unit/wave-rooms.test.tsx                     | 537 ++++++++++++++++++++
 tests/unit/wave-updates.test.tsx                   |  51 +-
 56 files changed, 5427 insertions(+), 373 deletions(-)
~~~

## Join with the clock

WALK on wave4/tempo-coach-look. Base 2d57f44. Merged the reviewed clock 92f66a8 at 8165a35, then proto/tempo-wave-20261223 (c223d81) at 47165ff. The two conflict resolutions add just one device-zone lookup per request to the reviewed UI. No shell or backend edits outside the merges. No push.

- B1–B4. Send and Try again share the abortable request path. Each reads the device zone again. I’m stuck reads it on each step. The server chooses the zone and stamps a single dated clock line at provider send time. Draft an action offers local review and save. Opening it makes no model request. The fourth browser case writes there and uses Back to messages and Send. Find a skill is a keyword search. No new request or automatic sharing of draft text was added.
- B3 and B8. Removed the microphone, unavailable notice and Use text. Settings contains the existing Read answers aloud switch and Focus & time link. Answer-level reading stays in place. Add and Settings keep the obstacle, current step and Done so far. Waiting turns off Draft an action and explains why. An answer arriving under a panel adds New answer beside the return button.
- B5–B7. The last Older focuses the last chat in its list. Clear text focuses Message. Short windows use the enclosing scroll area for the composer, saved chats and New answer below. The empty layout uses less space above the composer. The shared two-hour draft policy stays as reviewed.
- Test change in wave-coach-look.test.tsx, original lines 255–256. The removed Voice and Use text clicks now go through Settings, the read-aloud preference and Back to step. The same step and completed-step checks also run after Add twice. The other test files stayed unchanged. The original six files passed together before the microphone change.
