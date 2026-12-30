import type { Hub, Manage } from "./AccountRecovery";

// Only catalog entries can be saved. No URLs, account names or credentials from the user.
const accounts = ["Garden", "Books", "Orchard"];
const servers = ["https://mint.example.org/mcp", "https://fern.example.org/mcp"];
const hubs: Hub[] = [
  "Executor",
  "ContextForge",
  "Docker MCP Gateway",
  "ToolHive",
  "MCPJungle",
  "Envoy AI Gateway",
  "Microsoft MCP Gateway",
  "AgentGateway",
  "Apache APISIX",
  "Apache ShenYu",
  "Kuadrant MCP Gateway",
];
const key = "tempo.local-accounts.v1";
function initial() {
  return {
    revision: crypto.randomUUID(),
    hub: "Executor" as Hub,
    records: hubs.map((_, index) => ({
      grant: index === 0 ? crypto.randomUUID() : null,
      linked: index === 0 ? accounts.slice(0, 2) : [],
      paused: [] as string[],
      imports: [] as string[],
      accountGrants: Object.fromEntries(
        index === 0 ? accounts.slice(0, 2).map((name) => [name, crypto.randomUUID()]) : []
      ) as Record<string, string>,
      assignments: {} as Record<string, string>,
      pausedServers: [] as string[],
      selected: null as string | null,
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

export class StaleHubReview extends Error {}
export class HubStorageWriteError extends Error {}

// A synchronous read/check/write within one tab. A stale review cannot change another hub.
export const localHub: Manage = async (request) => {
  const saved = sessionStorage.getItem(key);
  const state: ReturnType<typeof initial> = saved === null ? initial() : JSON.parse(saved);
  // Existing slots keep their positions. Upgrade only a valid v1 record.
  if (
    !Array.isArray(state.records) ||
    !hubs.includes(state.hub) ||
    typeof state.revision !== "string" ||
    !state.revision.trim() ||
    state.records.length < 3 ||
    state.records.length > hubs.length ||
    hubs.indexOf(state.hub) >= state.records.length ||
    !state.records.every(
      (record) =>
        valid(record.linked, accounts) &&
        valid(record.imports, servers) &&
        ((state.records.length < 8 && record.accountGrants === undefined) ||
          (record.accountGrants !== null &&
            typeof record.accountGrants === "object" &&
            !Array.isArray(record.accountGrants) &&
            Object.entries(record.accountGrants).every(
              ([name, grant]) =>
                record.linked.includes(name) &&
                !record.paused?.includes(name) &&
                typeof grant === "string" &&
                grant.trim().length > 0
            ) &&
            record.linked.every(
              (name) => record.paused?.includes(name) || Object.hasOwn(record.accountGrants, name)
            ))) &&
        (record.assignments === undefined ||
          (record.assignments !== null &&
            typeof record.assignments === "object" &&
            !Array.isArray(record.assignments) &&
            Object.entries(record.assignments).every(
              ([address, name]) =>
                record.imports.includes(address) &&
                record.linked.includes(name) &&
                !record.paused?.includes(name)
            ))) &&
        ((state.records.length < 6 && record.pausedServers === undefined) ||
          valid(record.pausedServers, record.imports)) &&
        (record.paused === undefined || valid(record.paused, record.linked)) &&
        !record.paused?.includes(record.selected ?? "") &&
        (record.selected == null || record.linked.includes(record.selected)) &&
        (record.grant === null ||
          (typeof record.grant === "string" && record.grant.trim().length > 0))
    )
  )
    throw Error("Invalid local data");
  for (const record of state.records) {
    record.assignments ??= {};
    record.paused ??= [];
    record.accountGrants ??= Object.fromEntries(
      record.linked
        .filter((name) => !record.paused.includes(name))
        .map((name) => [name, crypto.randomUUID()])
    );
    record.pausedServers ??= [];
  }
  while (state.records.length < hubs.length) {
    state.records.push({
      grant: null,
      linked: [],
      imports: [],
      accountGrants: {} as Record<string, string>,
      assignments: {} as Record<string, string>,
      pausedServers: [],
      selected: null,
      paused: [],
    });
  }
  let checked: { address: string; name: string } | undefined;
  if (request) {
    if (request.revision !== state.revision || request.reviewedHub !== state.hub)
      throw new StaleHubReview();
    const { change } = request;
    const current = state.records[hubs.indexOf(state.hub)];
    if (change.op === "switch") {
      if (!hubs.includes(change.hub)) throw Error();
      state.hub = change.hub;
    } else {
      if (!current.grant && change.op !== "reconnect") throw Error();
      // A server never follows a selection change or falls back to another account.
      if (change.op === "unlink" || change.op === "suspend") {
        delete current.accountGrants[change.name];
        for (const address of current.imports) {
          if (current.assignments[address] === change.name) delete current.assignments[address];
        }
      }
      switch (change.op) {
        case "moveAssignments":
        case "clearAssignments": {
          // A new assignment must never be swept into an earlier review.
          const assigned = current.imports.filter(
            (address) =>
              current.assignments[address] === change.name &&
              (change.op === "clearAssignments" || !current.pausedServers.includes(address))
          );
          if (
            !assigned.length ||
            !valid(change.addresses, assigned) ||
            assigned.length !== change.addresses.length
          )
            throw new StaleHubReview();
          if (change.op === "moveAssignments") {
            if (
              current.selected !== change.to ||
              change.name === change.to ||
              !Object.hasOwn(current.accountGrants, change.to)
            )
              throw new StaleHubReview();
            for (const address of assigned) current.assignments[address] = change.to;
          } else {
            for (const address of assigned) delete current.assignments[address];
          }
          break;
        }
        case "checkServer":
          // Resolve the reviewed assignment again. Selection is never a fallback.
          if (
            !current.imports.includes(change.address) ||
            current.pausedServers.includes(change.address) ||
            current.assignments[change.address] !== change.name ||
            !Object.hasOwn(current.accountGrants, change.name)
          ) throw Error();
          checked = { address: change.address, name: change.name };
          break;
        case "assign":
        case "unassign":
          if (!current.imports.includes(change.address)) throw Error();
          if (change.op === "assign") {
            if (current.selected !== change.name || current.pausedServers.includes(change.address))
              throw Error();
            current.assignments[change.address] = change.name;
          } else {
            if (current.assignments[change.address] !== change.name) throw Error();
            delete current.assignments[change.address];
          }
          break;
        case "reconnect":
        case "rotate":
          current.grant = crypto.randomUUID();
          break;
        case "pause":
          current.grant = null;
          break;
        case "clear":
          if (current.selected !== change.name) throw Error();
          current.selected = null;
          break;
        case "renewAccount":
          if (!Object.hasOwn(current.accountGrants, change.name)) throw Error();
          current.accountGrants[change.name] = crypto.randomUUID();
          break;
        case "resume":
          if (!current.paused.includes(change.name)) throw Error();
          current.accountGrants[change.name] = crypto.randomUUID();
          current.paused = current.paused.filter((name) => name !== change.name);
          break;
        case "suspend":
        case "select":
          if (!current.linked.includes(change.name) || current.paused.includes(change.name))
            throw Error();
          if (change.op === "suspend") {
            current.paused.push(change.name);
            if (current.selected === change.name) current.selected = null;
            break;
          }
          current.selected = change.name;
          break;
        case "link":
          if (!accounts.includes(change.name) || current.linked.includes(change.name))
            throw Error();
          current.linked.push(change.name);
          current.accountGrants[change.name] = crypto.randomUUID();
          break;
        case "unlink":
          if (!current.linked.includes(change.name)) throw Error();
          if (current.selected === change.name) current.selected = null;
          current.paused = current.paused.filter((name) => name !== change.name);
          current.linked = current.linked.filter((name) => name !== change.name);
          break;
        case "import":
          if (!servers.includes(change.address) || current.imports.includes(change.address))
            throw Error();
          current.imports.push(change.address);
          break;
        case "pauseServer":
          if (
            !current.imports.includes(change.address) ||
            current.pausedServers.includes(change.address)
          )
            throw Error();
          current.pausedServers.push(change.address);
          break;
        case "resumeServer":
          if (!current.pausedServers.includes(change.address)) throw Error();
          current.pausedServers = current.pausedServers.filter(
            (address) => address !== change.address
          );
          break;
        case "forget":
          delete current.assignments[change.address];
          if (!current.imports.includes(change.address)) throw Error();
          current.pausedServers = current.pausedServers.filter(
            (address) => address !== change.address
          );
          current.imports = current.imports.filter((address) => address !== change.address);
          break;
      }
    }
    if (!checked) state.revision = crypto.randomUUID();
  }
  if ((request && !checked) || saved === null) {
    try {
      sessionStorage.setItem(key, JSON.stringify(state));
    } catch {
      throw new HubStorageWriteError();
    }
  }
  const record = state.records[hubs.indexOf(state.hub)];
  return {
    hub: state.hub,
    revision: state.revision,
    expired: !record.grant,
    imports: record.grant ? record.imports : [],
    local: {
      hubs,
      checked,
      readyServers: record.grant
        ? record.imports.filter(
            (address) =>
              !record.pausedServers.includes(address) &&
              Object.hasOwn(record.accountGrants, record.assignments[address])
          )
        : [],
      assignments: record.grant ? record.assignments : {},
      pausedServers: record.grant ? record.pausedServers : [],
      paused: record.grant ? record.paused : [],
      selected: record.grant ? (record.selected ?? null) : null,
      linked: record.grant ? record.linked : [],
      available: record.grant ? accounts.filter((name) => !record.linked.includes(name)) : [],
      servers: record.grant ? servers.filter((address) => !record.imports.includes(address)) : [],
    },
  };
};
