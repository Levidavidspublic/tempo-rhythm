import { beforeEach, expect, mock, test } from "bun:test";

const CHILD = "TEMPO_GOOGLE_ACTION_TEST_CHILD";
if (process.env[CHILD] === "1") {
  await registerActionTests();
} else {
  test("checks Google server actions in an isolated process", () => {
    // Isolation keeps the SDK and Next module mocks out of other Bun unit suites.
    const result = Bun.spawnSync({
      cmd: [process.execPath, "test", import.meta.path],
      env: { [CHILD]: "1", PATH: process.env.PATH, SystemRoot: process.env.SystemRoot },
      stdout: "pipe",
      stderr: "pipe",
    });
    if (result.exitCode !== 0) {
      throw new Error(result.stderr.toString() + result.stdout.toString());
    }
  }, 20_000);
}

async function registerActionTests() {
  const origin = "https://preview.invalid";
  const host = "preview.invalid";
  const backend = "https://backend.invalid";
  const providerUrl = "https://accounts.google.com/o/oauth2/v2/auth";
  const unavailable = "/sign-in?google=unavailable";
  const attempt = crypto.randomUUID();
  const prefix = "__Host-tempo_google_pkce_";
  const verifierName = prefix + attempt;
  const verifier = "v".repeat(43);
  const code = "synthetic-code";

  const cookieJar = new Map<string, { value: string; options: unknown }>();
  const cookieStore = {
    get: (name: string) => cookieJar.get(name),
    getAll: () => Array.from(cookieJar, ([name, item]) => ({ name, value: item.value })),
    set: (name: string, value: string, options: unknown) =>
      cookieJar.set(name, { value, options }),
  };

  class Redirect extends Error {}
  let requestHeaders: Headers;
  let calls: string[];
  let provider: string;
  let exchangeFails: boolean;

  mock.module("next/headers", () => ({
    cookies: async () => cookieStore,
    headers: async () => requestHeaders,
  }));
  mock.module("next/navigation", () => ({
    usePathname: () => "/sign-in",
    useSearchParams: () => new URLSearchParams("google=account"),
    redirect: (target: string) => {
      throw new Redirect(target);
    },
  }));
  mock.module("@insforge/sdk/ssr", () => ({
    createAuthActions: (config: { baseUrl: string; responseCookies: typeof cookieStore }) => {
      expect(config.baseUrl).toBe(backend);
      return {
        async signInWithOAuth(kind: string, options: unknown) {
          expect(kind).toBe("google");
          expect(options).toEqual({ redirectTo: origin + "/sign-in", skipBrowserRedirect: true });
          calls.push("start");
          return { data: { codeVerifier: verifier, url: provider }, error: null };
        },
        async exchangeOAuthCode(receivedCode: string, receivedVerifier: string) {
          expect(receivedCode).toBe(code);
          expect(receivedVerifier).toBe(verifier);
          expect(cookieJar.get(verifierName)?.value).toBe(verifier);
          calls.push("finish");
          config.responseCookies.set("fixture_session", "present", {});
          return exchangeFails
            ? { data: null, error: true }
            : { data: { user: { id: "synthetic-user" } }, error: null };
        },
      };
    },
  }));

  const { finishGoogleSignIn, startGoogleSignIn } = await import(
    "../../apps/web/app/sign-in/google-actions"
  );
  beforeEach(() => {
    Object.assign(process.env, {
      INSFORGE_OAUTH_REDIRECT_URL: origin + "/sign-in",
      NEXT_PUBLIC_DATA_BACKEND: "insforge",
      NEXT_PUBLIC_INSFORGE_GOOGLE_ENABLED: "true",
      NEXT_PUBLIC_INSFORGE_URL: backend,
      NEXT_PUBLIC_INSFORGE_ANON_KEY: "local-fixture",
    });
    cookieJar.clear();
    requestHeaders = new Headers({ host, origin });
    calls = [];
    provider = providerUrl;
    exchangeFails = false;
  });

  function callback(...codes: string[]) {
    const formData = new FormData();
    formData.set("attempt", attempt);
    for (const value of codes) formData.append("insforge_code", value);
    return formData;
  }

  test("fails closed when backend, callback path, scheme, or callback query is wrong", async () => {
    process.env.NEXT_PUBLIC_DATA_BACKEND = "convex";
    await expect(startGoogleSignIn(callback())).rejects.toThrow(unavailable);
    process.env.NEXT_PUBLIC_DATA_BACKEND = "insforge";

    for (const path of ["http://preview.invalid/sign-in", origin + "/sign-in/verify", origin + "/sign-in?x=1"]) {
      process.env.INSFORGE_OAUTH_REDIRECT_URL = path;
      await expect(startGoogleSignIn(callback())).rejects.toThrow(unavailable);
    }
    expect(calls).toEqual([]);
  });

  test("requires canonical Host and same-origin POST on start and finish", async () => {
    cookieStore.set(verifierName, verifier, {});
    for (const request of [
      { host, origin: "https://other.invalid" },
      { host },
      { host: "other.invalid", origin, "x-forwarded-host": host },
    ]) {
      requestHeaders = new Headers(request as Record<string, string>);
      await expect(startGoogleSignIn(callback())).rejects.toThrow(unavailable);
      await expect(finishGoogleSignIn(callback(code))).rejects.toThrow(unavailable);
    }
    expect(calls).toEqual([]);
    expect(cookieJar.get(verifierName)?.value).toBe(verifier);
  });

  test("starts Google and stores a short-lived host-only verifier", async () => {
    await expect(startGoogleSignIn(callback())).rejects.toThrow(providerUrl);
    expect(cookieJar.get(verifierName)).toEqual({
      value: verifier,
      options: { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 600 },
    });
    expect(calls).toEqual(["start"]);
  });

  test("rejects a different origin, an insecure URL, credentials and an unrelated Google path", async () => {
    for (const url of [
      "https://accounts.google.com.outside.invalid/o/oauth2/v2/auth",
      "http://accounts.google.com/o/oauth2/v2/auth",
      "https://guest@accounts.google.com/o/oauth2/v2/auth",
      "https://accounts.google.com/other",
    ]) {
      cookieJar.clear();
      provider = url;
      await expect(startGoogleSignIn(callback())).rejects.toThrow(unavailable);
      expect(cookieJar.get(verifierName)?.value).toBe("");
    }
  });

  test("exchanges a single valid code and commits session cookies before the account gate", async () => {
    cookieStore.set(verifierName, verifier, {});
    await expect(finishGoogleSignIn(callback(code))).resolves.toEqual({ userId: "synthetic-user" });
    expect(cookieJar.get(verifierName)?.value).toBe("");
    expect(cookieJar.get("fixture_session")?.value).toBe("present");
    await expect(finishGoogleSignIn(callback(code))).rejects.toThrow(unavailable);
    expect(calls).toEqual(["finish"]);
  });

  test("rejects missing verifier, duplicate code, and oversized code before contacting InsForge", async () => {
    await expect(finishGoogleSignIn(callback(code))).rejects.toThrow(unavailable);
    for (const form of [callback(code, code), callback("z".repeat(2049))]) {
      cookieStore.set(verifierName, verifier, {});
      const original = cookieJar.get(verifierName);
      await expect(finishGoogleSignIn(form)).rejects.toThrow(unavailable);
      expect(cookieJar.get(verifierName)).toBe(original);
      expect(cookieJar.get("fixture_session")).toBeUndefined();
    }
    expect(calls).toEqual([]);
  });

  test("discards staged session cookies on an unsuccessful exchange", async () => {
    exchangeFails = true;
    cookieStore.set(verifierName, verifier, {});
    await expect(finishGoogleSignIn(callback(code))).rejects.toThrow(unavailable);
    expect(cookieJar.get("fixture_session")).toBeUndefined();
    expect(cookieJar.get(verifierName)?.value).toBe(verifier);
    expect(calls).toEqual(["finish"]);
  });

  test("a first-seen stale code cannot consume or extend the newer attempt", async () => {
    await expect(startGoogleSignIn(callback())).rejects.toThrow(providerUrl);
    const issued = cookieJar.get(verifierName);
    exchangeFails = true;
    await expect(finishGoogleSignIn(callback(code))).rejects.toThrow(unavailable);
    expect(cookieJar.get(verifierName)).toBe(issued);
    expect(cookieJar.has("fixture_session")).toBe(false);
    exchangeFails = false;
    await expect(finishGoogleSignIn(callback(code))).resolves.toEqual({ userId: "synthetic-user" });
    expect(cookieJar.get(verifierName)?.value).toBe("");
    expect(cookieJar.get("fixture_session")?.value).toBe("present");
  });

  test("cleanup for the first callback cannot clear a second tab’s verifier", async () => {
    const second = crypto.randomUUID();
    const start = callback();
    start.set("attempt", second);
    await expect(startGoogleSignIn(callback())).rejects.toThrow(providerUrl);
    await expect(startGoogleSignIn(start)).rejects.toThrow(providerUrl);
    expect(cookieJar.get(prefix + second)?.value).toBe(verifier);
    await expect(finishGoogleSignIn(callback(code))).resolves.toEqual({ userId: "synthetic-user" });
    expect(cookieJar.get(verifierName)?.value).toBe("");
    expect(cookieJar.get(prefix + second)?.value).toBe(verifier);
  });

  test("invalid, repeated and excessive attempts cannot overwrite another verifier", async () => {
    const malformed = callback();
    malformed.set("attempt", "/other");
    await expect(startGoogleSignIn(malformed)).rejects.toThrow(unavailable);
    const repeated = callback(code);
    repeated.append("attempt", crypto.randomUUID());
    await expect(finishGoogleSignIn(repeated)).rejects.toThrow(unavailable);
    await expect(finishGoogleSignIn(new FormData())).rejects.toThrow(unavailable);
    cookieStore.set(verifierName, verifier, {});
    await expect(startGoogleSignIn(callback())).rejects.toThrow(unavailable);
    for (let i = 0; i < 5; i++) cookieStore.set(prefix + crypto.randomUUID(), verifier, {});
    const extra = callback();
    extra.set("attempt", crypto.randomUUID());
    await expect(startGoogleSignIn(extra)).rejects.toThrow(unavailable);
    expect(cookieJar.get(verifierName)?.value).toBe(verifier);
    expect(calls).toEqual([]);
  });

  test("matches the layout when the backend has surrounding whitespace", async () => {
    process.env.NEXT_PUBLIC_DATA_BACKEND = " insforge ";
    await expect(startGoogleSignIn(callback())).rejects.toThrow(providerUrl);
    await expect(finishGoogleSignIn(callback(code))).resolves.toEqual({ userId: "synthetic-user" });
  });

  test("the account URL cannot grant approval or assume a Convex session", async () => {
    const web = import.meta.dir + "/../../apps/web";
    const { createElement } = await import(Bun.resolveSync("react", web));
    const { renderToStaticMarkup } = await import(Bun.resolveSync("react-dom/server", web));
    let uid = "synthetic-user";
    let signedIn = false;
    let approved = false;
    let convex = false;
    let matched = true;
    let mounted = false;
    type Child = { children: unknown };
    mock.module(Bun.resolveSync("convex/react", web), () => ({
      useConvexAuth: () => ({ isLoading: false, isAuthenticated: convex }),
      useQuery: () => ({ status: "approved", email: matched ? "test@example.invalid" : "other@example.invalid" }),
    }));
    mock.module("../../apps/web/lib/insforge/session", () => ({
      InsforgeSessionProvider: ({ children }: Child) => {
        mounted = true;
        return children;
      },
      useInsforgeSession: () => ({ uid, email: "test@example.invalid", status: signedIn ? "signedIn" : "signedOut" }),
    }));
    mock.module("../../apps/web/components/approval/ApprovalGate", () => ({
      ApprovalGate: ({ children }: Child) => approved ? children : "Waiting for approval",
    }));
    mock.module("../../apps/web/app/sign-in/insforge-actions", () => ({
      signOutInsforge: async () => {},
    }));
    const { default: GoogleSignIn, ConfirmedAccount } = await import(
      "../../apps/web/app/sign-in/GoogleSignIn"
    );
    const plain = () => renderToStaticMarkup(createElement(GoogleSignIn, { children: "OTP" }));
    expect(plain()).toContain("OTP");
    expect(mounted).toBe(false);
    const render = () =>
      renderToStaticMarkup(createElement(ConfirmedAccount, { expected: "synthetic-user" }));
    expect(render()).toContain("Sign in again");
    expect(render()).toContain("Sign out and return");
    expect(mounted).toBe(true);
    signedIn = true;
    expect(render()).toContain("Waiting for approval");
    expect(render()).toContain("Sign out and return");
    expect(render()).not.toContain("/today");
    approved = true;
    expect(render()).toContain("Workspace access is unavailable");
    expect(render()).toContain("Sign out and return to sign in");
    expect(render()).not.toContain("/today");
    convex = true;
    expect(render()).toContain('href="/today"');
    matched = false;
    expect(render()).not.toContain("/today");
    expect(render()).toContain("Sign out and return");
    matched = true;
    uid = "other-user";
    expect(render()).toContain("account changed");
    expect(render()).not.toContain("/today");
    expect(plain()).not.toContain("/today");
    uid = "synthetic-user";
    approved = false;
    expect(render()).not.toContain("/today");
  });

  test("an older callback cannot be rebound to a newer attempt in this tab", async () => {
    const { bindCallback } = await import("../../apps/web/app/sign-in/GoogleSignIn");
    const values = new Map<string, string>();
    const storage = {
      getItem: (name: string) => values.get(name) ?? null,
      setItem: (name: string, value: string) => values.set(name, value),
    } as unknown as Storage;
    const key = "tempo.google.attempt";
    expect(await bindCallback(storage, code)).toBeNull();
    values.set(key, attempt);
    expect(await bindCallback(storage, code)).toBe(attempt);
    const second = crypto.randomUUID();
    values.set(key, second);
    expect(await bindCallback(storage, code)).toBeNull();
    expect(await bindCallback(storage, "another-code")).toBe(second);
    expect(JSON.stringify([...values])).not.toContain(code);
    const pending = bindCallback(storage, "third-code");
    values.set(key, crypto.randomUUID());
    expect(await pending).toBeNull();
  });
}
