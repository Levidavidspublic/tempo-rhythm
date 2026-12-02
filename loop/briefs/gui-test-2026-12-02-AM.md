[GUI-TEST] tempo-rhythm 2026-12-02

Preview URL tested: https://preview.tempoflow.dev

This is the integration preview named in docs/ENVIRONMENTS.md. Production hosts were not opened. No account was created, no mailto link was opened, and no payment was submitted.

Checked with Playwright 1.62.1 on headless Chrome 157, and with a desktop browser on the landing page and the sign-in page. Desktop viewport 1280. Mobile viewport 375. Run window 2026-12-02 03:30–03:32 UTC. GET /api/health returned 200 with ok true, service tempo-web, commit 6d9af79.

Main flows are from docs/APP-FLOW.md: public landing, magic-link sign-in and sign-up, terms, privacy, contact, then the signed-in loop (Today, brain dump, coach, plan, tasks, notes, calendar, habits).

| Flow | Result | What happened | Steps to reproduce | Expected |
| --- | --- | --- | --- | --- |
| Landing load | PASS | HTTP 200. Heading "A planner that won't shame you." Title "Tempo Flow — a planner that won't shame you". No console errors. | Open https://preview.tempoflow.dev/ | Public landing page loads. |
| Desktop section nav | PASS | Features, Coach, Pricing and Letter are real anchors. Clicks land on /#features, /#coach, /#pricing and /#letter. | On the landing page, click each header link. | In-page links scroll to those sections. |
| Hebrew landing | PASS | /?lang=he returns 200. html lang is he, dir is rtl, and the heading is Hebrew. | Open https://preview.tempoflow.dev/?lang=he | The language control switches the landing copy. |
| Sign-in page | PASS | HTTP 200. Heading "Sign in". Copy says there is no password and a link will be emailed. One email field and a "Send magic link" button. | Open https://preview.tempoflow.dev/sign-in | Magic-link sign-in form is shown. |
| Sign-in, empty email | PASS | The email field is required. The browser message is "Please fill out this field." The form does not submit. | On /sign-in, leave Email empty and press Send magic link. | An empty address is rejected. |
| Sign-in, send magic link | FAIL | After gui-loop-test@example.com, the page stays on /sign-in and says "We couldn't send the link yet. Please check your email and try again." POST /api/auth returns 400. The response says Resend could not send the sign-in email (422). | On /sign-in, enter gui-loop-test@example.com and press Send magic link. | The app asks the person to check their email for a sign-in link. |
| Sign-up page | PASS | HTTP 200. Heading "Create your account". Same email field and "Send magic link" button. Terms and Privacy links are on the page. Submit was not clicked here. | Open https://preview.tempoflow.dev/sign-up | Public create-account form is shown. |
| Terms | PASS | HTTP 200. Heading "Terms of use". The page says it is a draft of 16 October 2026. | Open https://preview.tempoflow.dev/terms | Public terms page loads. |
| Privacy | PASS | HTTP 200. Heading "Privacy". The page says it is a draft of 16 October 2026. | Open https://preview.tempoflow.dev/privacy | Public privacy page loads. |
| Contact | PASS | HTTP 200. Heading "Write to Amit." The only action is a mailto link. It was not opened. | Open https://preview.tempoflow.dev/contact | A public way to reach the builder is shown. |
| Signed-out app gate | PASS | /today, /brain-dump, /coach, /plan, /tasks, /notes, /journal, /calendar, /habits, /goals, /projects, /settings/profile, /billing, /templates and /search each return 200 and finish on /sign-in?next= that path. | While signed out, open any of those paths. | A signed-out visit goes to sign-in and keeps the next path. |
| About and changelog | PASS | /about and /changelog finish on /sign-in?next=%2Fabout and /sign-in?next=%2Fchangelog. | While signed out, open /about and /changelog. | APP-FLOW lists only a small public set. Other routes redirect to sign-in. |
| Landing links | PASS | Same-origin links on the landing page (/, /sign-in, /sign-up, /privacy, /terms, /contact, /?lang=en, /?lang=he) return 200. The four hash anchors exist. The mailto link was not opened. No landing link pointed at a production host. | On /, collect each link and request the preview-host ones. | Landing links resolve. |
| Keyboard, landing | PASS | Eight Tab stops move through the logo, Features, Coach, Pricing, Letter, EN, עב, and the dark-mode button. Each stop is visible and has a 2px solid outline. | On /, press Tab eight times. | Focus moves through the header controls and is visible. |
| Keyboard, sign-in | PASS | Tab order is the Tempo logo, the email field, Send magic link, then Create one. | On /sign-in, press Tab. | Focus reaches the email field and the submit button. |
| Mobile landing, 375px | PASS | No sideways overflow. documentElement scrollWidth and clientWidth are both 375. The heading, the beta line, Sign in, and Join the free beta are on screen. | Open / at a 375px viewport. | The landing page fits the width. |
| Mobile section nav, 375px | FAIL | Features, Coach, Pricing and Letter are in the DOM with width 0 and height 0. The measured controls are the logo, the language toggle, dark mode, Sign in, and Join the free beta. There is no menu button. | Open / at 375px and look for the section links. | The section links can be used on a phone. |
| Payment success page | FAIL | /success?lang=en is public, HTTP 200, html lang en. The heading is Hebrew, "התשלום התקבל בהצלחה" (the payment was received successfully). The body thanks the reader and says a Checkout ID can be used to verify a purchase. The Checkout ID line says none was received. No payment was made. | Open https://preview.tempoflow.dev/success?lang=en while signed out. | A success page does not announce a received payment when no checkout id is present, and the copy matches the page language. |
| Today, brain dump, coach, plan, tasks, notes, calendar, habits | UNKNOWN | Each path redirects to sign-in. The screens behind sign-in were not opened. | Sign in, then open each path. | The signed-in daily loop can be used. |
| Billing checkout | UNKNOWN | /billing redirects to sign-in. No payment control was used. | Sign in and open /billing. | Plan and billing can be reviewed without an unexpected charge. |

Console errors

- Page loads in this run logged no console errors.
- After the fake magic-link submit on /sign-in, the console logged: Failed to load resource: the server responded with a status of 400.

Failed requests

- POST https://preview.tempoflow.dev/api/auth returned 400 during the magic-link submit. The response error text says Resend could not send the sign-in email (422).
- No other response was 400 or higher. No request failed on its own.

UNKNOWN

- Signed-in Today, brain dump, coach, plan, tasks, notes, calendar, habits, settings, and billing. The magic-link send failed, so this run had no session.
- Sign-up was not submitted. The page uses the same "Send magic link" control as sign-in. Whether that button fails the same way on /sign-up was not clicked.
- About and changelog content after sign-in.
- Whether a phone user can reach Features, Coach, Pricing and Letter by scrolling. The header links themselves are not usable at 375px.
- Autosana was not used. Connecting it needs Amit.
- Basic Memory is not available in this run, so no session note was stored.
