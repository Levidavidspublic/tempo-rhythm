export const services = {
  calendar: ["Google Calendar", "Read upcoming events"],
  gmail: ["Gmail", "Read message subjects only"],
  github: ["GitHub", "Read public repositories"],
  todoist: ["Todoist", "Read tasks · Add a task with your approval"],
  notion: ["Notion", "Read shared page titles"],
} as const;

export type Account = { id: string; name: string; lastUsed: string | null };
export type Service = {
  key: string;
  name: string;
  permissions: string;
  accounts: Account[];
  publicServer?: boolean;
  unavailable?: boolean;
  removable?: boolean;
};
export type AccountResult = {
  services?: Service[];
  signIn?: boolean;
  revoked?: boolean;
  url?: string;
  challenge?: string;
  information?: string[];
};
