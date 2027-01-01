import { createRoot } from "react-dom/client";
import { Context, type View } from "../../flow/ui";
import { useMessageLink } from "../agent-give/Door";
import Box from "./Box";

function Fixture() {
  useMessageLink("coach", id => { document.title = id; });
  const view = {
    uid: location.search || "one", account: { premium: true }, mock: false,
    create: async (_: string, fields: { title: string }, id: string) => {
      sessionStorage.setItem("created:" + id, fields.title);
      return id;
    },
    go: (_: string, id: string) => { document.title = sessionStorage.getItem("created:" + id) ?? ""; },
  } as unknown as View;
  return <Context.Provider value={view}><main>
    {process.env.NEXT_PUBLIC_TEMPO_PART_AGENT_BOX === "1" && <Box />}
  </main></Context.Provider>;
}

createRoot(document.body).render(<Fixture />);
