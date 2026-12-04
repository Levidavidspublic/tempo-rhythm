import { describe, expect, test } from "bun:test";
import {
  attachPreviewSignInHost,
  previewSignInBounce,
  previewSignInCookieHeaders,
  previewSignInHintForPage,
  previewSignInHintFromCookie,
  previewSignInOrigin,
  signedPreviewSignInHint,
  signPreviewHost,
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
  test("preview signs the requesting host when it is the branch or the deployment", () => {
    expect(
      previewSignInOrigin({
        vercelEnv: "preview",
        vercelBranchUrl: BRANCH,
        vercelUrl: DEPLOYMENT,
        requestHost: BRANCH,
      })
    ).toBe(BRANCH_ORIGIN);
    expect(
      previewSignInOrigin({
        vercelEnv: "preview",
        vercelBranchUrl: BRANCH,
        vercelUrl: DEPLOYMENT,
        requestHost: DEPLOYMENT,
      })
    ).toBe(`https://${DEPLOYMENT}`);
  });

  test("preview uses the deployment host when that is the page that asked", () => {
    expect(
      previewSignInOrigin({
        vercelEnv: "preview",
        vercelBranchUrl: "preview.tempoflow.dev",
        vercelUrl: DEPLOYMENT,
        requestHost: DEPLOYMENT,
      })
    ).toBe(`https://${DEPLOYMENT}`);
    expect(
      previewSignInOrigin({
        vercelEnv: "preview",
        vercelUrl: `https://${DEPLOYMENT}`,
        requestHost: DEPLOYMENT,
      })
    ).toBe(`https://${DEPLOYMENT}`);
    expect(
      previewSignInOrigin({
        vercelEnv: "preview",
        vercelBranchUrl: BRANCH,
        vercelUrl: DEPLOYMENT,
      })
    ).toBeNull();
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
      expect(
        previewSignInOrigin({ vercelEnv: "preview", vercelUrl, requestHost: vercelUrl })
      ).toBeNull();
    }
    expect(
      previewSignInOrigin({
        vercelEnv: "preview",
        vercelBranchUrl: "preview.tempoflow.dev",
        vercelUrl: "preview.tempoflow.dev",
        requestHost: "preview.tempoflow.dev",
      })
    ).toBeNull();
    expect(
      previewSignInOrigin({
        vercelEnv: "preview",
        vercelBranchUrl: BRANCH,
        vercelUrl: DEPLOYMENT,
        requestHost: "preview.tempoflow.dev",
      })
    ).toBeNull();
    expect(
      previewSignInOrigin({
        vercelEnv: "preview",
        vercelBranchUrl: BRANCH,
        vercelUrl: DEPLOYMENT,
        requestHost: LOOKALIKE,
      })
    ).toBeNull();
  });

  test("production keeps the existing origin even when a preview host is present", () => {
    expect(
      previewSignInOrigin({
        vercelEnv: "production",
        vercelBranchUrl: BRANCH,
        vercelUrl: DEPLOYMENT,
        requestHost: BRANCH,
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
        requestHost: DEPLOYMENT,
      })
    ).toBeNull();
    expect(
      previewSignInOrigin({
        vercelBranchUrl: BRANCH,
        vercelUrl: DEPLOYMENT,
        requestHost: BRANCH,
      })
    ).toBeNull();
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
        vercelUrl: DEPLOYMENT,
        requestHost: BRANCH,
        secret: SECRET,
      })
    ).toEqual(hint);
    expect(
      await signedPreviewSignInHint({
        vercelEnv: "preview",
        vercelBranchUrl: BRANCH,
        vercelUrl: DEPLOYMENT,
        requestHost: DEPLOYMENT,
        secret: SECRET,
      })
    ).toEqual(await hintFor(DEPLOYMENT));
    expect(
      await signedPreviewSignInHint({
        vercelEnv: "preview",
        vercelBranchUrl: BRANCH,
        requestHost: BRANCH,
      })
    ).toEqual({ host: null });
    expect(
      await signedPreviewSignInHint({
        vercelEnv: "preview",
        vercelBranchUrl: BRANCH,
        vercelUrl: DEPLOYMENT,
        requestHost: "preview.tempoflow.dev",
        secret: SECRET,
      })
    ).toEqual({ host: null });
    expect(
      await signedPreviewSignInHint({
        vercelEnv: "production",
        vercelBranchUrl: BRANCH,
        requestHost: BRANCH,
        secret: SECRET,
      })
    ).toEqual({ host: null });
    expect(previewSignInCookieHeaders(hint)).toEqual([
      `tempo_preview_host=${BRANCH}; Secure; SameSite=Lax; Path=/`,
      `tempo_preview_sig=${hint.signature}; Secure; SameSite=Lax; Path=/`,
    ]);
    expect(previewSignInCookieHeaders({ host: null })).toEqual([]);
    const cookie = `other=1; tempo_preview_host=${BRANCH}; tempo_preview_sig=${hint.signature}`;
    expect(previewSignInHintFromCookie(cookie)).toEqual(hint);
    expect(previewSignInHintForPage(cookie, BRANCH)).toEqual(hint);
    expect(previewSignInHintForPage(cookie, DEPLOYMENT)).toBeNull();
    expect(previewSignInHintForPage(cookie, "preview.tempoflow.dev")).toBeNull();
    expect(previewSignInHintForPage(cookie, null)).toBeNull();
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

  test("a signed host does not follow a path that names another origin", async () => {
    const hint = await hintFor(BRANCH);
    const query = `tempo_preview_host=${BRANCH}&tempo_preview_sig=${hint.signature}&code=one-time`;
    for (const url of [
      `https://preview.tempoflow.dev//evil.example/path?${query}`,
      `https://preview.tempoflow.dev/\\evil.example/?${query}`,
    ]) {
      expect(
        await previewSignInBounce({ vercelEnv: "preview", method: "GET", url, secret: SECRET })
      ).toBeNull();
    }
  });
});
