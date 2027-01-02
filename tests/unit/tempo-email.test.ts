import { expect, test } from "bun:test";
import { login, mailbox } from "../../scripts/tempo-evals";

const address = "alice@example.invalid";

test("a delivered OTP creates a session, but only approved users can open Plan", async () => {
  const approved = await login(address, "approved");
  expect(approved.response.headers.get("x-middleware-next")).toBe("1");
  for (const state of ["pending", "revoked"]) {
    const { response } = await login("bob@example.invalid", state);
    expect(response.status).toBe(307);
    expect(new URL(response.headers.get("location") ?? "").pathname).toBe(
      "/sign-in",
    );
  }
});

test("a delivered code is bound to the recipient and cannot mint a second session", async () => {
  const { actions, inbox, cookies } = mailbox();
  await actions.requestCode(address);
  const { code } = inbox[0];
  expect((await actions.verifyCode("bob@example.invalid", code)).status).toBe(
    "invalid-code",
  );
  expect(cookies.size).toBe(0);
  expect((await actions.verifyCode(address, code)).status).toBe("verified");
  expect(cookies.size).toBe(2);
  cookies.clear();
  expect((await actions.verifyCode(address, code)).status).toBe("invalid-code");
  expect(cookies.size).toBe(0);
});

test("expired mail cannot sign in, a fresh code can", async () => {
  const { actions, inbox, cookies, advance } = mailbox();
  await actions.requestCode(address);
  advance();
  expect((await actions.verifyCode(address, inbox[0].code)).status).toBe(
    "invalid-code",
  );
  expect(cookies.size).toBe(0);
  await actions.requestCode(address);
  expect((await actions.verifyCode(address, inbox[1].code)).status).toBe(
    "verified",
  );
});
