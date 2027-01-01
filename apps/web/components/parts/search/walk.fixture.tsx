import { createRoot } from "react-dom/client";
import { Drafts, openDrafts } from "@/components/flow/Pages";
import { Desk } from "./Search";

createRoot(document.body).render(
  <Drafts.Provider value={openDrafts("walk")}>
    <Desk />
  </Drafts.Provider>
);
