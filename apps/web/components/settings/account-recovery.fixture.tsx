import { createRoot } from "react-dom/client";
import { AccountRecovery, type Manage } from "./AccountRecovery";
import { ConnectedAccounts } from "./ConnectedAccounts";

// Only the local browser fixture supplies this binding. No network fallback.
const { localAccountHub } = window as Window & { localAccountHub?: Manage };
const root = createRoot(document.querySelector("#flow-content")!);
root.render(
  localAccountHub ? (
    <AccountRecovery manage={localAccountHub}>
      <ConnectedAccounts />
    </AccountRecovery>
  ) : (
    <ConnectedAccounts />
  )
);
