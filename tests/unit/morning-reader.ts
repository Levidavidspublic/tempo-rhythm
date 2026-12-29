import { crewClient } from "../../scripts/crew-client";

// The reader has only the public transport. No session cookies or database access.
export async function readInbox(post: Parameters<typeof crewClient>[0], reply?: string) {
  const agent = crewClient(post);
  const [id] = await agent.inbox();
  if (!id) throw Error("No assigned task");
  const task = await agent.get(id);
  if (task.phase !== "working") throw Error("Task unavailable");
  return reply ? agent.finish(id, reply) : agent.cancel(id);
}
