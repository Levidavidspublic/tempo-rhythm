"use client";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { watchGone } from "@/lib/access/gone";
import { leftHere, roadmapFallback, whoLeft } from "@/lib/self/discard";
import { coming } from "@/lib/parts/roadmap/coming";
import { Button } from "../../flow/ui";
import "./roadmap.css";

const Personal = lazy(() => import("./Personal"));
// Flow's Auth announces chosen sign-outs, but this public route lives outside Flow.
const channel = "tempo:flow:sign-out";
const prefix = "tempo:roadmap:v1:";

export default function Roadmap() {
  const [section, open] = useState<"public" | "paths" | "wishes">("public");
  const owner = useRef("");
  useEffect(() => {
    function signedOut(id: unknown) {
      if (typeof id !== "string" || !id) return;
      // Unmount the editor (including a pending load) so it cannot save again.
      if (!owner.current || owner.current === id) open("public");
      roadmapFallback.delete(id);
      try {
        sessionStorage.removeItem(prefix + id);
      } catch {
        // The in-memory copy was cleared independently.
      }
    }
    function storage(event: StorageEvent) {
      if (event.newValue && event.key?.startsWith(channel + ":"))
        signedOut(whoLeft({ id: event.key.slice(channel.length + 1), mark: event.newValue }));
    }
    function check() {
      // A discarded or suspended tab can miss both kinds of notification.
      const ids = new Set(roadmapFallback.keys());
      if (owner.current) ids.add(owner.current);
      try {
        for (const key of Object.keys(sessionStorage))
          if (key.startsWith(prefix)) ids.add(key.slice(prefix.length));
      } catch {
        // Still check the memory copy.
      }
      try {
        for (const id of ids)
          if (leftHere(id)) signedOut(id);
      } catch {
        // A storage error alone is never a sign-out.
      }
    }
    const stopWatchingGone = watchGone(signedOut);
    let receiver: BroadcastChannel | undefined;
    try {
      receiver = new BroadcastChannel(channel);
      receiver.onmessage = event => signedOut(whoLeft(event.data));
    } catch {
      window.addEventListener("storage", storage);
    }
    window.addEventListener("pageshow", check);
    window.addEventListener("focus", check);
    check();
    return () => {
      stopWatchingGone();
      receiver?.close();
      window.removeEventListener("storage", storage);
      window.removeEventListener("pageshow", check);
      window.removeEventListener("focus", check);
    };
  }, []);
  return (
    <main className="roadmap">
      <header>
        <a href="/today">Tempo</a>
        <span>Roadmap</span>
      </header>
      {section === "public" ? (
        <>
          <h1>What is coming</h1>
          <p>These are our plans. They can change. There are no set dates.</p>
          <ol className="trail">
            {coming.map(([when, plan]) => (
              <li key={when}>
                <h2>{when}</h2>
                <p>{plan}</p>
              </li>
            ))}
          </ol>
          <div className="actions">
            <Button className="primary" onClick={() => open("wishes")}>
              My wish box
            </Button>
            <Button onClick={() => open("paths")}>My goal paths</Button>
          </div>
          <p>Sign in to save a wish or make a path of your own.</p>
        </>
      ) : (
        <Suspense fallback={<output>Opening…</output>}>
          <Personal owner={owner} section={section} back={() => open("public")} />
        </Suspense>
      )}
    </main>
  );
}
