[GUI-TEST] tempo-rhythm 2026-11-29

Preview URL tested: https://preview.tempoflow.dev

This is the integration preview named in `docs/ENVIRONMENTS.md`. Only that host was opened. `GET /api/health` returned 200: `{"ok":true,"service":"tempo-web","proof":"P-CLAUDE","commit":"6d9af79"}`. That commit is `6d9af79b` (2026-11-28 16:27 UTC). `origin/integration` at test time was `172d3970` (2026-11-29), one commit ahead. The preview commit is an ancestor of integration.

Tested with Playwright 1.62.1, headless Chrome, at 1280×800 and 375×812, plus a desktop Chrome walk of the same host. No payment was submitted. The contact mailto stayed closed. The create-account form was left unsent. Magic-link submits used `gui-loop-20261129@example.com` only.

| Flow | PASS or FAIL | What happened | Steps to reproduce | Expected |
|---|---|---|---|---|
| Landing | PASS | HTTP 200. Heading: "A planner that won't shame you." Sign in, Sign up, and Join the free beta are visible. | Open `/`. | The public landing page loads. |
| Landing sections | PASS | Features, Coach, Pricing, and Letter each set the hash to `#features`, `#coach`, `#pricing`, and `#letter`, and the matching element sat at the top of the viewport. | On `/`, click those header links. | Each link reaches its section. |
| Hebrew landing | PASS | `/?lang=he` loaded with `lang="he"` and `dir="rtl"`. Heading: "אפליקציית תכנון שלא מביישת אותך." | Open `/?lang=he`. | The landing page can be read in Hebrew, right to left. |
| Sign-in page | PASS | HTTP 200. Heading "Sign in". Email field and "Send magic link". No password field. | Open `/sign-in`. | Magic-link sign-in, no password. |
| Sign-in validation | PASS | `not-an-email` left the field invalid (`validity.valid` false) and the page stayed on `/sign-in`. | On `/sign-in`, submit `not-an-email`. | The browser blocks an invalid email. |
| Send magic link | FAIL | The page stayed on Sign in and showed "We couldn't send the link yet. Please check your email and try again." `POST /api/auth` returned 400. The body said `Resend: could not send the sign-in email (422)`. "Check your email" did not appear. | Open `/sign-in`, enter `gui-loop-20261129@example.com`, press Send magic link. | The page shows "Check your email". |
| Create account page | PASS | HTTP 200. Heading "Create your account". Email field and Send magic link are present. The form was left unsent. | Open `/sign-up`. | A magic-link create-account form, no password. |
| Terms | PASS | HTTP 200. Heading "Terms of use". The page says it is a draft. | Open `/terms`. | The public terms page loads. |
| Privacy | PASS | HTTP 200. Heading "Privacy". The page says it is a draft. | Open `/privacy`. | The public privacy page loads. |
| Contact | PASS | HTTP 200. Heading "Write to Amit." A mailto link is shown. It was left closed. | Open `/contact`. | A public contact page, with no message sent. |
| Payment success page | FAIL | HTTP 200 with no checkout id. The heading says the payment was received (`התשלום התקבל בהצלחה`). The Checkout ID line says none was received (`לא התקבל Checkout ID`). | Open `/success` with no query. | A direct visit with no checkout should not say a payment was received. |
| Coming soon | PASS | HTTP 200. Heading: "Find your rhythm. Get things done. Don't burn out." | Open `/coming-soon`. | The coming-soon page loads. |
| Health | PASS | HTTP 200 and `"ok": true`. | `GET /api/health`. | The preview health check answers ok. |
| Signed-out app gate | PASS | These routes all ended on `/sign-in` and kept `next` set to the path: `/today`, `/brain-dump`, `/coach`, `/plan`, `/tasks`, `/notes`, `/journal`, `/calendar`, `/habits`, `/projects`, `/insights`, `/search`, `/settings/profile`, `/billing`, `/onboarding`, `/about`, `/changelog`. | Open each path while signed out. | A signed-out visit goes to sign-in and keeps the return path. |
| Keyboard focus | PASS | Tab on Sign in reached the Tempo link, the email field, Send magic link, and Create one. Each showed a 2px solid outline. A desktop walk also saw the email ring and a faint ring on the button. | On `/sign-in`, press Tab. | Focus is visible on the controls. |
| Mobile 375px | PASS | Landing and Sign in loaded. `scrollWidth` was 375, so the page did not scroll sideways. In the top 900px the visible controls are the logo, EN, עב, Sign in, and Join the free beta. The header Features, Coach, Pricing, and Letter links have no box at this width. | Set the viewport to 375×812 and open `/` and `/sign-in`. | The page is usable on a phone width without sideways scrolling. |
| Public links | PASS | The browser opened `/sign-in`, `/terms`, `/privacy`, and `/contact` from the landing page. Curl followed `/`, `/sign-in`, `/sign-up`, `/terms`, `/privacy`, `/contact`, `/about`, `/changelog`, `/success`, and `/coming-soon` and each finished at HTTP 200 on the preview host. Mailto links were left closed. | Open the landing page and request each same-host link. | Public links resolve on the preview host. |

## Console errors

One console error, on `/sign-in`, during the magic-link submit: `Failed to load resource: the server responded with a status of 400`. No page JavaScript exceptions.

## Failed requests

- `POST https://preview.tempoflow.dev/api/auth` → 400, on `https://preview.tempoflow.dev/sign-in`, while sending the magic link. Server text: `Resend: could not send the sign-in email (422)`.

No other preview response was 400 or higher during the browser walk. A later Playwright `APIRequestContext` got `ECONNREFUSED` for a few preview URLs. Curl and the browser both reached those same URLs, so that refusal is not counted as a site failure.

## UNKNOWN

- Signed-in flows were not reached. The magic link was not delivered, and there is no guest entry. Not tested after sign-in: Today quick-add and tick, brain dump, coach, plan, tasks, notes, journal, calendar, habits, goals, projects, insights, settings, templates, search, and billing. No payment was attempted.
- Whether a deliverable address would get a magic link. Only `example.com` was submitted. Resend returned 422 for that address.
- Whether the one-commit gap between the preview health commit and `origin/integration` is expected deploy lag.
- Autosana MCP was not connected. Deeper GUI coverage through it is still a later step for Amit.
