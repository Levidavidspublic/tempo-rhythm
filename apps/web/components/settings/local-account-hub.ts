import type { Hub, Manage } from "./AccountRecovery";

// Only catalog entries can be saved. No URLs, account names or credentials from the user.
const accounts = ["Garden", "Books", "Orchard"];
const servers = ["https://mint.example.org/mcp", "https://fern.example.org/mcp"];
const hubs: Hub[] = ["Executor", "ContextForge", "Docker MCP Gateway"];
const key = "tempo.local-accounts.v1";
function initial() {
  return {
    revision: crypto.randomUUID(),
    hub: "Executor" as Hub,
    records: hubs.map((_, index) => ({
      grant: index === 0 ? crypto.randomUUID() : null,
      linked: index === 0 ? accounts.slice(0, 2) : [],
      imports: [] as string[],
    })),
  };
}

function valid(items: string[], catalog: string[]) {
  return (
    Array.isArray(items) &&
    items.every((item) => catalog.includes(item)) &&
    items.length === new Set(items).size
  );
}

// A synchronous read/check/write within one tab. A stale review cannot change another hub.
export const localHub: Manage = async (request) => {
  const saved = sessionStorage.getItem(key);
  const state: ReturnType<typeof initial> = saved === null ? initial() : JSON.parse(saved);
  if (
    !hubs.includes(state.hub) ||
    typeof state.revision !== "string" ||
    state.records.length !== hubs.length ||
    !state.records.every(
      (record) =>
        valid(record.linked, accounts) &&
        valid(record.imports, servers) &&
        (record.grant === null || typeof record.grant === "string")
    )
  )
    throw Error("Invalid local data");
  if (request) {
    if (request.revision !== state.revision) throw Error("Refresh before changing hubs");
    const { change } = request;
    const current = state.records[hubs.indexOf(state.hub)];
    if (change.op === "switch") {
      if (!hubs.includes(change.hub)) throw Error();
      state.hub = change.hub;
    } else {
      if (!current.grant && change.op !== "reconnect") throw Error();
      switch (change.op) {
        case "reconnect":
        case "rotate":
          current.grant = crypto.randomUUID();
          break;
        case "link":
          if (!accounts.includes(change.name) || current.linked.includes(change.name))
            throw Error();
          current.linked.push(change.name);
          break;
        case "unlink":
          if (!current.linked.includes(change.name)) throw Error();
          current.linked = current.linked.filter((name) => name !== change.name);
          break;
        case "import":
          if (!servers.includes(change.address) || current.imports.includes(change.address))
            throw Error();
          current.imports.push(change.address);
          break;
        case "forget":
          if (!current.imports.includes(change.address)) throw Error();
          current.imports = current.imports.filter((address) => address !== change.address);
          break;
      }
    }
    state.revision = crypto.randomUUID();
  }
  if (request || saved === null) sessionStorage.setItem(key, JSON.stringify(state));
  const record = state.records[hubs.indexOf(state.hub)];
  return {
    hub: state.hub,
    revision: state.revision,
    expired: !record.grant,
    imports: record.grant ? record.imports : [],
    local: {
      hubs,
      linked: record.grant ? record.linked : [],
      available: accounts.filter((name) => !record.linked.includes(name)),
      servers: servers.filter((address) => !record.imports.includes(address)),
    },
  };
};
