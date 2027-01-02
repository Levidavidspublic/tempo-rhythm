"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "../ui/button";

import { HubStorageWriteError, StaleHubReview, localHub } from "./local-account-hub";

export type Hub =
  | "Executor"
  | "ContextForge"
  | "Docker MCP Gateway"
  | "ToolHive"
  | "MCPJungle"
  | "Envoy AI Gateway"
  | "Microsoft MCP Gateway"
  | "AgentGateway"
  | "Apache APISIX"
  | "Apache ShenYu"
  | "Kuadrant MCP Gateway";
export type Snapshot = {
  hub: Hub;
  revision: string;
  expired: boolean;
  // Only personal imports, never shared or operator-configured apps.
  imports: string[];
  local?: {
    hubs: Hub[];
    checked?: { address: string; name: string };
    readyServers: string[];
    assignments: Record<string, string>;
    linked: string[];
    paused: string[];
    selected: string | null;
    available: string[];
    servers: string[];
    pausedServers: string[];
  };
};
export type Change =
  | { op: "reconnect" | "rotate" | "pause" }
  | { op: "switch"; hub: Hub }
  | { op: "renewAccount" | "link" | "unlink" | "select" | "clear" | "suspend" | "resume"; name: string }
  | { op: "import" | "pauseServer" | "resumeServer"; address: string }
  | { op: "assign" | "unassign" | "checkServer"; address: string; name: string }
  | { op: "moveAssignments"; name: string; to: string; addresses: string[] }
  | { op: "clearAssignments"; name: string; addresses: string[] }
  | { op: "forget"; address: string };

export type Manage = (request?: {
  change: Change;
  revision: string;
  reviewedHub?: Hub;
}) => Promise<Snapshot>;

export function AccountRecovery({
  manage,
  children,
  afterImport,
}: {
  manage: Manage;
  children?: ReactNode;
  afterImport?: string;
}) {
  const [state, setState] = useState<Snapshot>();
  const [review, setReview] = useState<{
    change: Change;
    label: string;
    detail: string;
  }>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const accountsHeading = useRef<HTMLHeadingElement>(null);
  const serversHeading = useRef<HTMLHeadingElement>(null);
  const sequence = useRef(0);
  const retry = useRef<HTMLButtonElement>(null);
  const timeout = useRef<number | undefined>(undefined);

  const run = useCallback(
    async (request?: Parameters<Manage>[0], imported?: string) => {
      const current = ++sequence.current;
      setBusy(true);
      setError("");
      setNotice("");
      try {
        // The hub may have completed a timed-out change. Never replay it automatically.
        const next = await Promise.race([
          manage(request),
          new Promise<never>((_, reject) => {
            timeout.current = window.setTimeout(() => reject(Error("Hub unavailable")), 15000);
          }),
        ]);
        if (sequence.current !== current) return;
        setState(next);
        if (next.local && request) {
          const op = request.change.op;
          if (["moveAssignments", "clearAssignments", "renewAccount", "link", "unlink", "select", "clear", "suspend", "resume"].includes(op))
            trigger.current = accountsHeading.current;
          if (["assign", "unassign", "import", "forget", "pauseServer", "resumeServer"].includes(op))
            trigger.current = serversHeading.current;
          if (op === "switch") trigger.current = heading.current;
        }
        if (request) {
          setNotice(
            {
              pause: "Access paused. Reconnect to restore your saved choices.",
              suspend: "Account paused. Reconnect it before choosing it again.",
              renewAccount: "Account access renewed. Server choices are unchanged.",
              resume: "Account reconnected. Your selection hasn’t changed.",
              select: "Account selected.",
              moveAssignments: "Active server assignments moved. Paused servers are unchanged.",
              clearAssignments: "Assignments cleared. Accounts and servers are still saved.",
              clear: "Selection cleared. Your accounts are still connected.",
              checkServer: next.local?.checked
                ? `Local check passed. ${next.local.checked.address} would use ${next.local.checked.name} on ${next.hub}.`
                : "No assignment verified.",
              assign: "Server account saved.",
              unassign: "Server account cleared.",
              pauseServer: "Server paused. Its address is still saved.",
              resumeServer: "Server reconnected.",
              link: "Account connected.",
              unlink: "Account disconnected.",
              import: "Server added.",
              reconnect: "Reconnected.",
              rotate: "Access renewed.",
              switch: "Hub changed.",
              forget: "Server removed from Tempo.",
            }[request.change.op]
          );
        } else if (imported && !next.expired && next.imports.includes(imported)) {
          setNotice("Server added.");
        } else if (trigger.current && !imported) {
          setNotice("Hub refreshed.");
        }
      } catch (reason) {
        if (sequence.current !== current) return;
        setState(undefined);
        if (reason instanceof StaleHubReview) {
          setError(
            "Couldn’t confirm the change. This hub changed during review. Reload to see the latest choices."
          );
        } else if (request?.change.op === "checkServer") {
          setError("Couldn’t check the saved assignment. Reload the hub to review access.");
        } else if (reason instanceof HubStorageWriteError) {
          setError(
            (request ? "Couldn’t confirm the change. " : "") +
              "This tab couldn’t save the examples. Check browser storage and reload."
          );
        } else
          setError(
            manage === localHub && reason instanceof SyntaxError
              ? "Saved examples are unreadable. Nothing was overwritten. Open a fresh tab to start again."
              : manage === localHub && !request
              ? "Can’t read the examples in this tab. Allow tab storage or open a fresh tab to start again."
              : request
                ? "Couldn’t confirm the change. Reload to check before trying again."
                : "Couldn’t load your hub. Check the connection and reload."
          );
      } finally {
        if (sequence.current === current) {
          window.clearTimeout(timeout.current);
          setBusy(false);
        }
      }
    },
    [manage]
  );

  useEffect(() => {
    if (afterImport) trigger.current = heading.current;
    setReview(undefined);
    setState(undefined);
    void run(undefined, afterImport);
    return () => {
      window.clearTimeout(timeout.current);
      sequence.current++;
    };
  }, [run, afterImport]);

  useEffect(() => {
    if (review) dialog.current?.showModal();
    else if (!busy && trigger.current) {
      // A removed import no longer has a button to return to.
      if (document.activeElement === document.body || document.activeElement === trigger.current)
        (
          retry.current ?? (trigger.current.isConnected ? trigger.current : heading.current)
        )?.focus();
      trigger.current = null;
    }
  }, [review, busy]);

  function action(change: Change, label: string, detail: string) {
    const primary = state?.expired
      ? change.op === "reconnect"
      : state?.local && change.op === "rotate";
    return (
      <Button
        type="button"
        variant={primary && !review ? "default" : "outline"}
        size="touch"
        disabled={busy}
        aria-haspopup="dialog"
        aria-label={label}
        onClick={(event) => {
          trigger.current = event.currentTarget;
          setReview({ change, label, detail });
        }}
      >
        {change.op === "forget"
          ? "Remove server"
          : change.op === "pauseServer"
            ? "Pause"
            : change.op === "resumeServer"
              ? "Reconnect"
              : label}
      </Button>
    );
  }
  function accountAssignments(name: string, local: NonNullable<Snapshot["local"]>) {
    const addresses = Object.keys(local.assignments).filter(
      (address) => local.assignments[address] === name
    );
    if (!addresses.length) return null;
    const active = addresses.filter((address) => local.readyServers.includes(address));
    const to = local.selected;
    const servers = addresses.map((address) => {
      const server = new URL(address).hostname.split(".")[0];
      return local.pausedServers.includes(address) ? server + " (paused)" : server;
    });
    return (
      <>
        <span style={{ width: "100%" }}>{name} is assigned to {servers.join(" and ")}.</span>
        {to && to !== name && active.length > 0 &&
          action(
            { op: "moveAssignments", name, to, addresses: active },
            `Move active servers from ${name} to ${to}`,
            `On ${state?.hub}, switch ${active.join(" and ")} from ${name} to ${to}. Paused servers stay with their current account.`
          )}
        {action(
          { op: "clearAssignments", name, addresses },
          "Clear assignments for " + name,
          `Stop using ${name} for ${servers.join(" and ")} on ${state?.hub}. Keep the account, saved servers and pause settings. No other account will take its place.`
        )}
      </>
    );
  }

  function serverAccount(address: string, local: NonNullable<Snapshot["local"]>) {
    const assigned = local.assignments[address];
    const selected = local.selected;
    const server = new URL(address).hostname.split(".")[0];
    return (
      <>
        <span>{assigned ? `Server account: ${assigned}` : "No account assigned."}</span>
        {assigned && (
          <span>{local.readyServers.includes(address) ? "Ready in this tab." : "Access paused."}</span>
        )}
        {assigned && local.readyServers.includes(address) &&
          action(
            { op: "checkServer", address, name: assigned },
            `Check ${server} with ${assigned}`,
            `Check the saved assignment for ${address} on ${state?.hub}. Only ${assigned} will be checked. No service is contacted.`
          )}
        {local.checked?.address === address && local.checked.name === assigned && (
          <span>Local check passed. {server} would use {assigned} on {state?.hub}.</span>
        )}
        {selected && selected !== assigned && !local.pausedServers.includes(address) &&
          action(
            { op: "assign", address, name: selected },
            `Use ${selected} for ${server}`,
            `Save ${selected} for ${address}${assigned ? " instead of " + assigned : ""}. This choice stays here when you select another account.`
          )}
        {assigned &&
          action(
            { op: "unassign", address, name: assigned },
            `Clear ${server} account`,
            `Stop using ${assigned} for ${address}. Keep both the server and account.`
          )}
      </>
    );
  }
  const other = state?.hub === "Executor" ? "ContextForge" : "Executor";
  return (
    <>
      <section
        className="paper stack"
        aria-label="Connected accounts"
        aria-labelledby="account-hub-heading"
      >
        <h2 id="account-hub-heading" tabIndex={-1} ref={heading}>
          {state?.hub ?? "Account hub"}
        </h2>
        <output aria-live="polite" aria-atomic="true">
          {busy ? (state ? "Updating access…" : "Loading account hub…") : notice}
        </output>
        {error && (
          <>
            <p role="alert">{error}</p>
            <Button
              ref={retry}
              type="button"
              disabled={busy}
              size="touch"
              onClick={(event) => {
                trigger.current = event.currentTarget;
                void run();
              }}
            >
              Reload hub
            </Button>
          </>
        )}
        {state && (
          <>
            {state.expired && (
              <p>
                {state.local
                  ? "Reconnect to see this hub’s examples."
                  : "Access expired. Reconnect to see your accounts."}
              </p>
            )}
            <div className="line">
              {action(
                { op: "reconnect" },
                `Reconnect ${state.hub}`,
                state.local
                  ? "Restore this hub’s example accounts and servers in this tab."
                  : "Sign in again with the same identity to restore your saved servers."
              )}
              {!state.expired &&
                action(
                  { op: "rotate" },
                  "Renew access",
                  "Replace this hub’s current grant. Pending approvals will expire."
                )}
              {state.local &&
                !state.expired &&
                action(
                  { op: "pause" },
                  "Pause access",
                  "Hide accounts and servers on this hub until you reconnect. Saved choices stay in this tab."
                )}
            </div>
            {state.local && !state.expired && (
              <div className="line">
                <Button
                  type="button"
                  size="touch"
                  variant="outline"
                  disabled={busy}
                  onClick={() => accountsHeading.current?.focus()}
                >
                  Jump to accounts
                </Button>
                <Button
                  type="button"
                  size="touch"
                  variant="outline"
                  disabled={busy}
                  onClick={() => serversHeading.current?.focus()}
                >
                  Jump to servers
                </Button>
              </div>
            )}
            {state.local && <h3>Switch hub</h3>}
            <div className="line">
              {(state.local?.hubs ?? [other])
                .filter((hub) => hub !== state.hub)
                .map((other) => (
                  <span key={other}>
                    {action(
                      { op: "switch", hub: other },
                      `Use ${other}`,
                      "Accounts and servers stay with their own hub. No access is copied."
                    )}
                  </span>
                ))}
            </div>
            {!state.expired && (
              <>
                {state.local && (
                  <>
                    <h3 ref={accountsHeading} tabIndex={-1}>
                      Linked accounts
                    </h3>
                    <p>
                      {!state.local.linked.length
                        ? "No accounts connected here."
                        : state.local.selected
                          ? `Selected account: ${state.local.selected}`
                          : "No account selected."}
                    </p>
                    {state.local.linked.length > 0 &&
                      state.local.linked.length === state.local.paused.length && (
                        <p>All accounts are paused. Reconnect one to choose it.</p>
                      )}
                    <div className="stack">
                      {state.local.linked.map((name) => (
                        <fieldset key={name} aria-label={name}>
                          <div className="line">
                            {state.local?.paused.includes(name) ? (
                              <>
                                <span>{name} is paused.</span>
                                {action(
                                  { op: "resume", name },
                                  "Reconnect " + name,
                                  "Make this account available again without selecting it."
                                )}
                              </>
                            ) : (
                              <>
                                {state.local?.selected === name
                                  ? action(
                                      { op: "clear", name },
                                      "Clear selection",
                                      `Stop using ${name} as the selected account. It stays connected.`
                                    )
                                  : action(
                                      { op: "select", name },
                                      `Choose ${name}`,
                                      `Remember ${name} for ${state.hub} in this tab. Other accounts stay connected.`
                                    )}
                                {action(
                                  { op: "renewAccount", name },
                                  "Renew " + name,
                                  `Replace only the local grant for ${name} on ${state.hub}. Keep its server assignments and all other accounts unchanged.`
                                )}
                                {action(
                                  { op: "suspend", name },
                                  "Pause " + name,
                                  "Keep this account linked but unavailable. Clear its selection and server assignments."
                                )}
                              </>
                            )}
                            {action(
                              { op: "unlink", name },
                              "Disconnect " + name,
                              "Only this example account will be disconnected from " +
                                state.hub +
                                ". Its server assignments will be cleared."
                            )}
                            {state.local && accountAssignments(name, state.local)}
                          </div>
                        </fieldset>
                      ))}
                    </div>
                    {!state.local.available.length && <p>All example accounts are linked.</p>}
                    <div className="line">
                      {state.local.available.map((name) => (
                        <span key={name}>
                          {action(
                            { op: "link", name },
                            "Connect " + name,
                            "Link this example account to " + state.hub + " in this tab."
                          )}
                        </span>
                      ))}
                    </div>
                  </>
                )}
                <div className="line">
                  <h3 ref={serversHeading} tabIndex={-1}>
                    Personal MCP servers
                  </h3>
                  <Button
                    type="button"
                    size="touch"
                    variant="outline"
                    disabled={busy}
                    onClick={(event) => {
                      trigger.current = event.currentTarget;
                      void run();
                    }}
                  >
                    Refresh servers
                  </Button>
                </div>
                {state.local && (
                  <div className="line">
                    <Button type="button" size="touch" variant="outline" disabled={busy}
                      onClick={() => accountsHeading.current?.focus()}>
                      Back to accounts
                    </Button>
                    <Button type="button" size="touch" variant="outline" disabled={busy}
                      onClick={() => heading.current?.focus()}>
                      Back to hub
                    </Button>
                  </div>
                )}
                {!state.imports.length && <p>No personal servers saved here.</p>}
                {state.local && state.imports.length > 0 && (
                  state.local.pausedServers.length === state.imports.length
                    ? <p>All servers are paused. Reconnect one to assign an account.</p>
                    : !state.local.linked.length
                      ? <p>Connect an account above to assign it to a server.</p>
                      : state.local.paused.length === state.local.linked.length
                        ? <p>Reconnect an account above before assigning a server.</p>
                        : !state.local.selected &&
                        <p>Choose an account above to assign it to a server.</p>
                )}
                {state.local?.servers.length === 0 && <p>All example servers are saved.</p>}
                {state.local?.servers.map((address) => (
                  <div key={address} className="line">
                    {action(
                      { op: "import", address },
                      "Add " + new URL(address).hostname.split(".")[0] + " server",
                      address + " will be saved here. No network request will be made."
                    )}
                  </div>
                ))}
                {state.imports.map((address) => (
                  <fieldset key={address} aria-label={address} style={{ minWidth: 0 }}>
                    <div className="line">
                      <bdi style={{ width: "100%" }}>{address}</bdi>
                      {state.local && serverAccount(address, state.local)}
                      {state.local &&
                        (state.local.pausedServers.includes(address) ? (
                          <>
                            <span>Server paused.</span>
                            {action(
                              { op: "resumeServer", address },
                              `Reconnect ${address}`,
                              "Make this saved example server available again in this tab."
                            )}
                          </>
                        ) : (
                          action(
                            { op: "pauseServer", address },
                            `Pause ${address}`,
                            "Keep this address saved but unavailable until you reconnect it."
                          )
                        ))}
                      {action(
                        { op: "forget", address },
                        `Remove server ${address}`,
                        "Remove this server from Tempo only. The account stays with the provider."
                      )}
                    </div>
                  </fieldset>
                ))}
              </>
            )}
            {review && (
              <dialog
                ref={dialog}
                aria-labelledby="hub-question"
                aria-describedby={
                  review.change.op === "forget" ? "hub-address hub-detail" : "hub-detail"
                }
                style={{
                  margin: "auto",
                  boxSizing: "border-box",
                  maxWidth: "min(90vw, 32rem)",
                  color: "inherit",
                  background: "var(--tp-paper)",
                  border: 0,
                }}
                onCancel={() => setReview(undefined)}
                onKeyDown={(event) => {
                  if (event.key !== "Tab") return;
                  const [cancel, confirm] = event.currentTarget.querySelectorAll("button");
                  if (event.target === (event.shiftKey ? cancel : confirm)) {
                    event.preventDefault();
                    (event.shiftKey ? confirm : cancel).focus();
                  }
                }}
              >
                <div className="stack">
                  <h3 id="hub-question">
                    {review.change.op === "forget" ? "Remove server?" : <bdi>{review.label}?</bdi>}
                  </h3>
                  {review.change.op === "forget" && (
                    <bdi id="hub-address">{review.change.address}</bdi>
                  )}
                  <p id="hub-detail">{review.detail}</p>
                  <div className="line">
                    <Button
                      type="button"
                      size="touch"
                      variant="outline"
                      onClick={() => setReview(undefined)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      size="touch"
                      onClick={() => {
                        setReview(undefined);
                        void run({
                          revision: state.revision,
                          ...(state.local ? { reviewedHub: state.hub } : {}),
                          change: review.change,
                        });
                      }}
                    >
                      Confirm
                    </Button>
                  </div>
                </div>
              </dialog>
            )}
          </>
        )}
      </section>
      {children && state && !state.expired && (
        <div inert={busy} aria-busy={busy} key={state.revision}>
          {children}
        </div>
      )}
    </>
  );
}

export function LocalAccountSettings() {
  return (
    <div
      className="tf"
      data-tempo-flow=""
      lang="en"
      dir="ltr"
      style={{ display: "block", height: "auto" }}
    >
      <main
        className="stack"
        style={{
          display: "flex",
          height: "auto",
          width: "min(100%, 48rem)",
          marginInline: "auto",
          padding: "2rem 1.5rem 3rem",
          fontSize: "1.125rem",
          boxSizing: "border-box",
        }}
      >
        <h1>Connected accounts</h1>
        <p>Local examples only. Changes last until you close this tab. No service is contacted.</p>
        <AccountRecovery manage={localHub} />
        <a href="/settings/integrations" style={{ textDecoration: "underline" }}>
          Back to integrations
        </a>
      </main>
    </div>
  );
}
