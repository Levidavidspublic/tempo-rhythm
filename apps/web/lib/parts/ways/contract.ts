import type { Company, Wake, Way } from "./rules";

// Only the owner list projection from agent-link. No bearer, rights or letter text.
export interface AgentLink {
  id: string;
  program: "Cloudroom" | "Claude" | "Codex" | "OpenMausBot" | "Another one";
  expires: string;
}
export const agentSetup = "/connect-agent";
export const keySetup = "/settings/ai-keys";
export const exampleLink: AgentLink = {
  id: "00000000-0000-4000-8000-000000000003",
  program: "Codex",
  expires: "2030-01-01T00:00:00Z",
};
export const states = {
  calling: "Calling your agent.",
  called: "Called, not yet seen.",
  seen: "Your agent checked its inbox.",
  failed: "No answer yet. Tempo will try again.",
  exhausted: "No answer after three tries. Your agent can still check its inbox.",
  stopped: "This connection ended. Connect your agent again.",
};
export type View = {
  version: number;
  company: Company | null;
  way: Exclude<Way, "plan"> | null;
  wake: Wake;
  link: string | null;
  links: AgentLink[];
  available: boolean;
  agentAccess: boolean;
  status: keyof typeof states | null;
  claude: boolean;
  preview: boolean;
};
export type Command =
  | { op: "read" | "preview" }
  | { op: "clear"; version: number }
  | { op: "save"; version: number; company: Company; way: Way; wake: Wake;
      link?: string; address?: string; secret?: string };
export type Answer = View | { message: string };
