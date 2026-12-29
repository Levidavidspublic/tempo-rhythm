import { createRoot } from "react-dom/client";
import { AccountRecovery, type Manage } from "./AccountRecovery";
import { ConnectedAccounts } from "./ConnectedAccounts";
import type { AccountResult } from "../../lib/connected-services";

// Only the local browser fixture supplies these bindings. Never fall back to the network.
const { localAccountHub, localExecutor } = window as Window & {
  localAccountHub?: Manage;
  localExecutor?: (command: Record<string, unknown>) => Promise<AccountResult>;
};
const root = createRoot(document.querySelector("#flow-content")!);
let revision = 0;
function render(imported?: string) {
  if (!localAccountHub || !localExecutor) {
    root.render(<p role="alert">Local Executor is unavailable.</p>);
    return;
  }
  root.render(
    <AccountRecovery key={revision} manage={localAccountHub} afterImport={imported}>
      <ConnectedAccounts />
    </AccountRecovery>
  );
}

const localFetch: Window["fetch"] = async (url, init) => {
  if (!localExecutor || url !== "/api/connect/executor" || init?.method !== "POST") throw Error();
  const command = JSON.parse(String(init.body));
  const result = await localExecutor(command);
  if (command.op === "import" && command.challenge && !result.challenge) {
    revision++;
    render(command.service);
  }
  return Response.json(result);
};

Object.assign(window, { fetch: localFetch });
render();
