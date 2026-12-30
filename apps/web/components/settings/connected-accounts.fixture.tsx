import { createRoot } from "react-dom/client";
import { ConnectedAccounts } from "./ConnectedAccounts";

createRoot(document.querySelector("#flow-content")!).render(<ConnectedAccounts />);
