import { Empty } from "./ui";

/** Which agent works on what, and its last update. The updates branch fills this screen. */
export function AgentMap() {
  return (
    <section>
      <h2>Your agents</h2>
      <Empty>No agents are working. When one starts, you will see it here.</Empty>
    </section>
  );
}
