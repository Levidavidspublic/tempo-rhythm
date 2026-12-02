import { describe, expect, test } from "bun:test";
import {
  attachPreviewSignInHost,
  previewSignInBounce,
  previewSignInCookieHeaders,
  previewSignInHintFromCookie,
  previewSignInOrigin,
  signPreviewHost,
  signedPreviewSignInHint,
} from "./preview-sign-in-origin";

const BRANCH = "tempo-web-git-t-2069-limit-mock-upgrades-amit-levins-projects.vercel.app";
const DEPLOYMENT = "tempo-web-abc123def-amit-levins-projects.vercel.app";
const LOOKALIKE = "tempo-web-x-amit-levins-projects.vercel.app";
const BRANCH_ORIGIN = `https://${BRANCH}`;
const SECRET = "test-preview-sign-in-secret";

async function hintFor(host: string) {
  const signature = await signPreviewHost(host, SECRET);
  if (!signature) throw new Error("expected a signature");
  return { host, signature };
}

describe("preview sign-in origin", () => {
  test("preview uses the branch host from the environment", () => {
    expect(
      previewSignInOrigin({
        vercelEnv: "preview",
        vercelBranchUrl: BRANCH,
        vercelUrl: DEPLOYMENT,
      })
    ).toBe(BRANCH_ORIGIN);
  });

  test("preview falls back to VERCEL_URL when the branch host is not a project preview", () => {
    expect(
      previewSignInOrigin({
        vercelEnv: "preview",
        vercelBranchUrl: "preview.tempoflow.dev",
        vercelUrl: DEPLOYMENT,
      })
    ).toBe(`https://${DEPLOYMENT}`);
    expect(
      previewSignInOrigin({
        vercelEnv: "preview",
        vercelUrl: `https://${DEPLOYMENT}`,
      })
    ).toBe(`https://${DEPLOYMENT}`);
  });

  test("preview rejects other hosts and returns no origin when neither candidate is allowed", () => {
    for (const vercelUrl of [
      "evil.vercel.app",
      "tempo-web-git-branch-other-team.vercel.app",
      "tempo-web-amit-levins-projects.vercel.app",
      "tempo-web.vercel.app",
      "https://user@tempo-web-git-x-amit-levins-projects.vercel.app",
      "http://tempo-web-git-x-amit-levins-projects.vercel.app",
      `${BRANCH}:443`,
      `${BRANCH}/sign-in`,
    ]) {
      expect(previewSignInOrigin({ vercelEnv: "preview", vercelUrl })).toBeNull();
    }
    expect(
      previewSignInOrigin({
        vercelEnv: "preview",
        vercelBranchUrl: "preview.tempoflow.dev",
        vercelUrl: "preview.tempoflow.dev",
      })
    ).toBeNull();
  });

  test("production keeps the existing origin even when a preview host is present", () => {
    expect(
      previewSignInOrigin({
        vercelEnv: "production",
        vercelBranchUrl: BRANCH,
        vercelUrl: DEPLOYMENT,
      })
    ).toBeNull();
    expect(attachPreviewSignInHost("/today?from=email", null)).toBe("/today?from=email");
    expect(attachPreviewSignInHost(undefined, null)).toBeUndefined();
  });

  test("development keeps the existing origin", () => {
    expect(
      previewSignInOrigin({
        vercelEnv: "development",
        vercelBranchUrl: "localhost:3000",
        vercelUrl: DEPLOYMENT,
      })
    ).toBeNull();
    expect(previewSignInOrigin({ vercelBranchUrl: BRANCH, vercelUrl: DEPLOYMENT })).toBeNull();
  });

  test("a preview redirect stays a relative path and carries the signature", async () => {
    const hint = await hintFor(BRANCH);
    expect(attachPreviewSignInHost("/tasks?view=week", hint)).toBe(
      `/tasks?view=week&tempo_preview_host=${BRANCH}&tempo_preview_sig=${hint.signature}`
    );
    expect(attachPreviewSignInHost(undefined, hint)).toBe(
      `/?tempo_preview_host=${BRANCH}&tempo_preview_sig=${hint.signature}`
    );
    expect(attachPreviewSignInHost("//evil.example", hint)).toBe(
      `/?tempo_preview_host=${BRANCH}&tempo_preview_sig=${hint.signature}`
    );
    expect(attachPreviewSignInHost("/tasks?view=week", { host: BRANCH, signature: "nope" })).toBe(
      "/tasks?view=week"
    );
  });

  test("a preview hint is signed from the environment host only when the secret is set", async () => {
    const hint = await hintFor(BRANCH);
    expect(
      await signedPreviewSignInHint({
        vercelEnv: "preview",
        vercelBranchUrl: BRANCH,
        secret: SECRET,
      })
    ).toEqual(hint);
    expect(
      await signedPreviewSignInHint({
        vercelEnv: "preview",
        vercelBranchUrl: BRANCH,
      })
    ).toEqual({ host: null });
    expect(
      await signedPreviewSignInHint({
        vercelEnv: "production",
        vercelBranchUrl: BRANCH,
        secret: SECRET,
      })
    ).toEqual({ host: null });
    expect(previewSignInCookieHeaders(hint)).toEqual([
      `tempo_preview_host=${BRANCH}; Secure; SameSite=Lax; Path=/`,
      `tempo_preview_sig=${hint.signature}; Secure; SameSite=Lax; Path=/`,
    ]);
    expect(previewSignInCookieHeaders({ host: null })).toEqual([]);
    expect(
      previewSignInHintFromCookie(
        `other=1; tempo_preview_host=${BRANCH}; tempo_preview_sig=${hint.signature}`
      )
    ).toEqual(hint);
  });
});

describe("preview sign-in bounce", () => {
  test("preview forwards the unused code when the signature matches", async () => {
    const hint = await hintFor(BRANCH);
    const codeLink =
      `https://preview.tempoflow.dev/?tempo_preview_host=${BRANCH}` +
      `&tempo_preview_sig=${hint.signature}&code=one-time`;
    expect(
      await previewSignInBounce({
        vercelEnv: "preview",
        method: "GET",
        url: codeLink,
        secret: SECRET,
      })
    ).toBe(`${BRANCH_ORIGIN}/?code=one-time`);
  });

  test("preview keeps an in-app path and drops the host hint", async () => {
    const hint = await hintFor(DEPLOYMENT);
    const url =
      "https://preview.tempoflow.dev/tasks?view=week" +
      `&tempo_preview_host=${DEPLOYMENT}&tempo_preview_sig=${hint.signature}&code=one-time`;
    expect(
      await previewSignInBounce({ vercelEnv: "preview", method: "GET", url, secret: SECRET })
    ).toBe(`https://${DEPLOYMENT}/tasks?view=week&code=one-time`);
  });

  test("production and development do not forward", async () => {
    const hint = await hintFor(BRANCH);
    const codeLink =
      `https://preview.tempoflow.dev/?tempo_preview_host=${BRANCH}` +
      `&tempo_preview_sig=${hint.signature}&code=one-time`;
    expect(
      await previewSignInBounce({
        vercelEnv: "production",
        method: "GET",
        url: codeLink,
        secret: SECRET,
      })
    ).toBeNull();
    expect(
      await previewSignInBounce({
        vercelEnv: "development",
        method: "GET",
        url: codeLink,
        secret: SECRET,
      })
    ).toBeNull();
    expect(await previewSignInBounce({ method: "GET", url: codeLink, secret: SECRET })).toBeNull();
  });

  test("preview does not forward without a code, on repeat, or to another host", async () => {
    const hint = await hintFor(BRANCH);
    expect(
      await previewSignInBounce({
        vercelEnv: "preview",
        method: "GET",
        url: `https://preview.tempoflow.dev/?tempo_preview_host=${BRANCH}&tempo_preview_sig=${hint.signature}`,
        secret: SECRET,
      })
    ).toBeNull();
    expect(
      await previewSignInBounce({
        vercelEnv: "preview",
        method: "POST",
        url:
          `https://preview.tempoflow.dev/?tempo_preview_host=${BRANCH}` +
          `&tempo_preview_sig=${hint.signature}&code=one-time`,
        secret: SECRET,
      })
    ).toBeNull();
    expect(
      await previewSignInBounce({
        vercelEnv: "preview",
        method: "GET",
        url: `https://${BRANCH}/?tempo_preview_host=${BRANCH}&tempo_preview_sig=${hint.signature}&code=one-time`,
        secret: SECRET,
      })
    ).toBeNull();
    expect(
      await previewSignInBounce({
        vercelEnv: "preview",
        method: "GET",
        url: `https://preview.tempoflow.dev/?tempo_preview_host=evil.vercel.app&tempo_preview_sig=${hint.signature}&code=one-time`,
        secret: SECRET,
      })
    ).toBeNull();
  });

  test("a matching host without this deployment's signature is not forwarded", async () => {
    const hint = await hintFor(BRANCH);
    const unsigned = `https://preview.tempoflow.dev/?tempo_preview_host=${LOOKALIKE}&code=one-time`;
    expect(
      await previewSignInBounce({
        vercelEnv: "preview",
        method: "GET",
        url: unsigned,
        secret: SECRET,
      })
    ).toBeNull();
    const borrowed =
      `https://preview.tempoflow.dev/?tempo_preview_host=${LOOKALIKE}` +
      `&tempo_preview_sig=${hint.signature}&code=one-time`;
    expect(
      await previewSignInBounce({
        vercelEnv: "preview",
        method: "GET",
        url: borrowed,
        secret: SECRET,
      })
    ).toBeNull();
    const missingSecret =
      `https://preview.tempoflow.dev/?tempo_preview_host=${BRANCH}` +
      `&tempo_preview_sig=${hint.signature}&code=one-time`;
    expect(
      await previewSignInBounce({ vercelEnv: "preview", method: "GET", url: missingSecret })
    ).toBeNull();
    expect(
      await previewSignInBounce({
        vercelEnv: "preview",
        method: "GET",
        url: missingSecret,
        secret: "other-secret",
      })
    ).toBeNull();
  });
});
