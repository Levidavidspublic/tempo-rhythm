export type AppGrant = { path: string; read: boolean; write: boolean };
export type RoomApp = { path: string; name: string; canRead: boolean; canWrite: boolean };
export type AgentSetup = {
  handle: string;
  name: string;
  version: number;
  role: string;
  instructions: string;
  apps: AppGrant[];
};
export type Change = {
  id: string;
  roomId: string;
  handle: string;
  app: string;
  action: string;
  before: string | null;
  after: string;
  digest: string;
  status: "waiting" | "approved" | "declined";
  createdAt: number;
};
