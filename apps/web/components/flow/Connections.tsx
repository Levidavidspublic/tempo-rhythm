import "./areas/connected-accounts.css";
import { useCallback, useEffect, useState } from "react";
import { Button, Field } from "./ui";

export async function requestConnection<T>(action: string, input: unknown): Promise<T> {
  const result = await fetch("/api/connect/" + action, {
    method: "POST",
    headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify(input),
    cache: "no-store",
    redirect: "error",
  });
  if (!result.ok) throw Error(String(result.status));
  return result.json();
}

type Tokens = { tokens: { name: string; id: string; lastUsed: number | null }[]; token?: string };
export function TokensCard() {
  // With this switch on, the old address is closed. Agents come in over their own page.
  const ways = process.env.NEXT_PUBLIC_TEMPO_PART_WAYS === "1";
  const [data, set] = useState<Tokens>();
  const [error, warn] = useState("");
  const [busy, lock] = useState(true);
  const change = useCallback(async (op: string, fields = {}) => {
    lock(true);
    warn("");
    try {
      set(await requestConnection<Tokens>("tokens", { op, ...fields }));
    } catch (e) {
      warn(
        e instanceof Error && e.message === "409"
          ? "Revoke a token first. The limit is ten."
          : "Couldn’t update tokens. Try again."
      );
    } finally {
      lock(false);
    }
  }, []);
  useEffect(() => {
    void change("list");
  }, [change]);
  return (
    <section className="paper stack">
      <h2>Connect an assistant to Tempo</h2>
      {ways ? (
        <>
          <p>
            <a href="/connect-agent">Set up an assistant</a> on its own page. There each one gets
            its own access, with the address and the token it needs.
          </p>
          <p>
            Connections made here before no longer work. Make each one again on that page, then
            revoke its old token here.
          </p>
        </>
      ) : (
        <p>Each token can read and change your planner. Use one per assistant.</p>
      )}
      {!ways && (
        <form
          className="line"
          onSubmit={(event) => {
            event.preventDefault();
            const name = new FormData(event.currentTarget).get("name");
            void change("create", { name });
            event.currentTarget.reset();
          }}
        >
          <Field label="Token name" name="name" required maxLength={80} placeholder="Executor" />
          <button type="submit" disabled={busy}>
            Create token
          </button>
        </form>
      )}
      {error && (
        <p role="alert">
          {error} <Button onClick={() => void change("list")}>Reload</Button>
        </p>
      )}
      {data?.token && (
        <div className="stack">
          <Field
            label="Copy now. This token is shown once."
            autoComplete="off"
            readOnly
            value={data.token}
            onFocus={(e) => e.target.select()}
          />
          <Button onClick={() => set({ tokens: data.tokens })}>Hide token</Button>
        </div>
      )}
      {!ways && (
        <p>
          Use Streamable HTTP at{" "}
          <code>{typeof window === "undefined" ? "" : window.location.origin}/api/mcp</code> with a
          Bearer token.
        </p>
      )}
      {data?.tokens.map((t) => (
        <div key={t.id} className="line">
          <bdi>{t.name}</bdi>
          <span className="quiet">
            {t.lastUsed ? new Date(t.lastUsed).toLocaleString() : "Never used"}
          </span>
          <Button disabled={busy} onClick={() => void change("revoke", { id: t.id })}>
            Revoke
          </Button>
        </div>
      ))}
    </section>
  );
}
