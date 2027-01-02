import { randomBase64Url, sha256Base64Url } from "../../convex/lib/connections/crypto";
const origin = "https://executor.example.invalid";
const resource = origin + "/mcp?connection=local";
const access = randomBase64Url(32);
let challenge = "";
export const features = { save: false };
export const seen: string[] = [];
export const fake = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(req) {
    const { pathname, searchParams } = new URL(req.url);
    const json = Response.json;
    if (pathname === "/.well-known/oauth-protected-resource/mcp")
      return json({ resource, authorization_servers: [origin] });
    if (pathname === "/.well-known/oauth-authorization-server")
      return json({
        issuer: origin,
        authorization_endpoint: origin + "/authorize",
        token_endpoint: origin + "/token",
        registration_endpoint: origin + "/register",
        revocation_endpoint: origin + "/revoke",
        authorization_response_iss_parameter_supported: true,
        code_challenge_methods_supported: ["S256"],
      });
    if (pathname === "/register") return json({ client_id: "local-client" });
    if (
      pathname === "/authorize" &&
      searchParams.get("code_challenge_method") === "S256" &&
      searchParams.get("resource") === resource
    ) {
      challenge = searchParams.get("code_challenge")!;
      const callback = new URL(searchParams.get("redirect_uri")!);
      callback.searchParams.set("state", searchParams.get("state")!);
      callback.searchParams.set("iss", origin);
      callback.searchParams.set("code", randomBase64Url(24));
      return new Response(null, { status: 302, headers: { location: callback.href } });
    }
    if (pathname === "/token") {
      const form = new URLSearchParams(await req.text());
      if (
        form.get("resource") !== resource ||
        !challenge ||
        (await sha256Base64Url(form.get("code_verifier")!)) !== challenge
      )
        return new Response(null, { status: 400 });
      return json({
        token_type: "Bearer",
        access_token: access,
        refresh_token: randomBase64Url(32),
        expires_in: 3600,
      });
    }
    if (pathname === "/revoke") {
      seen.push("revoke");
      return new Response(null);
    }
    if (pathname === "/mcp" && req.headers.get("authorization") === "Bearer " + access) {
      const { id, method, params } = await req.json();
      const rpc = (result: unknown) => json({ jsonrpc: "2.0", id, result });
      if (method === "initialize")
        return rpc({ protocolVersion: "2025-11-25", capabilities: { tools: {} } });
      if (!id) return new Response(null, { status: 202 });
      if (method === "tools/list")
        return rpc({
          tools: [{ name: "search", annotations: { readOnlyHint: true } }, { name: "call" }],
        });
      if (method === "tools/call") {
        const { name, arguments: args } = params;
        const data = (structuredContent: unknown) => rpc({ structuredContent, content: [] });
        const done = (value: unknown) => data({ execution: { value: { ok: true, value } } });
        if (name === "search" && args.namespace === "nowledge-mem")
          return data({
            items: [
              { path: "tools.other.memory_add" },
              { path: "tools.nowledge-mem.memory_search" },
              ...(features.save ? [{ path: "tools.nowledge-mem.memory_add" }] : []),
            ],
            next: null,
          });
        if (name === "search" && args.namespace === "demo")
          return data({
            items: [{ path: "tools.demo.read" }, { path: "tools.demo.send" }],
            next: null,
          });
        if (
          name === "resume" &&
          args.requestId === "pending" &&
          args.response.action === "accept"
        ) {
          seen.push("resume");
          return done("Approved test result");
        }
        if (name === "call") {
          const { path, input } = args.calls;
          seen.push(path);
          if (path === "tools.demo.read") return done("Read " + input.query);
          if (path === "tools.demo.send")
            return data({
              status: "approval-required",
              message: "Send to the test inbox?",
              requestId: "pending",
            });
          if (path === "tools.nowledge-mem.memory_search")
            return done({
              memories: [{ content: input.query + " found", source_pointer: "Test note" }],
            });
          if (features.save && path === "tools.nowledge-mem.memory_add")
            return done({ saved: true });
        }
      }
    }
    return new Response(null, {
      status: 401,
      headers: {
        "www-authenticate":
          'Bearer resource_metadata="' + origin + '/.well-known/oauth-protected-resource/mcp"',
      },
    });
  },
});
export const provider = {
  env: {
    TEMPO_AGENT_TOOLS: JSON.stringify([
      { path: "tools.demo.read", field: "query", readOnly: true },
      { path: "tools.demo.send", field: "task" },
    ]),
    TEMPO_CONNECTIONS_KEY: randomBase64Url(32),
    EXECUTOR_MCP_URL: resource,
    SITE_URL: "https://tempo.example.invalid",
    TEMPO_EXECUTOR_ENABLED: "true",
  },
  send: (url: string, init?: RequestInit) => {
    const target = new URL(url);
    if (target.origin !== origin) throw Error("Unexpected destination");
    return fetch(new URL(target.pathname + target.search, fake.url), {
      ...init,
      redirect: "manual",
    });
  },
};
export function encrypted(value: string) {
  return value.length > 60 && !value.includes(access);
}
