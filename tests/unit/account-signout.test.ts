import { expect, test } from "bun:test";
import { accounts } from "../../apps/web/lib/server/ops/accounts";
import type { Input, Rpc } from "../../apps/web/lib/server/ops/connect";
import { encryptSecret, loadConnectionsKey, secretAad } from "../../convex/lib/connections/crypto";

for (const status of [200, 503, null]) {
  test(`approved sign-out disconnects and prioritizes this grant (${status ?? "no endpoint"})`, async () => {
    const env = {
      EXECUTOR_API_URL: "https://executor.example.org/api",
      SITE_URL: "https://tempo.example.org",
      TEMPO_EXECUTOR_ENABLED: "true",
      TEMPO_CONNECTIONS_KEY: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64"),
    };
    const key = await loadConnectionsKey(env);
    if (!key) throw Error();
    const user = crypto.randomUUID();
    const id = crypto.randomUUID();
    const retired = crypto.randomUUID();
    const endpoint = "https://executor.example.org/revoke";
    const sealed = await encryptSecret(key, JSON.stringify({
      meta: status ? { revocationEndpoint: endpoint } : {},
      client: { clientId: "garden", tokenEndpointAuthMethod: "none" },
      tokens: { accessToken: crypto.randomUUID(), refreshToken: crypto.randomUUID() },
    }), secretAad(user, "grant"));
    let digest: unknown;
    const actions: string[] = [];
    const db: Rpc = async (name, { op, u, a }) => {
      const fields = a as Input;
      if (name === "executor_cleanup") {
        if (op === "claim" && fields.first === retired) {
          actions.push("claim this grant");
          return { rows: [{ id: retired, user, sealed }] };
        }
        if (op === "finish" && JSON.stringify(fields.ids) === JSON.stringify([retired])) {
          actions.push("finish");
          return {};
        }
        throw Error();
      }
      if (name !== "connected_accounts" || u !== user) throw Error();
      if (op === "signout_status") return actions.includes("disconnect") ? { retired } : { id };
      if (op === "prepare" && fields.id === id) digest = fields.digest;
      else if (op === "approve" && digest && fields.id === id && digest === fields.digest)
        actions.push("approve");
      else if (op === "disconnect" && fields.id === id) {
        actions.push("disconnect");
        return { retired };
      } else throw Error();
      return {};
    };
    const run = (input: Input) => accounts(user, input, db, {
      env,
      async send(url) {
        if (url !== endpoint || !status) throw Error();
        actions.push("revoke");
        return new Response(null, { status });
      },
    });
    const { challenge } = await run({ op: "signOut" });
    expect(challenge).toBeString();
    expect(actions).toEqual([]);
    expect(await run({ op: "signOut", challenge })).toEqual({ revoked: status === 200 });
    expect(actions).toEqual([
      "approve", "disconnect", "claim this grant",
      ...(status ? ["revoke", "revoke"] : []),
      ...(status === 200 ? ["finish"] : []),
    ]);
    if (status !== 200) {
      const first = actions.length;
      expect(await run({ op: "signOut" })).toEqual({ revoked: false });
      expect(actions.slice(first)).toEqual([
        "claim this grant", ...(status ? ["revoke", "revoke"] : []),
      ]);
    }
  });
}
