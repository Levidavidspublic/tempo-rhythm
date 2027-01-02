import {
  services,
  type AccountResult,
  type Account,
  type Service,
} from "../../connected-services";
import { isBlockedAddress, resolveHost } from "../../sources/fetch-link";
import { publicHttpsUrl } from "@/convex/lib/connections/config";
import { sha256Hex } from "@/convex/lib/connections/crypto";
import { executor, type Provider } from "./executor";
import type { Input, Rpc } from "./connect";

function record(value: unknown): value is Input {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// Browser-supplied URLs are never direct fetch targets for Tempo.
function catalog(env: Provider["env"], imports: unknown) {
  const apps: unknown = JSON.parse(env.TEMPO_EXECUTOR_APPS || "{}");
  if (!record(apps)) throw Error();
  const saved = record(imports) ? imports : {};
  return Object.entries({ ...apps, ...saved }).map(([key, value]) => {
    const app = record(value) ? value.app : value;
    const publicServer = record(value) && value.publicServer === true;
    if (typeof app !== "string" || !/^app_[a-zA-Z0-9_-]+$/.test(app))
      throw Error();
    const mcp = !Object.hasOwn(services, key);
    if (mcp && (!publicHttpsUrl(key) || key.includes("?"))) throw Error();
    const [name, permissions] = mcp
      ? ["MCP · " + key, "Ask before every tool call"]
      : services[key as keyof typeof services];
    const path = "/apps/" + app;
    return {
      key,
      name,
      permissions,
      path,
      mcp,
      app,
      personal: mcp && Object.hasOwn(saved, key) &&
        !Object.values(apps).some((item) => (record(item) ? item.app : item) === app),
      publicServer,
      slot: path + "/accounts/user/service",
    };
  });
}

export async function accounts(
  u: string,
  a: Input,
  db: Rpc,
  provider?: Provider & { resolve?: typeof resolveHost },
): Promise<AccountResult> {
  const env = provider?.env ?? process.env;
  if (!env.EXECUTOR_API_URL || env.TEMPO_EXECUTOR_ENABLED !== "true") {
    if (a.op === "list") return {};
    throw Error("Executor unavailable");
  }
  const client = executor(u, db, provider, true);
  const store = (op: string, fields: Input = {}) =>
    db("connected_accounts", { u, op, a: fields });
  if (a.op === "start") return client.start();
  const state = await store(a.op === "signOut" ? "signout_status" : "read");
  if (typeof state.id !== "string") {
    if (a.op === "signOut" && typeof state.retired === "string")
      return { revoked: await client.cleanup(state.retired, true) };
    return { signIn: true };
  }
  const id = state.id;
  async function approval(details: unknown[]) {
    const challenge =
      typeof a.challenge === "string" ? a.challenge : crypto.randomUUID();
    const digest = await sha256Hex(
      JSON.stringify([u, id, a.op, ...details, challenge]),
    );
    if (a.challenge === undefined) {
      await store("prepare", { id, digest });
      return { challenge };
    }
    await store("approve", { id, digest });
  }
  if (a.op === "signOut") {
    const pending = await approval([]);
    if (pending) return pending;
    return client.disconnect(id);
  }
  async function checkServer(url: string) {
    const addresses = await (provider?.resolve ?? resolveHost)(new URL(url).hostname);
    if (!addresses.length || addresses.some(isBlockedAddress)) throw Error();
  }
  const entries = catalog(env, state.imports);
  return client.api(async (request, activeId) => {
    if (id !== activeId) throw Error();
    if (a.op === "import") {
      const url = publicHttpsUrl(a.service);
      if (
        !url ||
        url.includes("?") ||
        !/^\/(?:mcp\/?|sse\/?)?$/.test(new URL(url).pathname) ||
        url.length > 512 ||
        entries.some((e) => e.key === url)
      )
        throw Error();
      await checkServer(url);
      const pending = await approval([url]);
      if (pending) return pending;
      const app = await request("/apps/import", "POST", {
        source: {
          kind: "mcp",
          name: "Tempo MCP " + crypto.randomUUID().slice(0, 12),
          url,
        },
      });
      if (typeof app.id !== "string" || !/^app_[\w-]+$/.test(app.id))
        throw Error();
      const requirements =
        record(app.requirements) && app.requirements.accounts;
      const declared = record(app.accounts) && app.accounts.declared;
      const publicServer =
        record(requirements) &&
        !Object.keys(requirements).length &&
        (!app.accounts || (Array.isArray(declared) && !declared.length));
      const entry = { app: app.id, publicServer };
      try {
        await store("import", { id, url, entry });
      } catch (error) {
        // The write may have committed even if the reply was lost.
        const current = await store("read");
        if (current.id !== id || !record(current.imports)) throw error;
        const saved = current.imports[url];
        if (record(saved) && saved.app === app.id) return {};
        if (!Object.values(current.imports).some((item) => record(item) && item.app === app.id)
          && !entries.some((item) => item.app === app.id)) {
          const removed = await request("/apps/" + app.id, "DELETE");
          if (removed.app !== app.id) throw Error();
        }
        throw error;
      }
      return {};
    }
    async function linked(entry: (typeof entries)[number]) {
      if (entry.publicServer && entry.mcp) {
        const used = record(state.used) && state.used[entry.app];
        return [
          {
            id: entry.app,
            name: "Public server",
            lastUsed: typeof used === "string" ? used : null,
          },
        ];
      }
      const result = await request(entry.slot);
      if (
        result.scope !== "user" ||
        result.cardinality !== "many" ||
        !Array.isArray(result.accounts)
      )
        throw Error();
      const list: Account[] = [];
      for (const row of result.accounts) {
        if (!row?.linked) continue;
        const { id, label } = row.account;
        if (
          typeof id !== "string" ||
          !/^acc_[\w-]+$/.test(id) ||
          typeof label !== "string"
        )
          throw Error();
        const used = record(state.used) && state.used[id];
        list.push({
          id,
          name: label.slice(0, 100),
          lastUsed: typeof used === "string" ? used : null,
        });
      }
      return list;
    }
    if (a.op === "list") {
      const services = await Promise.all(
        entries.map(async (entry): Promise<Service> => {
          const { key, name, permissions } = entry;
          try {
            return {
              key,
              name,
              permissions,
              removable: entry.personal && !entry.publicServer,
              publicServer: entry.publicServer,
              accounts: await linked(entry),
            };
          } catch {
            return { key, name, permissions, accounts: [], unavailable: true, removable: entry.personal };
          }
        }),
      );
      return { services };
    }
    const entry = entries.find((e) => e.key === a.service);
    if (!entry) throw Error();
    if (entry.mcp && (a.op === "call" || a.op === "connect"))
      await checkServer(entry.key);
    if (a.op === "connect" && !entry.publicServer) {
      const { url } = await request(entry.slot + "/connections", "POST", {});
      if (
        typeof url !== "string" ||
        !publicHttpsUrl(url) ||
        !/^\/org\/[\w-]+\/connections\/con_[\w-]+$/.test(
          new URL(url).pathname,
        ) ||
        new URL(url).search ||
        new URL(url).origin !== new URL(env.EXECUTOR_API_URL!).origin
      )
        throw Error();
      return { url };
    }
    if (a.op === "removeServer" || (a.op === "disconnect" && entry.publicServer)) {
      if (!entry.personal || (a.op === "disconnect" && a.account !== entry.app))
        throw Error();
      const pending = await approval([entry.key, entry.app]);
      if (pending) return pending;
      const result = await request(entry.path, "DELETE");
      if (result.app !== entry.app) throw Error();
      await store("forget", { id, url: entry.key });
      return {};
    }
    const account = (await linked(entry)).find((row) => row.id === a.account);
    if (!account) throw Error();
    const remove = a.op === "disconnect";
    if (!remove && a.op !== "call") throw Error();
    const read = !entry.mcp && a.tool === "read";
    const tool = remove ? "disconnect" : a.tool;
    let input: Input = {};
    if (!remove && !read) {
      if (
        entry.mcp &&
        typeof tool === "string" &&
        /^[\w.-]{1,128}$/.test(tool) &&
        record(a.input)
      ) {
        input = a.input;
      } else if (
        entry.key === "todoist" &&
        tool === "addTask" &&
        typeof a.text === "string" &&
        a.text.trim() &&
        a.text.length <= 500
      ) {
        input = { text: a.text };
      } else throw Error();
    }
    if (remove || !read) {
      const pending = await approval([
        entry.path,
        entry.key,
        account.id,
        tool,
        input,
      ]);
      if (pending) return pending;
    }
    if (remove) {
      const result = await request("/accounts/" + account.id, "DELETE");
      if (result.account !== account.id) throw Error();
      return {};
    }
    const result = await request(entry.path + "/tools/call", "POST", {
      tool,
      input: entry.publicServer ? input : { accountId: account.id, input },
      ...(entry.mcp ? {} : { kind: read ? "query" : "mutation" }),
    });
    try {
      await store("used", { id, account: account.id });
    } catch {
      // The tool already ran. Never prompt a retry for an informational timestamp.
      console.warn("Could not update account last-used time");
    }
    // No upstream envelopes, errors, MCP output or arbitrary fields reach the browser or a model.
    const information =
      read && Array.isArray(result?.titles)
        ? result.titles
            .filter((x): x is string => typeof x === "string")
            .slice(0, 10)
            .map((x) => x.slice(0, 200))
        : [];
    return { information };
  });
}
