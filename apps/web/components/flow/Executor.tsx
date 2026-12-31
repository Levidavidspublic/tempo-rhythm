import { ConnectedAccounts } from "../settings/ConnectedAccounts";
import { useEffect, useState } from "react";
import { useBetaAccess } from "@/lib/insforge/beta-entry";
import { requestConnection } from "./Connections";
import { betaRoute } from "./routes";
import { Button, useFlow } from "./ui";

export function Executor() {
  const [localAccounts, setLocalAccounts] = useState(false);
  const beta = useBetaAccess() !== null;
  useEffect(() => {
    // On the invite surface the proxy answers 404 for every address that is not a beta route.
    if (beta && !betaRoute("/settings/local-accounts")) return;
    const controller = new AbortController();
    // The local examples page owns the server-side availability check.
    void fetch("/settings/local-accounts", {
      method: "HEAD", redirect: "error", cache: "no-store", signal: controller.signal,
    }).then(response => setLocalAccounts(response.ok), () => {});
    return () => controller.abort();
  }, [beta]);
  return (
    <>
      {localAccounts && (
        <a href="/settings/local-accounts" lang="en" dir="ltr">
          Try connected accounts with local examples
        </a>
      )}
      <ConnectedAccounts />
      <ExecutorMcp />
    </>
  );
}

function ExecutorMcp() {
  const { connection } = useFlow();
  const [busy, lock] = useState(false);
  const [confirm, ask] = useState(false);
  const [off, disconnect] = useState(false);
  const [message, say] = useState(() =>
    typeof window !== "undefined" &&
    new URLSearchParams(location.search).get("executor") === "failed"
      ? "Couldn’t finish connecting. Try again."
      : ""
  );
  const connected =
    !off &&
    (connection === "connected" || connection === "needs_reauth" || connection === "unavailable");
  async function change(op: string) {
    lock(true);
    say("");
    try {
      const result = await requestConnection<{ url?: string; revoked?: boolean }>("executor", {
        op,
      });
      if (op === "start") {
        if (!result.url || new URL(result.url).protocol !== "https:") throw Error();
        location.assign(result.url);
      } else {
        disconnect(true);
        ask(false);
        say(
          result.revoked
            ? "Disconnected."
            : "Disconnected here. Remove Tempo in Executor to revoke its grant."
        );
      }
    } catch {
      say("Couldn’t reach Executor. Check the connection and try again.");
    } finally {
      lock(false);
    }
  }
  return (
    <section className="paper stack">
      <h2>Executor</h2>
      <p>
        {connected && connection === "connected"
          ? "Connected."
          : "Choose which apps Tempo can use in Executor."}
      </p>
      <div className="line">
        {(!connected || connection !== "connected") && (
          <Button className="primary" disabled={busy} onClick={() => void change("start")}>
            Connect Executor
          </Button>
        )}
        {connected && !confirm && <Button onClick={() => ask(true)}>Disconnect</Button>}
        {confirm && (
          <>
            <p>Remove access and erase saved tokens?</p>
            <Button disabled={busy} onClick={() => void change("disconnect")}>
              Yes, disconnect
            </Button>
            <Button disabled={busy} onClick={() => ask(false)}>
              Not now
            </Button>
          </>
        )}
      </div>
      <output>{busy ? "Working…" : message}</output>
    </section>
  );
}
