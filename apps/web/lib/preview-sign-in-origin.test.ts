import { describe, expect, test } from "bun:test";
import {
  attachPreviewSignInHost,
  previewSignInBounce,
  previewSignInOrigin,
} from "./preview-sign-in-origin";

const BRANCH =
  "tempo-web-git-t-2069-limit-mock-upgrades-amit-levins-projects.vercel.app";
const DEPLOYMENT = "tempo-web-abc123def-amit-levins-projects.vercel.app";
const BRANCH_ORIGIN = `https://${BRANCH}`;

describe("preview sign-in origin", () => {
  test("preview uses the request host when it belongs to this project", () => {
    expect(
      previewSignInOrigin({
        vercelEnv: "preview",
        requestHost: BRANCH,
        vercelUrl: DEPLOYMENT,
      })
    ).toBe(BRANCH_ORIGIN);
  });

  test("preview falls back to VERCEL_URL when the request host is not a project preview", () => {
    expect(
      previewSignInOrigin({
        vercelEnv: "preview",
        requestHost: "preview.tempoflow.dev",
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
    for (const requestHost of [
      "evil.vercel.app",
      "tempo-web-git-branch-other-team.vercel.app",
      "tempo-web-amit-levins-projects.vercel.app",
      "tempo-web.vercel.app",
      "https://user@tempo-web-git-x-amit-levins-projects.vercel.app",
      "http://tempo-web-git-x-amit-levins-projects.vercel.app",
      `${BRANCH}:443`,
      `${BRANCH}/sign-in`,
    ]) {
      expect(previewSignInOrigin({ vercelEnv: "preview", requestHost })).toBeNull();
    }
    expect(
      previewSignInOrigin({
        vercelEnv: "preview",
        requestHost: "preview.tempoflow.dev",
        vercelUrl: "preview.tempoflow.dev",
      })
    ).toBeNull();
  });

  test("production keeps the existing origin even when a preview host is present", () => {
    expect(
      previewSignInOrigin({
        vercelEnv: "production",
        requestHost: BRANCH,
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
        requestHost: "localhost:3000",
        vercelUrl: DEPLOYMENT,
      })
    ).toBeNull();
    expect(previewSignInOrigin({ requestHost: BRANCH, vercelUrl: DEPLOYMENT })).toBeNull();
  });

  test("a preview redirect stays a relative path on the deployment host", () => {
    expect(attachPreviewSignInHost("/tasks?view=week", BRANCH_ORIGIN)).toBe(
      `/tasks?view=week&tempo_preview_host=${BRANCH}`
    );
    expect(attachPreviewSignInHost(undefined, BRANCH_ORIGIN)).toBe(
      `/?tempo_preview_host=${BRANCH}`
    );
    expect(attachPreviewSignInHost("//evil.example", BRANCH_ORIGIN)).toBe(
      `/?tempo_preview_host=${BRANCH}`
    );
  });
});

describe("preview sign-in bounce", () => {
  const codeLink = `https://preview.tempoflow.dev/?tempo_preview_host=${BRANCH}&code=one-time`;

  test("preview forwards the unused code to the deployment host", () => {
    expect(
      previewSignInBounce({ vercelEnv: "preview", method: "GET", url: codeLink })
    ).toBe(`${BRANCH_ORIGIN}/?code=one-time`);
  });

  test("preview keeps an in-app path and drops the host hint", () => {
    expect(
      previewSignInBounce({
        vercelEnv: "preview",
        method: "GET",
        url: `https://preview.tempoflow.dev/tasks?view=week&tempo_preview_host=${DEPLOYMENT}&code=one-time`,
      })
    ).toBe(`https://${DEPLOYMENT}/tasks?view=week&code=one-time`);
  });

  test("production and development do not forward", () => {
    expect(
      previewSignInBounce({ vercelEnv: "production", method: "GET", url: codeLink })
    ).toBeNull();
    expect(
      previewSignInBounce({ vercelEnv: "development", method: "GET", url: codeLink })
    ).toBeNull();
    expect(previewSignInBounce({ method: "GET", url: codeLink })).toBeNull();
  });

  test("preview does not forward without a code, on repeat, or to another host", () => {
    expect(
      previewSignInBounce({
        vercelEnv: "preview",
        method: "GET",
        url: `https://preview.tempoflow.dev/?tempo_preview_host=${BRANCH}`,
      })
    ).toBeNull();
    expect(
      previewSignInBounce({
        vercelEnv: "preview",
        method: "POST",
        url: codeLink,
      })
    ).toBeNull();
    expect(
      previewSignInBounce({
        vercelEnv: "preview",
        method: "GET",
        url: `https://${BRANCH}/?tempo_preview_host=${BRANCH}&code=one-time`,
      })
    ).toBeNull();
    expect(
      previewSignInBounce({
        vercelEnv: "preview",
        method: "GET",
        url: "https://preview.tempoflow.dev/?tempo_preview_host=evil.vercel.app&code=one-time",
      })
    ).toBeNull();
  });
});
