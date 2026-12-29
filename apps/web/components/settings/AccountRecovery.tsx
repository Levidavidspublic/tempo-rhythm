"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "../ui/button";

export type Hub = "Executor" | "ContextForge";
export type Snapshot = {
  hub: Hub;
  revision: string;
  expired: boolean;
  // Only personal imports, never shared or operator-configured apps.
  imports: string[];
};
export type Change =
  | { op: "reconnect" | "rotate" }
  | { op: "switch"; hub: Hub }
  | { op: "forget"; address: string };

export type Manage = (request?: { change: Change; revision: string }) => Promise<Snapshot>;

export function AccountRecovery({ manage, children }: { manage: Manage; children: ReactNode }) {
  const [state, setState] = useState<Snapshot>();
  const [review, setReview] = useState<{ change: Change; label: string; detail: string }>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const sequence = useRef(0);

  const run = useCallback(
    async (request?: Parameters<Manage>[0]) => {
      const current = ++sequence.current;
      setBusy(true);
      setError("");
      setNotice("");
      try {
        const next = await manage(request);
        if (sequence.current !== current) return;
        setState(next);
        if (request) {
          setNotice(
            {
              reconnect: "Reconnected.",
              rotate: "Access renewed.",
              switch: "Hub changed.",
              forget: "Server removed from Tempo.",
            }[request.change.op]
          );
        }
      } catch {
        if (sequence.current !== current) return;
        setState(undefined);
        setError(
          request
            ? "Couldn’t confirm the change. Reload to check before trying again."
            : "Couldn’t load your hub. Check the connection and reload."
        );
      } finally {
        if (sequence.current === current) setBusy(false);
      }
    },
    [manage]
  );

  useEffect(() => {
    void run();
    return () => {
      sequence.current++;
    };
  }, [run]);

  useEffect(() => {
    if (review) dialog.current?.showModal();
    else if (!busy && trigger.current) {
      // A removed import no longer has a button to return to.
      if (document.activeElement === document.body || document.activeElement === trigger.current)
        (trigger.current.isConnected ? trigger.current : heading.current)?.focus();
      trigger.current = null;
    }
  }, [review, busy]);

  function action(change: Change, label: string, detail: string) {
    return (
      <Button
        type="button"
        variant="outline"
        size="touch"
        disabled={busy}
        aria-label={label}
        onClick={(event) => {
          trigger.current = event.currentTarget;
          setReview({ change, label, detail });
        }}
      >
        {change.op === "forget" ? "Remove server" : label}
      </Button>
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
        <output>{busy ? (state ? "Updating access…" : "Loading account hub…") : notice}</output>
        {error && (
          <>
            <p role="alert">{error}</p>
            <Button
              type="button"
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
            {state.expired && <p>Access expired. Reconnect to see your accounts.</p>}
            <div className="line">
              {action(
                { op: "reconnect" },
                `Reconnect ${state.hub}`,
                "Sign in again with the same identity to restore your saved servers."
              )}
              {!state.expired &&
                action(
                  { op: "rotate" },
                  "Renew access",
                  "Replace this hub’s current grant. Pending approvals will expire."
                )}
              {action(
                { op: "switch", hub: other },
                `Use ${other}`,
                "Accounts and servers stay with their own hub. No access is copied."
              )}
            </div>
            {!state.expired && (
              <>
                <div className="line">
                  <h3>Personal MCP servers</h3>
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
                {!state.imports.length && <p>No personal servers saved here.</p>}
                {state.imports.map((address) => (
                  <div key={address} className="line">
                    <bdi>{address}</bdi>
                    {action(
                      { op: "forget", address },
                      `Remove server ${address}`,
                      "Remove this server from Tempo only. The account stays with the provider."
                    )}
                  </div>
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
                        void run({ revision: state.revision, change: review.change });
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
      {state && !state.expired && (
        <div inert={busy} key={state.revision}>
          {children}
        </div>
      )}
    </>
  );
}
