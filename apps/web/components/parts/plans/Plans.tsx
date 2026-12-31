"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { HelpFirst } from "@/components/flow/JobTeam";
import { Button, Field, Select } from "@/components/flow/ui";
import { names, validCode, type Action, type Plan, type Plans, type Result } from "@/lib/parts/plans/contract";
import styles from "./plans.module.css";

type Checkout = {
  Environment: { set(mode: "sandbox"): void };
  Initialize(options: { token: string; eventCallback(event: { name: string }): void }): void;
  Checkout: { open(options: {
    transactionId: string; settings: { showAddDiscounts: false; allowDiscountRemoval: false };
  }): void };
};
let loaded: Promise<Checkout> | undefined;
async function checkout(transactionId: string) {
  const token = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN;
  if (!token?.startsWith("test_")) throw Error("Test token required");
  loaded ??= new Promise<Checkout>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdn.paddle.com/paddle/v2/paddle.js";
    script.onerror = reject;
    script.onload = () => {
      try {
        const { Paddle } = window as Window & { Paddle?: Checkout };
        if (!Paddle) return reject();
        Paddle.Environment.set("sandbox");
        Paddle.Initialize({ token, eventCallback(event) {
          if (event.name === "checkout.completed") window.location.reload();
        } });
        resolve(Paddle);
      } catch (error) { reject(error); }
    };
    document.head.append(script);
  });
  const paddle = await loaded.catch((error) => {
    loaded = undefined;
    throw error;
  });
  paddle.Checkout.open({ transactionId, settings: { showAddDiscounts: false, allowDiscountRemoval: false } });
}

const day = (value: string) => new Date(value).toLocaleDateString(undefined, {
  day: "numeric", month: "short", year: "numeric", timeZone: value.length === 10 ? "UTC" : undefined,
});
const expiry = (value: string) => new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

function Coupons({ links, send }: { links: Plans["links"]; send(action: Action, note: string): void }) {
  const [message, setMessage] = useState("");
  return (
    <details>
      <summary>Make and manage coupons</summary>
      <p>Each link takes money off the first month. A saved test use or an open checkout holds a place.</p>
      <HelpFirst goal="cap">
        <form onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          const expires = new Date(String(fields.get("expires")));
          if (!(expires.getTime() > Date.now())) return setMessage("Choose a time in the future.");
          setMessage("");
          send({ op: "make", plan: fields.get("plan") as Plan, percent: Number(fields.get("percent")),
            cap: Number(fields.get("cap")), expires: expires.toISOString() }, "Your link is ready below.");
        }}>
          <Select name="plan" label="Plan" items={names} defaultValue="essential" />
          <Field label="Percent off" type="number" name="percent" defaultValue={20} min={1} max={99} required />
          <Field label="How many people?" type="number" name="cap" defaultValue={1} min={1} max={1000} required />
          <Field label="Ends at your local time" type="datetime-local" name="expires" required />
          <Button type="submit">Make link</Button>
        </form>
      </HelpFirst>
      <output>{message}</output>
      {!links.length && <p>No links yet.</p>}
      {links.map((link) => {
        const url = window.location.origin + "/plans#" + link.id;
        const ended = Date.parse(link.expires) <= Date.now();
        return (
          <section key={link.id}>
            <h3>{link.percent}% off {names[link.plan]}</h3>
            <p>{link.uses.length} of {link.cap} used · {ended ? "Ended" : link.stopped ? "Stopped" : "Ends"} {expiry(link.expires)}</p>
            <a href={url} dir="ltr">{url}</a>
            <div className={styles.actions}>
              <Button onClick={async () => {
                try { await navigator.clipboard.writeText(url); setMessage("Link copied."); }
                catch { setMessage("Select the link above and copy it."); }
              }}>Copy link</Button>
              {!ended && <Button onClick={() => send({ op: link.stopped ? "restart" : "stop", code: link.id },
                link.stopped ? "Link open again." : "Link stopped. Existing checkouts keep their place.")}>
                {link.stopped ? "Undo stop" : "Stop link"}
              </Button>}
            </div>
            {link.uses.length > 0 && <details>
              <summary>Who used this link?</summary>
              {link.uses.map((use) => <p key={use.person}>
                Account <bdi>{use.person}</bdi> · {use.state === "preview" ? "Test use" : use.state} · {day(use.at)}
              </p>)}
            </details>}
          </section>
        );
      })}
    </details>
  );
}

export default function MyPlan() {
  const [view, setView] = useState<Plans>();
  const [code, setCode] = useState<string>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const pending = useRef<AbortController | null>(null);
  const send = useCallback(async (action: Action, message = "") => {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError("");
    setNote("");
    try {
      const response = await fetch("/api/plans", {
        method: "POST", headers: { "content-type": "application/json", "x-tempo-session": "1" },
        body: JSON.stringify(action), signal: AbortSignal.any([controller.signal, AbortSignal.timeout(18000)]),
      });
      if (response.status === 403) {
        setView(undefined);
        return setError("This account doesn’t have access. Sign in with an approved account.");
      }
      if (response.status === 409) return setError("This changed. Check your plan again.");
      if (!response.ok) throw Error();
      const result: Result = await response.json();
      if (controller.signal.aborted) return;
      if (result.view) setView(result.view);
      if (result.url) window.location.assign(result.url);
      if (result.transaction) await checkout(result.transaction);
      setNote(message);
    } catch {
      if (!controller.signal.aborted) setError("We couldn’t check your plan. Please try again.");
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  }, []);
  useEffect(() => {
    function open() {
      const hash = window.location.hash.slice(1);
      const id = validCode(hash) ? hash : undefined;
      setCode(id);
      pending.current?.abort();
      pending.current = null;
      void send({ op: "read", code: id });
    }
    open();
    window.addEventListener("hashchange", open);
    return () => {
      window.removeEventListener("hashchange", open);
      pending.current?.abort();
      pending.current = null;
    };
  }, [send]);

  const order = view?.order;
  const saved = code && view?.saved.includes(code);
  const offer = view?.offer;
  const current = view && view.access !== "free" ? names[view.access] : "Free";
  return (
    <main className={styles.page}>
      <div className={styles.column}>
        <a href="/settings">Back to settings</a>
        <header>
          <h1>My plan</h1>
          {view && <p><strong>{current}</strong>{view.charging ? " · Paddle test checkout" : " · free during the test"}</p>}
        </header>
        <output>{busy ? "Checking your plan…" : note}</output>
        {error && <div role="alert"><p>{error}</p><Button onClick={() => send({ op: "read", code })}>Try again</Button></div>}
        {view && <fieldset disabled={busy} aria-busy={busy} aria-label="Plan and payments">
          {!order && !view.charging && <p>No card needed. Nothing renews.</p>}
          {order && <section>
            <h2>{names[order.plan]} subscription</h2>
            {order.state === "pending" && !order.sub ? <>
              <p>{view.charging ? "Your checkout is still open." : "Checkout is paused."}</p>
              {view.charging && <Button className={styles.primary} onClick={() => send({ op: "checkout", plan: order.plan })}>Continue checkout</Button>}
              <Button onClick={() => send({ op: "discard", id: order.id }, "Checkout closed.")}>Discard checkout</Button>
            </> : order.sub && order.state !== "pending" ? <>
              <p>{order.state === "active" ? "Active" : "Payment or plan needs attention."}</p>
              <p>{order.stopping && order.ends ? "Ends " + day(order.ends) :
                order.renews ? "Renews " + day(order.renews) : "No renewal date yet."}</p>
              <Button onClick={() => send({ op: order.stopping ? "resume" : "cancel", id: order.id },
                order.stopping ? "Renewal restored." : "Renewal stopped.")}>
                {order.stopping ? "Undo stop" : "Stop renewal"}
              </Button>
            </> : <p>Waiting for Paddle to confirm.</p>}
            <Button onClick={() => send({ op: "read", code })}>Check again</Button>
          </section>}
          {code && !order && <section>
            <h2>Your coupon</h2>
            {saved ? <>
              <p>Saved for this test. No payment was made.</p>
              <Button onClick={() => send({ op: "undo", code }, "Test use removed.")}>Undo test use</Button>
            </> : offer ? <>
              <p>{offer.percent}% off the first month of {names[offer.plan]}. Ends {expiry(offer.expires)}.</p>
              {!view.charging && <Button className={styles.primary} onClick={() => send({ op: "preview", code })}>Try coupon</Button>}
            </> : <p>This link is full, stopped or expired.</p>}
            <a href="/plans">Leave this link</a>
          </section>}
          <section>
            <h2>Monthly plans</h2>
            {!view.prices.length && <p>No prices yet.</p>}
            {view.prices.map((price) => <article key={price.plan}>
              <h3>{names[price.plan]} <bdi>${(price.cents / 100).toFixed(2)} USD</bdi></h3>
              <p>{price.plan === "essential" ? "Plan your day, keep notes and talk to your coach." :
                "Agents work through your own connections. Hands-free voice is not on yet."}</p>
              <p>Tempo AI included · {view.monthly[price.plan] == null
                ? (price.plan === "essential" ? "Monthly limit to be set." : "Higher monthly limit to be set.")
                : `$${(Number(view.monthly[price.plan]) / 100).toFixed(2)} a month.`}</p>
              <p>{price.approved ? "Price set" : "Proposed price"} · {day(price.dated)}</p>
              {view.charging && price.approved && price.plan === "essential" && !order &&
                (!code || offer?.plan === price.plan) && <>
                  <p>Paddle shows the total before you agree. Renews each month until you stop.</p>
                  <Button className={styles.primary} onClick={() => send({ op: "checkout", plan: price.plan, code })}>
                    Open Paddle test checkout
                  </Button>
                </>}
            </article>)}
            <p>Your ChatGPT plan needs no paid Tempo plan. Your own plan uses its allowance. With an API key, you pay the provider by use.</p>
          </section>
          <details>
            <summary>Receipts from Paddle</summary>
            {!view.receipts.length && <p>No payments yet.</p>}
            {view.receipts.map(({ at, txn }) =>
              <Button key={txn} onClick={() => send({ op: "receipt", txn })}>Open receipt · {day(at)}</Button>)}
          </details>
          {view.owner && <Coupons links={view.links} send={send} />}
        </fieldset>}
      </div>
    </main>
  );
}
