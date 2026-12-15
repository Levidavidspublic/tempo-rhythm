import { expect, test } from "bun:test";
import { createClient } from "@insforge/sdk";
import { createPreviewSessionProvider } from "../../../mobile/lib/tempo-backend";

const previewOrigin = "https://fixture.eu-central.insforge.app";
const callback = "tempo-rhythm://auth/callback?insforge_code=local";
const user = { id: "preview-owner", email: "person@example.invalid", emailVerified: true };

function fixture() {
  const saved = new Map<string, string>();
  const storage = {
    async getItemAsync(key: string) {
      return saved.get(key) ?? null;
    },
    async setItemAsync(key: string, value: string) {
      saved.set(key, value);
    },
    async deleteItemAsync(key: string) {
      saved.delete(key);
    },
  };
  const gate = {
    user_id: user.id,
    email: user.email,
    approval_status: "approved",
    user_type: "paid",
    is_active: true,
    role: "user",
    deleted_at: null,
  };
  const session = { user, accessToken: "in-memory", refreshToken: "initial" };
  const responses: Record<string, unknown> = {
    sessions: session,
    "id-token": session,
    refresh: { ...session, refreshToken: "rotated" },
    google: { authUrl: "https://example.invalid/oauth" },
    exchange: session,
    current: { user },
    account_gate: [gate],
    profiles: [{ user_id: user.id, name: null, full_name: null, onboarded_at: null }],
    tasks: [],
    logout: {},
  };
  const calls: string[] = [];
  const transport = async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.origin !== previewOrigin) throw new Error("Unexpected origin");
    const path = url.pathname.split("/").at(-1) ?? "";
    calls.push(path);
    if (["sessions", "refresh", "exchange", "id-token"].includes(path))
      expect(url.searchParams.get("client_type")).toBe("mobile");
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
    if (path === "refresh") expect(body.refresh_token).toBe("initial");
    if (path === "exchange") expect(body.code_verifier).toHaveLength(43);
    return responses[path] ? Response.json(responses[path]) : Response.json({}, { status: 403 });
  };
  const options = {
    profile: "preview",
    previewOrigin,
    storage,
    createClient: (options: Parameters<typeof createClient>[0]) =>
      createClient({
        ...options,
        fetch: Object.assign(transport, { preconnect: fetch.preconnect }),
      }),
  };
  return { options, saved, calls, responses, gate };
}

test("rejects non-preview builds, unsafe origins and a misbound SDK before authentication", async () => {
  const { options, calls } = fixture();
  for (const override of [
    { profile: "production" },
    { profile: "development" },
    { previewOrigin: "https://2idj6qn3.eu-central.insforge.app" },
    { previewOrigin: previewOrigin + ".invalid" },
    { previewOrigin: previewOrigin + "/path" },
    {
      previewOrigin: "https://different.eu-central.insforge.app",
      createClient: () => options.createClient({ baseUrl: previewOrigin }),
    },
  ])
    await expect(createPreviewSessionProvider({ ...options, ...override })).rejects.toThrow();
  expect(calls).toHaveLength(0);
});

test("OTP, restart and logout rotate only the refresh token and publish gated data", async () => {
  const { options, saved, calls } = fixture();
  const provider = await createPreviewSessionProvider(options);
  expect((await provider.restore()).status).toBe("signedOut");
  await expect(provider.verifyCode(user.email, "123")).rejects.toThrow();
  expect(calls).toHaveLength(0);
  const result = await provider.verifyCode(user.email, "012345");
  expect(result.status).toBe("approved");
  if (result.status !== "approved") throw new Error("Expected an approved account");
  expect(result.account.premium).toBe(true);
  expect(await result.data.tasks(user.id)).toEqual([]);
  expect([...saved.values()]).toEqual(["initial"]);
  const restarted = await createPreviewSessionProvider(options);
  const changes: string[] = [];
  const unsubscribe = restarted.subscribe(() => changes.push(restarted.getSnapshot().status));
  const restored = await restarted.restore();
  expect(restored.status).toBe("approved");
  expect([...saved.values()]).toEqual(["rotated"]);
  await restarted.signOut();
  unsubscribe();
  expect(changes.at(-1)).toBe("signedOut");
  expect(saved.size).toBe(0);
  if (restored.status === "approved") await expect(restored.data.tasks(user.id)).rejects.toThrow();
});

test("Google PKCE survives restart and only accepts one exact callback", async () => {
  const { options, calls, saved } = fixture();
  const provider = await createPreviewSessionProvider(options);
  expect(await provider.startGoogle()).toBe("https://example.invalid/oauth");
  const restarted = await createPreviewSessionProvider(options);
  for (const redirect of [
    callback.replace("auth/", "other/"),
    callback + "&insforge_code=again",
    callback + "#fragment",
  ]) {
    await expect(restarted.finishGoogle(redirect)).rejects.toThrow("Invalid Google callback");
  }
  expect((await restarted.finishGoogle(callback)).status).toBe("approved");
  await expect(restarted.finishGoogle(callback)).rejects.toThrow("Expired Google login");
  expect(calls.filter((path) => path === "exchange")).toHaveLength(1);
  expect([...saved.values()]).toEqual(["initial"]);
});

test("native Google sign-in never grants pending accounts data or premium", async () => {
  const { options, gate, calls } = fixture();
  gate.approval_status = "pending";
  const provider = await createPreviewSessionProvider(options);
  const result = await provider.googleIdToken("fixture");
  expect(result).toMatchObject({
    status: "restricted",
    account: { premium: false, profile: null },
  });
  expect(result).not.toHaveProperty("data");
  expect(calls).not.toContain("profiles");
});

test("identity mismatch and rejected refresh fail closed without retaining access", async () => {
  const { options, saved, responses } = fixture();
  const provider = await createPreviewSessionProvider(options);
  await provider.googleIdToken("fixture");
  responses.refresh = {
    user: { ...user, id: "other" },
    accessToken: "local",
    refreshToken: "another",
  };
  await expect(provider.restore()).rejects.toThrow("Session changed");
  expect(saved.size).toBe(0);
  await provider.googleIdToken("fixture");
  responses.refresh = undefined;
  await expect(provider.restore()).rejects.toThrow("Session unavailable");
  expect(provider.getSnapshot().status).toBe("signedOut");
  expect(saved.size).toBe(0);
});

test("sign-out queued behind restore leaves no usable session", async () => {
  const { options, saved } = fixture();
  const provider = await createPreviewSessionProvider(options);
  await provider.googleIdToken("fixture");
  await Promise.all([provider.restore(), provider.signOut()]);
  expect(provider.getSnapshot().status).toBe("signedOut");
  expect(saved.size).toBe(0);
});
