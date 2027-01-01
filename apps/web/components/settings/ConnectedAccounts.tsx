"use client";

import { askWords } from "@/components/coach-crisis/WritingField";
import { useEffect, useRef, useState } from "react";
import { Button } from "../ui/button";
import type { AccountResult } from "../../lib/connected-services";

type Command = Record<string, unknown>;
async function send(command: Command): Promise<AccountResult> {
  const response = await fetch("/api/connect/executor", {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    headers: {
      "content-type": "application/json",
      "x-tempo-session": "1",
      "x-tempo-accounts": "1",
    },
    body: JSON.stringify(command),
  });
  if (!response.ok) throw Error();
  return response.json();
}

export function ConnectedAccounts() {
  const [data, setData] = useState<AccountResult>();
  const [pending, ask] = useState<{ command: Command; question: string }>();
  const confirmation = useRef<HTMLElement>(null);
  useEffect(() => {
    if (pending) confirmation.current?.focus();
  }, [pending]);
  const [busy, lock] = useState(false);
  const [retry, setRetry] = useState(false);
  const [notice, say] = useState("");
  const [titles, show] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    void send({ op: "list" }).then(
      (result) => {
        if (active) setData(result);
      },
      () => {
        if (active) say("Couldn’t load your accounts.");
      },
    );
    return () => {
      active = false;
    };
  }, []);
  async function run(command: Command, question?: string) {
    ask(undefined);
    lock(true);
    say("");
    show([]);
    try {
      const result = await send(command);
      if (result.signIn) {
        setData(result);
        say("Sign in again to manage accounts.");
        return;
      }
      if (result.challenge) {
        if (!question) throw Error();
        ask({ command: { ...command, challenge: result.challenge }, question });
        return;
      }
      if (result.url) {
        if (new URL(result.url).protocol !== "https:") throw Error();
        location.assign(result.url);
        return;
      }
      if (command.op === "signOut" && result.revoked !== undefined) {
        setRetry(!result.revoked);
        setData({ signIn: true });
        if (result.revoked) say("Signed out of account management.");
        return;
      }
      if (command.op === "call") {
        show(result.information ?? []);
        say(
          command.tool === "read" &&
            !String(command.service).startsWith("https:")
            ? result.information?.length
              ? "From this account"
              : "No results."
            : "Call completed.",
        );
      }
      if (command.op === "removeServer") say("Server removed.");
      if (command.op === "disconnect") say("Account disconnected.");
      if (command.op === "list") setData(result);
      else {
        try {
          setData(await send({ op: "list" }));
        } catch {
          say(message => [message, "Couldn’t refresh accounts."].filter(Boolean).join(" "));
        }
      }
    } catch {
      say("Couldn’t verify the result. Refresh before trying again.");
    } finally {
      lock(false);
    }
  }
  if (!notice && (!data || (!data.services && !data.signIn))) return null;
  return (
    <section className="paper stack" aria-label="Connected accounts">
      <h2>Connected accounts</h2>
      <p>
        Choose an account for each request. Tempo asks before making changes.
      </p>
      {pending && (
        <section
          tabIndex={-1}
          ref={confirmation}
          role="alert"
          className="paper stack"
        >
          <h3>Allow this once?</h3>
          <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
            <bdi>{pending.question}</bdi>
          </p>
          <div className="line">
            <Button
              size="touch"
              type="button"
              onClick={() => void run(pending.command)}
            >
              Yes, allow once
            </Button>
            <Button
              size="touch"
              variant="outline"
              type="button"
              onClick={() => ask(undefined)}
            >
              Cancel
            </Button>
          </div>
        </section>
      )}
      <fieldset
        disabled={busy || !!pending}
        className="stack"
        style={{ border: 0, padding: 0, minWidth: 0 }}
      >
        {data?.signIn ? (
          <Button
            type="button"
            size="touch"
            onClick={() => void run({ op: "start" })}
          >
            Sign in to Executor for accounts
          </Button>
        ) : (
          data?.services?.map((service) => (
            <section className="stack" key={service.key}>
              <div className="line">
                <h3 style={{ overflowWrap: "anywhere" }}>{service.name}</h3>
                {service.removable && (
                  <Button
                    type="button"
                    size="touch"
                    variant="outline"
                    onClick={() =>
                      void run(
                        { op: "removeServer", service: service.key },
                        service.name + "\nRemove this MCP app from Executor? Saved accounts stay in Executor.",
                      )
                    }
                  >
                    Remove server
                  </Button>
                )}
                {!service.unavailable && !service.publicServer && (
                  <Button
                    size="touch"
                    variant="outline"
                    type="button"
                    onClick={() =>
                      void run({ op: "connect", service: service.key })
                    }
                  >
                    {service.accounts.length ? "Connect another" : "Connect"}
                  </Button>
                )}
              </div>
              {service.unavailable && <p>Can’t reach this service.</p>}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns:
                    "repeat(auto-fit,minmax(min(100%, 15rem),1fr))",
                  gap: "1rem",
                }}
              >
                {service.accounts.map((account) => {
                  const base = { service: service.key, account: account.id };
                  const name = service.name + " · " + account.name;
                  return (
                    <article
                      className="paper stack"
                      key={account.id}
                      style={{ overflowWrap: "anywhere" }}
                    >
                      <strong>
                        <bdi>{account.name}</bdi>
                      </strong>
                      <span>{service.permissions}</span>
                      <small>
                        Last used in Tempo ·{" "}
                        {account.lastUsed
                          ? new Date(account.lastUsed).toLocaleString()
                          : "Never"}
                      </small>
                      {service.key.startsWith("https:") ? (
                        <Button
                          size="touch"
                          variant="outline"
                          type="button"
                          onClick={() => {
                            const tool = askWords("Tool name");
                            if (!tool) return;
                            const raw = askWords(
                              "Tool arguments as JSON",
                              "{}",
                            );
                            if (!raw) return;
                            try {
                              void run(
                                {
                                  ...base,
                                  op: "call",
                                  tool,
                                  input: JSON.parse(raw),
                                },
                                name +
                                  "\nAllow " +
                                  tool +
                                  " once? This can change data or spend money.\n" +
                                  raw,
                              );
                            } catch {
                              say("Enter a JSON object.");
                            }
                          }}
                        >
                          Run MCP tool
                        </Button>
                      ) : (
                        <Button
                          size="touch"
                          variant="outline"
                          type="button"
                          onClick={() =>
                            void run({ ...base, op: "call", tool: "read" })
                          }
                        >
                          Read from <bdi>{account.name}</bdi>
                        </Button>
                      )}
                      {service.key === "todoist" && (
                        <Button
                          size="touch"
                          variant="outline"
                          type="button"
                          onClick={() => {
                            const text = askWords("Task title");
                            if (text)
                              void run(
                                { ...base, op: "call", tool: "addTask", text },
                                name + "\nAdd this task?\n" + text,
                              );
                          }}
                        >
                          Add task
                        </Button>
                      )}
                      <Button
                        size="touch"
                        variant="outline"
                        type="button"
                        onClick={() =>
                          void run(
                            { ...base, op: "disconnect" },
                            service.publicServer
                              ? name + "\nRemove this MCP app from Executor?"
                              : name +
                                  "\nDelete this saved account from Executor? Other apps using it may lose access.",
                          )
                        }
                      >
                        Disconnect
                      </Button>
                    </article>
                  );
                })}
              </div>
            </section>
          ))
        )}
        <div className="line">
          <Button
            size="touch"
            variant="outline"
            type="button"
            onClick={() => void run({ op: "list" })}
          >
            Refresh accounts
          </Button>
          {data?.services && (
            <Button
              size="touch"
              variant="outline"
              type="button"
              onClick={() => {
                const service = askWords(
                  "HTTPS server address ending in /mcp, /sse or /. Leave out keys and query parameters.",
                );
                if (service)
                  void run(
                    { op: "import", service },
                    "Add this server to Executor? Only use servers you trust.\n" +
                      service,
                  );
              }}
            >
              Add MCP server
            </Button>
          )}
          {data?.services ? (
            <Button
              size="touch"
              variant="outline"
              type="button"
              onClick={() =>
                void run(
                  { op: "signOut" },
                  "Remove Tempo’s account management access? Accounts stay in Executor.",
                )
              }
            >
              Sign out of account management
            </Button>
          ) : null}
        </div>
      </fieldset>
      {retry && (
        <div role="alert">
          Disconnected here. Remove Tempo in Executor to revoke its grant.
          <Button
            type="button"
            size="touch"
            disabled={busy || !!pending}
            onClick={() => void run({ op: "signOut" }, "Sign out of account management?")}
          >
            Try again
          </Button>
        </div>
      )}
      <output>{busy ? "Working…" : notice}</output>
      {!!titles.length && (
        <ul>
          {titles.map((title, i) => (
            <li key={i}>
              <bdi>{title}</bdi>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
