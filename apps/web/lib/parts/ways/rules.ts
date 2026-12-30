// Owner's decision, 29 December 2026. Recheck eligibility before release.
export const companies = {
  anthropic: "Anthropic · Claude",
  openai: "OpenAI · ChatGPT or Codex",
  xai: "xAI · Grok",
  google: "Google · Gemini",
  other: "Another company",
};
export type Company = keyof typeof companies;
export const ways = {
  message: ["Message it", "Your agent picks up work in its Tempo inbox.", "Your plan pays"],
  key: ["Use your own key", "Tempo sends requests with your API key.", "You pay the company by use"],
  plan: ["Use your own plan", "Sign in to use your plan inside Tempo.", "Your plan pays"],
} as const;
export type Way = keyof typeof ways;
export type Wake = "none" | "webhook" | "claude";
export type Rule = { allowed: boolean; how: string; url: string | null; checked: string; needsApproval: boolean };
function rule(how: string, url: string | null, allowed = true, needsApproval = false): Rule {
  return { how, url, allowed, needsApproval, checked: "2026-12-29" };
}
const mcp = "https://modelcontextprotocol.io/specification/latest";
const key = (url: string | null) => rule("Add a metered API key in AI providers.", url);
export const rules: Record<Company, Record<Way, Rule>> = {
  anthropic: {
    message: rule("Add Tempo as a custom connector in Claude.", "https://code.claude.com/docs/en/mcp"),
    key: key("https://platform.claude.com/docs/en/api/overview"),
    plan: rule("Claude sign-in stays in Claude. Message it or use an API key.", "https://code.claude.com/docs/en/legal-and-compliance", false),
  },
  openai: {
    message: rule("Connect your agent to Tempo with MCP.", "https://developers.openai.com/codex/mcp/"),
    key: key("https://platform.openai.com/docs/api-reference"),
    plan: rule("ChatGPT sign-in needs approval. Message it or use an API key for now.", "https://openai.com/policies/sign-in-with-chatgpt-terms/", false, true),
  },
  xai: {
    message: rule("Connect an agent that supports MCP.", mcp),
    key: key("https://docs.x.ai/"),
    plan: rule("xAI hasn’t approved Tempo for sign-in. Use an API key instead.", "https://docs.x.ai/", false, true),
  },
  google: {
    message: rule("Connect Gemini with MCP in its own app.", "https://geminicli.com/docs/tools/mcp-server/"),
    key: key("https://ai.google.dev/gemini-api/docs/api-key"),
    plan: rule("Gemini sign-in stays in its own app. Use an API key instead.", "https://ai.google.dev/gemini-api/terms", false),
  },
  other: {
    message: rule("Choose an agent with MCP or A2A.", mcp),
    key: key(null),
    plan: rule("We need written permission for sign-in. Use a key or message your agent.", null, false, true),
  },
};
export const claudeTrigger = rule("Claude checks on its own until wake-ups are approved.", "https://code.claude.com/docs/en/routines", false, true);
export function validCompany(value: unknown): value is Company {
  return typeof value === "string" && Object.hasOwn(companies, value);
}
export function validWay(value: unknown): value is Way {
  return typeof value === "string" && Object.hasOwn(ways, value);
}
// This adapter never checks a Tempo subscription or takes credentials.
export interface PlanAdapter {
  start(): Promise<{ preview: true; message: string }>;
}
export const chatGPTExample: PlanAdapter = {
  async start() {
    return { preview: true, message: "Example only. No sign-in took place. You won’t need a paid Tempo plan." };
  },
};

// Structural match for the accounts part's Ways interface.
export const Ways = {
  acceptsOwnKey(company: string) {
    return validCompany(company) && rules[company].key.allowed;
  },
};
