# Tempo cloud preview journeys

The runner uses the two existing InsForge browser specs in a clean Tempo checkout. It accepts a trusted same-repository PR into integration or the stable integration preview. The repo’s Hostinger resolver and health check must match the checkout SHA before and after Playwright.

## Inputs

Run on Linux with Node 20+, Python 3 with Linux memfd support, the checkout’s frozen dependencies, and its Playwright Chromium installation. Start in the root of a reviewed checkout at the exact head. The runner can live in a separate checkout. Both journeys require the actual invite-only InsForge fixture.

- Set `TEMPO_E2E_STORAGE_STATE` to the absolute path of the operator-provisioned Playwright state for that preview origin. The runner requires a regular file owned by its OS user with no group or world access. Supply it from the approved secret mechanism without printing or checking it in.
- Set `TEMPO_E2E_FIXTURE_UID` to the expected InsForge user ID for that same fixture account. The real refresh endpoint must return that ID before testing proceeds. Playwright receives the post-refresh state, including rotated cookies, through a sealed anonymous Linux memory file. The mounted fixture is read-only. A future run needs a fresh mount if the provider invalidated the original refresh token.
- The fixture must be approved for testing. The Notes journey creates and edits one persistent test note per successful run. The onboarding journey expects an account that already completed setup.

## Run

Use `node /path/to/tempo-cloud-preview/run.mjs notes 2155` from the Notes checkout. From the onboarding checkout, use `node /path/to/tempo-cloud-preview/run.mjs onboarding 2157`. Replace the PR number with `integration` after the relevant spec has landed there. Each target has its own origin-bound fixture.

Success emits the journey, preview origin, full revision, and two passed tests. Missing or wrong-account sessions, skipped tests, timeouts and wrong revisions all fail. The private runner suppresses child output and disables traces, screenshots and video.

## Coverage verified

The Notes spec reopens an unsaved tab draft, creates a note, edits it, reloads and reopens it from the list. The quick onboarding spec verifies the planner return URL and the nested onboarding fallback for a returning account.

On a Linux VPS, the installed Playwright 1.62.1 discovered both Notes tests at `2947c579e7cc60995217987c7a03a89bfeeb2aa5` and both onboarding tests at `61999e709530ecead0699eca7dc9b8e1e5dcc6d4`. The runner refused missing state for both. Direct Playwright attempts without a fixture produced skipped tests, and the packaged reporter returned failure for each suite. The public refresh endpoint returned HTTP 401 on both origins without a cookie. Authenticated journey execution awaits the approved fixture.

## Attended cloud browser

Use an operator-visible Linux cloud desktop with a private display and installed Chromium. The operator types the real account email and OTP in Tempo's own sign-in page. The runner never reads the OTP or opens an inbox. It checks the authenticated UID before taking product actions. The attended runner starts fresh browser contexts and keeps their sessions in memory only.

**First setup.** Set `TEMPO_E2E_FIXTURE_UID` to a designated approved account that has never completed setup. From the onboarding checkout, run `node /path/to/tempo-cloud-preview/attended.mjs first-setup 2157`. The operator signs in once. The runner enters the fixture display name, submits all five screens, verifies the requested planner after reload, then revisits onboarding to verify returning users resume the planner. Successful completion consumes the fresh-account condition. Do not reset or reuse a real user's profile to repeat this test.

**Private notes.** Set `TEMPO_E2E_FIXTURE_UID` and `TEMPO_E2E_SECOND_UID` to two different designated accounts approved for the preview, with setup complete. From the Notes checkout, run `node /path/to/tempo-cloud-preview/attended.mjs private-notes 2155`. This creates exactly two uniquely marked notes on a successful run. A signs in, B signs in in another window, and each writes and reloads one note. Each user's own note must appear in the normal note list, with the other's absent. A then clicks **Sign out**. The real server must return 401 and the protected notes page must redirect to sign-in. A signs in again by OTP and reopens the edited note from the list.

After checking the lists, each fixture opens the other fixture's just-created test link. The product must display **Page not found** and **All pages**, without a load-error alert or editor. Each user then reopens their own note through the list and checks the edited text. Only those two deliberately shared test links are used.

The runner accepts separate PRs while they host different features. Run against `integration` once those features and the profile sign-out control are present on the stable preview. The attended flows report the last completed stage, never a pass for an incomplete journey. A privately reachable display, approved accounts, OTP delivery, and a preview with working sign-out are runtime prerequisites. No hosted attended pass is claimed.
