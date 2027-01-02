import { afterAll, beforeEach, expect, mock, test } from "bun:test";
import type { useAuthActions as useConvexAuthActions } from "@convex-dev/auth/react";
import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { Children, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { DataBackend } from "../backend-flag";
import { PAIRING_RECOVERY_QUERY } from "./paired-entry";
import type { InsforgeSession } from "./session";

const realModules = {
  "@convex-dev/auth/react": { ...(await import("@convex-dev/auth/react")) },
  "convex/react": { ...(await import("convex/react")) },
  "next/navigation": { ...(await import("next/navigation")) },
  "@/app/sign-in/insforge-actions": { ...(await import("@/app/sign-in/insforge-actions")) },
  "@/lib/backend-flag": { ...(await import("@/lib/backend-flag")) },
  "@/lib/insforge/session": { ...(await import("@/lib/insforge/session")) },
};
const requestCode =
  mock<(typeof realModules)["@/app/sign-in/insforge-actions"]["requestInsforgeOtp"]>();
const verifyCode =
  mock<(typeof realModules)["@/app/sign-in/insforge-actions"]["verifyInsforgeOtp"]>();
type ConvexSignIn = ReturnType<typeof useConvexAuthActions>["signIn"];
const signIn = mock<ConvexSignIn>(async () => ({ signingIn: false }));
const useConvexAuth = mock(() => ({ isAuthenticated: false, isLoading: false }));
const signOut = mock(async () => {});
const useAuthActions = mock(() => ({ signIn, signOut }));
const useInsforgeSession = mock<() => InsforgeSession>();
const signOutInsforge = mock(async () => {});
const push = mock<(href: string) => void>();
const replace = mock<(href: string) => void>();
let searchParams = new URLSearchParams();

function setBackend(backend: DataBackend) {
  const flagModule = { ...realModules["@/lib/backend-flag"] };
  flagModule.DATA_BACKEND = backend;
  mock.module("@/lib/backend-flag", () => flagModule);
}

mock.module("@convex-dev/auth/react", () => ({
  ...realModules["@convex-dev/auth/react"],
  useAuthActions,
}));
mock.module("convex/react", () => ({ ...realModules["convex/react"], useConvexAuth }));
mock.module("next/navigation", () => ({
  ...realModules["next/navigation"],
  useRouter: () => ({ push, replace }),
  useSearchParams: () => searchParams,
}));
mock.module("@/app/sign-in/insforge-actions", () => ({
  requestInsforgeOtp: requestCode,
  verifyInsforgeOtp: verifyCode,
  signOutInsforge,
}));
mock.module("@/lib/insforge/session", () => ({
  ...realModules["@/lib/insforge/session"],
  useInsforgeSession,
}));

const { default: SignInPage } = await import("@/app/sign-in/page");
const { default: SignUpPage } = await import("@/app/sign-up/page");
const { default: VerifyPage } = await import("@/app/sign-in/verify/page");
const {
  clearPendingInsforgeOtp,
  finishInsforgeSignIn,
  getPendingInsforgeOtp,
  getPostAuthDestination,
  requestInsforgeCode,
  sendConvexMagicLink,
  SignInForm,
  SignInErrorMessage,
  startInsforgeSignIn,
} = await import("@/components/auth/SignInForm");

beforeEach(() => {
  setBackend("insforge");
  searchParams = new URLSearchParams({ next: "/tasks?view=week" });
  clearPendingInsforgeOtp();
  requestCode.mockReset().mockResolvedValue({ status: "requested" });
  verifyCode.mockReset().mockResolvedValue({ status: "verified" });
  signIn.mockClear();
  signOut.mockClear();
  useConvexAuth.mockReset().mockReturnValue({ isAuthenticated: false, isLoading: false });
  useAuthActions.mockClear();
  useInsforgeSession.mockReset().mockReturnValue({ status: "signedOut" });
  signOutInsforge.mockClear();
  push.mockClear();
  replace.mockClear();
});

afterAll(() => {
  clearPendingInsforgeOtp();
  for (const [path, real] of Object.entries(realModules)) mock.module(path, () => real);
});

test("InsForge renders OTP on the page and in the modal without calling Convex auth hooks", () => {
  const page = renderToStaticMarkup(createElement(SignInPage));
  const modal = renderToStaticMarkup(createElement(SignInForm, { variant: "modal" }));
  expect(page).toContain("Request sign-in code");
  expect(page).toContain('id="sign-in-email"');
  expect(modal).toContain("Request sign-in code");
  expect(modal).not.toContain("Send magic link");
  expect(useConvexAuth).not.toHaveBeenCalled();
  expect(useAuthActions).not.toHaveBeenCalled();
});

test("InsForge holds partial sign-in on a recovery screen without exposing the identity", () => {
  useInsforgeSession.mockReturnValue({
    status: "signedIn",
    uid: "test-user",
    email: "tester@example.test",
  });
  const page = renderToStaticMarkup(createElement(SignInPage));
  expect(page).toContain("requires a second sign-in");
  expect(page).toContain("Use a different email");
  expect(page).not.toContain("tester@example.test");
  expect(page).not.toContain("test-user");
  expect(page).not.toContain("Continue to Tempo");
  expect(requestCode).not.toHaveBeenCalled();
  expect(signIn).not.toHaveBeenCalled();
  expect(signOutInsforge).not.toHaveBeenCalled();
});

test("InsForge waits for Convex session status before offering continuation", () => {
  useInsforgeSession.mockReturnValue({ status: "signedIn", uid: "test-user", email: "" });
  useConvexAuth.mockReturnValue({ isAuthenticated: false, isLoading: true });
  const page = renderToStaticMarkup(createElement(SignInPage));
  expect(page).toContain("Checking your sign-in");
  expect(page).not.toContain("requires a second sign-in");
  expect(page).not.toContain("Continue to Tempo");
});

test("a browser with both sessions can explicitly continue only to an in-app destination", () => {
  useInsforgeSession.mockReturnValue({ status: "signedIn", uid: "test-user", email: "" });
  useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
  const page = renderToStaticMarkup(createElement(SignInPage));
  expect(page).toContain("Continue to Tempo");
  expect(page).toContain('href="/tasks?view=week"');
  expect(page).toContain("Use a different email");

  searchParams = new URLSearchParams({ next: "//outside.example" });
  const unsafeDestination = renderToStaticMarkup(createElement(SignInPage));
  expect(unsafeDestination).toContain('href="/today"');
  expect(unsafeDestination).not.toContain("outside.example");
});

test("a rejected pairing offers a reset and never offers the protected destination again", () => {
  useInsforgeSession.mockReturnValue({
    status: "signedIn",
    uid: "test-user",
    email: "tester@example.test",
  });
  useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
  searchParams.set(PAIRING_RECOVERY_QUERY, "1");

  const page = renderToStaticMarkup(createElement(SignInPage));
  expect(page).toContain("one approved account");
  expect(page).toContain("Restart both sign-ins");
  expect(page).not.toContain("Continue to Tempo");
  expect(page).not.toContain("/tasks?view=week");
  expect(page).not.toContain("tester@example.test");
  expect(signOut).not.toHaveBeenCalled();
  expect(signOutInsforge).not.toHaveBeenCalled();
});

const nonOtpBackends: DataBackend[] = ["convex", "firebase"];

test.each(nonOtpBackends)("%s keeps magic links on the page and in the modal", (backend) => {
  setBackend(backend);
  const page = renderToStaticMarkup(createElement(SignInPage));
  const modal = renderToStaticMarkup(createElement(SignInForm, { variant: "modal" }));
  expect(page).toContain("Send magic link");
  // This way cannot tell new people from old ones, so the plain form asks everyone, and the box starts empty.
  for (const html of [page, modal]) {
    const box = /<input[^>]*id="age-statement"[^>]*>/.exec(html)?.[0];
    expect(box).toContain("required");
    expect(box).not.toContain("checked");
  }
  expect(page).toContain("/sign-up?next=%2Ftasks%3Fview%3Dweek");
  expect(modal).toContain("Send magic link");
  expect(useConvexAuth).toHaveBeenCalledTimes(1);
  expect(useAuthActions).toHaveBeenCalledTimes(2);
  expect(requestCode).not.toHaveBeenCalled();
  expect(() => renderToStaticMarkup(createElement(VerifyPage))).toThrow("NEXT_REDIRECT");
});

test("the older backend takes no new accounts, because its server cannot keep the age statement", () => {
  setBackend("convex");
  for (const variant of ["page", "modal"] as const) {
    const html = renderToStaticMarkup(createElement(SignInForm, { variant, flow: "sign-up" }));
    expect(html).toContain("New accounts can’t be made on this site.");
    expect(html).not.toContain("<input");
    for (const phone of ["101", "1201"]) expect(html).toContain(`href="tel:${phone}"`);
  }
});

test("sign-up passes a canonical in-app destination to its form", () => {
  searchParams = new URLSearchParams({ next: "/tasks/../today?view=week#top" });

  function SignUpWithDestinationCheck() {
    const page = SignUpPage();
    const form = Children.only(page?.props.children);
    expect(form.props.nextPath).toBe("/today?view=week#top");
    return page;
  }

  renderToStaticMarkup(createElement(SignUpWithDestinationCheck));
});

test("the Convex Resend request preserves the callback path and omits it when absent", async () => {
  await sendConvexMagicLink(signIn, "learner@example.test", "/tasks?view=week");
  await sendConvexMagicLink(signIn, "learner@example.test");
  expect(signIn.mock.calls).toEqual([
    ["resend", { email: "learner@example.test", redirectTo: "/tasks?view=week" }],
    ["resend", { email: "learner@example.test" }],
  ]);
  expect(requestCode).not.toHaveBeenCalled();
});

test("direct verification without a pending request offers a return to sign-in", () => {
  searchParams = new URLSearchParams();
  const html = renderToStaticMarkup(createElement(VerifyPage));
  expect(html).toContain("Request a new code");
  expect(html).toContain('href="/sign-in"');
  // So it looks after a reload. Help stands above it, and a sign-up can start again.
  expect(html.indexOf('href="tel:101"')).toBeGreaterThan(0);
  expect(html.indexOf('href="tel:1201"')).toBeLessThan(html.indexOf("<h1"));
  expect(html).toContain('href="/sign-up?next=%2Ftoday"');
  expect(html).not.toContain("one-time-code");
  expect(verifyCode).not.toHaveBeenCalled();
});

test("a normalized email stays in memory and only a verified code follows the deep link", async () => {
  expect(
    await startInsforgeSignIn(" Learner@Example.Test ", "/tasks?view=week#top", push)
  ).toBeNull();
  expect(requestCode).toHaveBeenCalledWith("learner@example.test", false);
  expect(push.mock.calls).toEqual([["/sign-in/verify?next=%2Ftasks%3Fview%3Dweek%23top"]]);
  const challenge = getPendingInsforgeOtp();
  if (!challenge) throw new Error("Expected a pending OTP request");
  const html = renderToStaticMarkup(createElement(VerifyPage));
  expect(html).toMatch(/autocomplete="one-time-code"/i);
  expect(html).toContain("Verify code");
  expect(html).not.toContain(challenge.email);

  verifyCode.mockResolvedValueOnce({ status: "invalid-code" });
  expect(await finishInsforgeSignIn(challenge, "010203", replace)).toContain("didn't work");
  expect(verifyCode).toHaveBeenCalledWith("learner@example.test", "010203", false);
  expect(replace).not.toHaveBeenCalled();
  expect(getPendingInsforgeOtp()).toBe(challenge);

  expect(await finishInsforgeSignIn(challenge, "042943", replace)).toBeNull();
  expect(verifyCode).toHaveBeenLastCalledWith("learner@example.test", "042943", false);
  expect(replace.mock.calls).toEqual([["/tasks?view=week#top"]]);
  expect(getPendingInsforgeOtp()).toBeNull();
});

test("the age statement goes with the request, the check and the resend, and only sign-up asks for it", async () => {
  await startInsforgeSignIn("learner@example.test", undefined, push, true);
  const challenge = getPendingInsforgeOtp();
  if (!challenge) throw new Error("Expected a pending OTP request");
  expect(requestCode).toHaveBeenCalledWith("learner@example.test", true);
  expect(challenge.stated).toBe(true);
  expect(renderToStaticMarkup(createElement(VerifyPage))).not.toContain("only to emails that have an account");
  await finishInsforgeSignIn(challenge, "010203", replace);
  expect(verifyCode).toHaveBeenCalledWith("learner@example.test", "010203", true);

  const signUp = renderToStaticMarkup(createElement(SignUpPage));
  const signIn = renderToStaticMarkup(createElement(SignInPage));
  const box = /<input[^>]*id="age-statement"[^>]*>/.exec(signUp)?.[0];
  expect(box).toContain('type="checkbox"');
  expect(box).toContain("required");
  expect(box).not.toContain("checked");
  expect(signUp).toContain("I am at least 13 years old.");
  expect(signUp).toContain("Testers are 18 or older.");
  expect(signIn).not.toContain("age-statement");
  expect(signIn).toContain("Create your account first.");
  // Help needs neither an account nor the statement.
  for (const page of [signUp, signIn]) for (const phone of ["101", "1201"]) expect(page).toContain(`href="tel:${phone}"`);

  await startInsforgeSignIn("learner@example.test", undefined, push);
  const verify = renderToStaticMarkup(createElement(VerifyPage));
  expect(verify).toContain("only to emails that have an account");
  expect(verify).toContain('href="/sign-up?next=%2Ftoday"');
  expect(verify).toContain('href="tel:101"');
});

test("restarting verification keeps the validated return destination without the email", async () => {
  await startInsforgeSignIn("learner@example.test", "/tasks?view=week#top", push);
  const verificationHref = push.mock.calls[0]?.[0];
  if (!verificationHref) throw new Error("Expected a verification URL");

  clearPendingInsforgeOtp();
  searchParams = new URL(verificationHref, "https://tempo.invalid").searchParams;
  const recoveryHref = "/sign-in?next=%2Ftasks%3Fview%3Dweek%23top";
  const html = renderToStaticMarkup(createElement(VerifyPage));
  expect(html).toContain(`href="${recoveryHref}"`);
  expect(html).not.toContain("learner@example.test");

  searchParams = new URLSearchParams({ next: "//outside.example" });
  expect(renderToStaticMarkup(createElement(VerifyPage))).not.toContain("outside.example");
});

test("a superseded request cannot replace the active challenge or navigate", async () => {
  const firstResponse = Promise.withResolvers<{ status: "requested" }>();
  requestCode.mockReturnValueOnce(firstResponse.promise);
  const first = startInsforgeSignIn("earlier@example.test", "/notes", push);
  expect(await startInsforgeSignIn("latest@example.test", "/tasks", push)).toBeNull();
  const challenge = getPendingInsforgeOtp();

  firstResponse.resolve({ status: "requested" });
  expect(await first).toContain("Request a new code");
  expect(getPendingInsforgeOtp()).toBe(challenge);
  expect(challenge?.email).toBe("latest@example.test");
  expect(push.mock.calls).toEqual([["/sign-in/verify?next=%2Ftasks"]]);
});

test("the different-email action cannot clear an in-flight verification", async () => {
  await startInsforgeSignIn("learner@example.test", undefined, push);
  const challenge = getPendingInsforgeOtp();
  if (!challenge) throw new Error("Expected a pending OTP request");
  const response = Promise.withResolvers<{ status: "invalid-code" }>();
  verifyCode.mockReturnValueOnce(response.promise);
  const verification = finishInsforgeSignIn(challenge, "010203", replace);

  const html = renderToStaticMarkup(createElement(VerifyPage));
  const cleared = clearPendingInsforgeOtp();
  const challengeWhileVerifying = getPendingInsforgeOtp();
  response.resolve({ status: "invalid-code" });

  expect(html).toMatch(/<button\b[^>]*>Use a different email<\/button>/);
  expect(cleared).toBe(false);
  expect(challengeWhileVerifying).toBe(challenge);
  expect(await verification).toContain("didn't work");
  expect(clearPendingInsforgeOtp()).toBe(true);
  expect(getPendingInsforgeOtp()).toBeNull();
  expect(replace).not.toHaveBeenCalled();
});

test("invalid emails and unavailable sends do not leave the sign-in form", async () => {
  expect(await startInsforgeSignIn("not-an-email", undefined, push)).toContain("valid email");
  expect(requestCode).not.toHaveBeenCalled();
  requestCode.mockResolvedValueOnce({ status: "unavailable" });
  expect(await startInsforgeSignIn("learner@example.test", undefined, push)).toContain("Try again");
  expect(getPendingInsforgeOtp()).toBeNull();
  expect(push).not.toHaveBeenCalled();
});

test("a stale server action offers a manual reload without repeating the request", async () => {
  requestCode.mockRejectedValueOnce(new UnrecognizedActionError());
  const email = "learner@example.test";
  const failure = await startInsforgeSignIn(email, "/plan", push);
  if (!failure) throw new Error("Expected a stale sign-in error");
  const recovery = renderToStaticMarkup(createElement(SignInErrorMessage, { message: failure }));
  expect(recovery).toContain("Reload page");
  expect(recovery).toContain('type="button"');
  expect(requestCode).toHaveBeenCalledTimes(1);
  expect(push).not.toHaveBeenCalled();

  await startInsforgeSignIn(email, "/plan", push);
  const challenge = getPendingInsforgeOtp();
  if (!challenge) throw new Error("Expected a pending OTP request");
  verifyCode.mockRejectedValueOnce(new UnrecognizedActionError());
  expect(await finishInsforgeSignIn(challenge, "241816", replace)).toBe(failure);
  expect(verifyCode).toHaveBeenCalledTimes(1);
  expect(requestCode).toHaveBeenCalledTimes(2);
  expect(replace).not.toHaveBeenCalled();
  expect(getPendingInsforgeOtp()).toBe(challenge);
});

test("verification and resend failures allow a retry without exposing transport details", async () => {
  await startInsforgeSignIn("learner@example.test", undefined, push);
  const challenge = getPendingInsforgeOtp();
  if (!challenge) throw new Error("Expected a pending OTP request");
  verifyCode.mockRejectedValueOnce(new Error("transport failure"));
  expect(await finishInsforgeSignIn(challenge, "241816", replace)).toContain("Try again");
  expect(replace).not.toHaveBeenCalled();

  requestCode.mockRejectedValueOnce(new Error("transport failure"));
  expect(await requestInsforgeCode(challenge.email, challenge.stated)).toContain("Try again");
  expect(await requestInsforgeCode(challenge.email, challenge.stated)).toBeNull();
  expect(requestCode).toHaveBeenLastCalledWith("learner@example.test", false);
  expect(push).toHaveBeenCalledTimes(1);
  expect(getPendingInsforgeOtp()).toBe(challenge);
});

test("an external next value never appears in a link or in the successful OTP redirect", async () => {
  await startInsforgeSignIn("learner@example.test", "/\\outside.example", push);
  const challenge = getPendingInsforgeOtp();
  if (!challenge) throw new Error("Expected a pending OTP request");
  expect(renderToStaticMarkup(createElement(VerifyPage))).not.toContain("outside.example");
  expect(await finishInsforgeSignIn(challenge, "241816", replace)).toBeNull();
  expect(replace.mock.calls).toEqual([["/today"]]);
});

test.each([
  "https://outside.example",
  "javascript:void(0)",
  "//outside.example",
  "/\\outside.example",
  "/%2foutside.example",
  "/%5coutside.example",
  "/tasks/..//outside.example",
  "/\t/outside.example",
  "/sign-in/verify",
  "/tasks/%2e%2e/%73ign-in#again",
  "/sign-up?next=/tasks",
  "/dashboard/legacy",
])("falls back to /today for the destination %j", (path) => {
  expect(getPostAuthDestination(path)).toBe("/today");
});
