// Route metadata only. Never load a feature or a server operation to decide admission.
export const tickPath = "/api/flow/tick";

const switchName = (part: string) => `NEXT_PUBLIC_TEMPO_PART_${part}`;

type Access = "approved" | "personal" | "owner" | "delivery" | "feed" | "public" | "paid" | "cron" | "machine";

type Admission = {
  flag: string;
  path: string;
  method: "GET" | "HEAD" | "POST";
  access: Access;
  via?: "mail" | "telegram" | null;
  redirect?: string;
  shared?: boolean;
  switchboard?: boolean;
  /** Files that come with the part. Their names are made by a tool. */
  files?: RegExp;
};

function route(
  name: string,
  path: string,
  method: Admission["method"],
  access: Access,
  options?: Partial<Pick<Admission, "via" | "redirect" | "shared" | "switchboard" | "files">>
): Admission {
  return { flag: switchName(name), path, method, access, ...options };
}

// Shared operations keep their existing transport even when the operation is disabled.
// Personal routes exclude the agent account. Paid routes remain closed on every build.
export const admissions: readonly Admission[] = [
  route("SEARCH", "/api/flow/search", "POST", "approved"),
  route("MAP", "/api/flow/map", "POST", "approved"),
  route("MESSAGES", "/api/parts/messages", "POST", "personal", { via: null }),
  route("MESSAGES", "/api/parts/messages", "POST", "delivery", { via: "mail" }),
  route("MESSAGES", "/api/parts/messages", "POST", "delivery", { via: "telegram" }),
  route("MESSAGES", tickPath, "POST", "cron", { shared: true }),
  route("SWITCHBOARD", "/switchboard", "GET", "owner", { switchboard: true }),
  route("CALENDARS", "/api/parts/calendars", "POST", "personal"),
  route("CALENDARS", "/api/parts/calendars", "GET", "feed"),
  route("SKILLS", "/api/flow/coach", "POST", "approved", { shared: true }),
  route("AGENT_KNOWS", "/api/agent-link/knows", "POST", "personal"),
  route("AGENT_NEXT", "/api/flow/agentnext", "POST", "personal"),
  route("MEDTIMES", "/api/flow/medtimes", "POST", "personal"),
  route("MEDTIMES", tickPath, "POST", "cron", { shared: true }),
  route("START", "/api/flow/start", "POST", "personal"),
  route("PLAY", "/api/flow/play", "POST", "personal"),
  route("ROOMS", "/rooms/life", "GET", "personal", { redirect: "/rooms?life=1" }),
  route("ROOMS", "/rooms/life", "HEAD", "personal", { redirect: "/rooms?life=1" }),
  route("ROOMS", "/api/rooms/life", "POST", "personal"),
  route("ACCOUNTS", "/api/parts/accounts", "POST", "personal"),
  route("WAYS", "/api/ways", "POST", "personal"),
  route("WAYS", tickPath, "POST", "cron", { shared: true }),
  route("WAYS", "/connect-agent", "GET", "personal"),
  route("WAYS", "/connect-agent", "HEAD", "personal"),
  route("WAYS", "/api/agent-link/owner", "POST", "personal"),
  route("WAYS", "/api/agent-link/mcp", "POST", "machine"),
  route("WAYS", "/api/agent-link/message:send", "POST", "machine"),
  route("WAYS", "/api/mcp", "GET", "paid"),
  route("WAYS", "/api/mcp", "HEAD", "paid"),
  route("WAYS", "/api/mcp", "POST", "paid"),
  route("PLANS", "/plans", "GET", "paid"),
  route("PLANS", "/api/plans", "POST", "paid"),
  route("GOALBOARD", "/api/flow/goals", "POST", "personal"),
  route("REPEAT", "/api/flow/repeat", "POST", "approved"),
  route("LOOKS", "/api/flow/looks", "POST", "personal"),
  route("CONTROLS", "/api/flow/controls", "POST", "personal"),
  route("OWNER", "/owner", "GET", "owner"),
  route("OWNER", "/api/owner", "POST", "owner"),
  route("OFFLINE", "/offline", "GET", "approved"),
  route("OFFLINE", "/offline/worker", "GET", "approved"),
  route("OFFLINE", "/offline/worker", "POST", "approved"),
  route("ROADMAP", "/roadmap", "GET", "public"),
  route("ROADMAP", "/api/roadmap", "POST", "personal"),
  route("HOBBY", "/api/flow/hobby", "POST", "personal"),
  route("GUIDE", "/guide/tavi.vrm", "GET", "approved"),
  route("GUIDE", "/guide/voice/*.mp3", "GET", "approved", { files: /^\/guide\/voice\/[0-9a-f]{12}\.mp3$/ }),
  route("ADDONS", "/addons", "GET", "approved"),
  route("AGENTROOM", "/api/flow/agentroom", "POST", "approved"),
  route("AGENTTALK", "/api/flow/agenttalk", "POST", "personal"),
  route("SENDTASK", "/api/flow/sendtask", "POST", "personal"),
  route("WORKFLOWS", "/api/flow/workflows", "POST", "personal"),
  route("LINKS", "/api/flow/links", "POST", "personal"),
  route("STYLE", "/style", "GET", "approved"),
];

// Next freezes the exact set in next.config.ts. Direct, unbundled callers use the same
// exact-value rule. An empty build list must never fall back to runtime switches.
function enabled(flag: string) {
  const built = process.env.TEMPO_BUILD_PARTS;
  return built === undefined ? process.env[flag] === "1" : built.split(",").includes(flag);
}

export function partAdmission(path: string, method: string, query: URLSearchParams) {
  return admissions.find(row =>
    !row.shared && (row.path === path || row.files?.test(path)) && row.method === method &&
    (row.via === undefined || (query.get("via") === row.via && query.getAll("via").length <= 1)) &&
    enabled(row.flag) && (!row.switchboard || enabled(switchName("OWNER")))
  );
}
