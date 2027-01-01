"use client";

import { createTempoBackend } from "@tempo/utils/src/tempo-backend";
import { Activity, type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { browserAdapter } from "@/lib/insforge/flow/adapter";
import type { Session } from "@/lib/insforge/flow/contract";
import { checkDone, showPerson, tapped } from "@/lib/insforge/flow/operations";
import { announceGone, isGone, keepTicket, watchGone } from "@/lib/access/gone";
import { sessionEndedChannel } from "@/lib/insforge/session-ended";
import { heldDrafts, letGo } from "@/lib/self/morning";
import { discardAll, discardTab, dropOld, enter, enteredUnder, IN_DOUBT, leftSince, newMark, signOutKey, signOutNote, signOutNotes } from "@/lib/self/discard";
import { look, opens, put, UNREADABLE } from "@/lib/self/look";
import { adoptTab } from "@/lib/tab-state";
import { AccessLoading, AccessSheet } from "@/components/auth/AccessSheet";
import { HelpLines, phoneStyle } from "@/components/coach-crisis/HelpLines";
import { Button } from "@/components/ui/button";
import { SoundOwner } from "./glass/SoundOwner";
import { FirstWords } from "./FirstWords";
import { AgeQuestion } from "./AgeQuestion";
import { EntryFrame } from "@/components/auth/EntryFrame";
import { AccountDeleted } from "./DeleteAccount";
import { keepPlace } from "./place";
import { turnFace, watchPresses } from "./press";
import { Field, Form, useFlow } from "./ui";
import "@tempo/ui/theme/tempo-flow-tokens.css";
import "./flow.css";
import "./cover.css";

export function Onboarding() {
  const { account, uid, client, refreshAccount } = useFlow();
  return (
    <Form
      label="Start my day"
      submit={async (data) => {
        await client.updateProfile(uid, {
          name: String(data.get("name")).trim(),
          onboardedAt: Date.now(),
        });
        await refreshAccount();
      }}
    >
      <p>You’re in. Choose a first name or a nickname.</p>
      <Field
        label="What should we call you?"
        name="name"
        autoComplete="off"
        defaultValue={account.profile?.name ?? ""}
        required
        pattern={".*\\S.*"}
      />
    </Form>
  );
}

/** The fixed line that came with a refusal. It stays until it is closed, whatever happens to the page below. */
function RefusedHelp() {
  const [line, show] = useState("");
  useEffect(() => {
    const hear = (event: Event) => show(String((event as CustomEvent).detail));
    window.addEventListener("tempo:refused-help", hear);
    return () => window.removeEventListener("tempo:refused-help", hear);
  }, []);
  return line && (
    <div role="alert" className="pointer-events-auto sticky top-0 z-[100] border-b bg-background p-4 text-base text-foreground" data-component="RefusedHelp">
      <p dir="auto">{line.split(/\b(101|1201)\b/).map((part, i) => i % 2 ? <a key={i} href={`tel:${part}`} style={phoneStyle}>{part}</a> : part)}</p>
      <Button size="touch" variant="outline" onClick={() => show("")}>Close</Button>
    </div>
  );
}

type Approved = Extract<Session, { status: "approved" }>;

const signOutChannel = "tempo:flow:sign-out";

function channel() {
  try {
    return new BroadcastChannel(signOutChannel);
  } catch {
    return null;
  }
}

const second = (ms = 1000) => new Promise((done) => setTimeout(done, ms));
/** `leaving` is the note at the tap. Another one now: a later exit was faster, and what is here since is not ours to clear. */
async function announceSignOut(id: string, leaving: string) {
  let note = signOutNote(id);
  for (let looks = 0; note === null && looks < 5; looks++) {
    await second(100);
    note = signOutNote(id);
  }
  if (note && leaving !== IN_DOUBT && note !== leaving) return discardTab(id);
  const mark = newMark();
  // Still no look: only this tab is surely ours. The others hear of it and ask the server.
  if (note === null) discardTab(id);
  else {
    // First the drafts, so that a full storage has room for the note.
    discardAll(id);
    // A suspended tab may miss the message. Keep only the account ID and the mark.
    // The channel still works when the note will not stay. It is the same mark each time, and only while no later exit
    // has left another one.
    for (let tries = 0; !put("localStorage", signOutKey(id), mark) && tries < 10; tries++) {
      await second(100);
      const now = signOutNote(id);
      if (now && now !== note) break;
    }
    // Another tab may have written until it could read the note.
    dropOld(id);
  }
  const sender = channel();
  sender?.postMessage({ id, mark });
  sender?.close();
}

// Only mounted after browser verification. Disconnect the entire editor from
// the document on denial, and hide what hangs directly on the body. Activity pauses effects, but
// keeps component state for the same owner without writing text to storage.
function PrivatePage({ locked, place, children }: {
  locked: boolean;
  place: { current: ReturnType<typeof keepPlace> | undefined };
  children: ReactNode;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [page] = useState(() => {
    const node = document.createElement("div");
    // A touch stays with what it began on, even when that is off the screen by now. Then nobody here hears it.
    const quiet = (event: Event) => { if (!node.isConnected) event.stopImmediatePropagation(); };
    for (const type of ["touchstart", "touchmove", "touchend", "touchcancel"])
      node.addEventListener(type, quiet, { capture: true, passive: true });
    return node;
  });
  useLayoutEffect(() => {
    if (!locked) {
      host.current?.append(page);
      place.current?.back();
    }
    return () => page.remove();
  }, [locked, page, place]);
  useLayoutEffect(() => {
    if (!locked) return;
    const both = [document.body, host.current?.closest("body > *")];
    for (const node of both) node?.setAttribute("data-page-locked", "");
    // The page cannot ask for itself now, and some words are only in its memory.
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    if (place.current?.unsaved) window.addEventListener("beforeunload", warn);
    return () => {
      for (const node of both) node?.removeAttribute("data-page-locked");
      window.removeEventListener("beforeunload", warn);
    };
  }, [locked, place]);
  // Once more after the page's own effects, which can move the focus.
  useEffect(() => {
    if (locked) return;
    place.current?.back();
    place.current = undefined;
  }, [locked, place]);
  return (
    <div ref={host}>
      {createPortal(<Activity mode={locked ? "hidden" : "visible"}>{children}</Activity>, page)}
    </div>
  );
}

/** Stands in front of the page until the server has said who is here. */
function Cover({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    turnFace();
    return turnFace;
  }, []);
  return (
    <main className="tp-auth">
      <AccessSheet title="One moment" guidance={<output>Checking your sign-in…</output>}>
        {/* Retry comes below, so that the numbers never move under a finger. */}
        <HelpLines />
        {children}
      </AccessSheet>
    </main>
  );
}

export function LiveFlow({ path }: { path: string }) {
  return <><RefusedHelp /><CheckedFlow path={path} /></>;
}

function CheckedFlow({ path }: { path: string }) {
  useLayoutEffect(watchPresses, []);
  const [live, setLive] = useState(() => browserAdapter(createTempoBackend));
  // Undefined while loading, null if the code needs a manual retry.
  const [Workspace, setWorkspace] = useState<typeof import("./App").Workspace | null>();
  const [session, setSession] = useState<Approved>();
  const owner = useRef<string | null>(null);
  // The last person of this tab. A sign-out empties `owner`; whether that account was deleted can still be told after it.
  const person = useRef<string | null>(null);
  const stop = useRef(() => {});
  /** Counts the sign-outs this page heard of: each time a new workspace, also for the same person. */
  const round = useRef(0);
  const [gone, setGone] = useState<string>();
  useEffect(() => watchGone((id) => {
    if (id !== person.current) return;
    stop.current();
    setSession(undefined);
    letGo();
    setGone(id);
  }), []);
  function retry() {
    if (Workspace === null) {
      setSession(undefined);
      setWorkspace(undefined);
    }
    setLive(browserAdapter(createTempoBackend));
  }
  const [failed, setFailed] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [ended, setEnded] = useState(false);
  // Measure from the last successful verification. Neither focus nor a
  // manual retry can keep private work visible by restarting the timer.
  const shieldTimer = useRef<number | undefined>(undefined);
  const [shielded, setShielded] = useState(false);
  const place = useRef<ReturnType<typeof keepPlace> | undefined>(undefined);
  const cover = useCallback(() => {
    place.current ??= keepPlace();
    setShielded(true);
  }, []);
  const end = useCallback(() => {
    place.current ??= keepPlace();
    setEnded(true);
  }, []);
  useEffect(() => () => window.clearTimeout(shieldTimer.current), []);
  const shown = useRef(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (leaving || gone) return;
    let epoch = 0;
    let active = true;
    let pause = 500;
    let retryTimer: number | undefined;
    /** The server knows this person, and the browser cannot say yet whether they left in between. */
    let unknown = false;
    function cancel() {
      epoch++;
      unknown = false;
      window.clearTimeout(retryTimer);
    }
    stop.current = () => {
      active = false;
      cancel();
    };
    // A discarded tab can wake with storage but no mounted workspace. Use its
    // owner only for cleanup, never to authorize access or display the draft.
    if (!owner.current) {
      try {
        const { owner: id, session } = JSON.parse(look("sessionStorage", "tempo:flow:tab:v1") || "{}");
        if (typeof id === "string" && id) {
          owner.current = id;
          enter(id, session ?? "");
        }
      } catch {
        // Storage is optional.
      }
    }
    person.current ??= owner.current;
    // A browser that threw the tab away loads it again. Somebody was here before, so help stands there from the start.
    if (owner.current && (document as Document & { wasDiscarded?: boolean }).wasDiscarded) setConnecting(true);
    // Somebody came back, and the server has not said yet who it is.
    let asking = false;
    /** The server has just said who is signed in. Only this starts the 55 seconds. */
    function verified() {
      checkDone();
      // Replace the deadline before the next render, even when both timers are due.
      window.clearTimeout(shieldTimer.current);
      shieldTimer.current = window.setTimeout(() => {
        unknown = false;
        cover();
      }, 55_000);
    }
    const locked = () => document.body.hasAttribute("data-page-locked");
    /** Opens the page of the same person again. While their mark cannot be read it stays covered, and the clock looks again. */
    function uncover() {
      const id = owner.current;
      const open = !id || opens(id, enteredUnder(id));
      unknown = open === UNREADABLE && locked();
      if (unknown) return cover();
      if (open === false) return check();
      setShielded(false);
      // A line above the page would move it from its place.
      if (place.current) setConnecting(false);
    }
    /** The session is over. When that is because the account is gone, this tab clears up like the one that deleted it. */
    async function wasDeleted(token: number) {
      const id = person.current;
      if (!id || !(await isGone(id)) || token !== epoch) return false;
      announceGone(id);
      return true;
    }
    let unsure = false;
    function heard({ data }: MessageEvent) {
      const id = owner.current;
      if (!id || (data?.id ?? data) !== id || data?.mark === enteredUnder(id)) return;
      // A tab of an earlier version names only the person.
      if (leftSince(id, enteredUnder(id)) || (!data.mark && signOutNote(id) === "")) return signedOut(id, true);
      // An older sign-out than this sign-in, or its note is still on the way and comes with the storage event.
      if (signOutNote(id)) return;
      // The browser could not keep the note. Only the server knows whether this person is let in again.
      unsure = true;
      end();
      check();
    }
    function signedOut(id: unknown, sure = false) {
      if (!owner.current || id !== owner.current) return;
      if (!sure && !leftSince(owner.current, enteredUnder(owner.current))) return;
      cancel();
      setEnded(true);
      discardTab(owner.current);
      // Words of a new sign-in in another tab stay.
      dropOld(owner.current);
      letGo();
      enter(owner.current, IN_DOUBT);
      round.current++;
      owner.current = null;
      setSession(undefined);
      setFailed(true);
    }
    // The server has clearly ended this person's session. Nothing waits for the 55 seconds then.
    function close(hide = true) {
      if (owner.current) tabs.tell(owner.current);
      if (!hide) return;
      end();
      setConnecting(false);
    }
    // It said so to another tab. The typed words stay for the same person, and the next look here checks again.
    const tabs = sessionEndedChannel((id) => {
      if (!active || !owner.current || id !== owner.current) return;
      // The screen is closed already, and the server is being asked whether this was a chosen sign-out.
      if (unsure) return;
      cancel();
      end();
      setConnecting(false);
      void wasDeleted(epoch);
    });
    function storage(event: StorageEvent) {
      const start = signOutKey("");
      if (!event.newValue || !event.key?.startsWith(start)) return;
      const id = event.key.slice(start.length);
      // The message can come before the note can be read here.
      dropOld(id);
      signedOut(id);
    }
    function check() {
      if (!active) return;
      cancel();
      const id = owner.current;
      if (id && leftSince(id, enteredUnder(id))) signedOut(id);
      setFailed(false);
      void restore(epoch);
    }
    let blind = false;
    /** Each second: what could not be read is looked at again, also when nobody types or comes back. */
    function settle() {
      const id = owner.current;
      const unread = !!id && signOutNote(id) === UNREADABLE;
      const again = blind && !unread;
      blind = unread;
      // The words of before go, and whoever is signed in now gets a new screen.
      if (id && again && leftSince(id, enteredUnder(id))) return check();
      if (!heldDrafts()?.settle?.()) return;
      round.current++;
      setSession((now) => now && { ...now });
    }
    const looking = window.setInterval(settle, 1000);
    async function restore(token: number, heartbeat = false) {
      if (owner.current && leftSince(owner.current, enteredUnder(owner.current))) return check();
      const slow = window.setTimeout(() => {
        if (token === epoch) setConnecting(true);
      }, 1500);
      let heard: number | undefined;
      let fresh = false;
      try {
        // The proxy checks revocation on this request. Avoid rebuilding the
        // workspace and refetching every table on each periodic check.
        if (heartbeat && owner.current) {
          const same = await live.verify(owner.current);
          if (token !== epoch) return;
          if (!same) {
            close();
            await wasDeleted(token);
            return;
          }
        } else {
          const notes = signOutNotes();
          const next = await live.restore((id) => {
            if (token !== epoch) return;
            // A chosen sign-out came in between: what is under the cover is from before it, and goes first.
            if (id === owner.current && leftSince(id, enteredUnder(id))) return check();
            asking = false;
            heard = performance.now();
            verified();
            // The page need not wait for its data. Somebody else's data may still load or fail.
            if (id === owner.current) uncover();
            else if (owner.current) close(shown.current);
          });
          if (token !== epoch) return;
          if (next.status !== "approved" && unsure) return signedOut(owner.current, true);
          unsure = false;
          if (next.status !== "approved") {
            close();
            await wasDeleted(token);
            return;
          }
          const id = next.account.user.id;
          // Nobody is taken on while this browser does not say whose words it keeps. After two seconds the screen opens
          // without the saved words, and they come when they can be read.
          const unread = () => signOutNote(id) === UNREADABLE || look("sessionStorage", "tempo:flow:tab:v1") === UNREADABLE || adoptTab(id) === UNREADABLE;
          for (let looks = 0; (owner.current !== id || !heldDrafts()) && unread() && looks < 2; looks++) {
            await second();
            if (token !== epoch) return;
          }
          if (id !== owner.current) {
            // A new page, with nothing of before on it.
            place.current = undefined;
            fresh = true;
          }
          adoptTab(id, true);
          owner.current = id;
          person.current = id;
          // An open page never takes on a later note: its words are from before.
          if (notes && !heldDrafts()) enter(id, notes.get(id) ?? "");
          // Somebody signed out while the server was asked. Nothing is on the screen under the old note yet.
          if (leftSince(id, enteredUnder(id))) return check();
          setEnded(false);
          shown.current = true;
          showPerson(id);
          setSession(next);
          void keepTicket(next.account.user.id);
        }
        settle();
        if (heard === undefined) verified();
        // The data can come long after the answer about the person.
        const age = heard === undefined ? 0 : performance.now() - heard;
        if (age < 55_000) {
          if (fresh) setShielded(false);
          else uncover();
          if (token !== epoch) return;
        }
        // Nobody is stuck behind the cover without a button.
        setConnecting(unknown);
        pause = 500;
        retryTimer = window.setTimeout(() => void restore(token, true), Math.max(0, 30_000 - age));
      } catch (error) {
        if (token !== epoch) return;
        // A data permission failure locks the view until a fresh session check.
        if (error && typeof error === "object" && "code" in error &&
            (error.code === "approval" || error.code === "session")) end();
        setConnecting(true);
        retryTimer = window.setTimeout(() => void restore(token), pause);
        pause = Math.min(20_000, pause * 2);
      } finally {
        window.clearTimeout(slow);
        if (token === epoch) asking = false;
      }
    }
    const messages = channel();
    if (messages) messages.onmessage = heard;
    window.addEventListener("storage", storage);
    // Only the code loads in parallel. The screen starts its reads after approval.
    void import("./App").then(
      (app) => { if (active) setWorkspace(() => app.Workspace); },
      () => { if (active) setWorkspace(null); }
    );
    check();
    let turn: number | undefined;
    let heardLast: Event | undefined;
    let beat = Date.now();
    /** Asked every second. Missed seconds in an open page mean that the device was asleep. */
    function slept() {
      const gap = Date.now() - beat;
      beat = Date.now();
      return !document.hidden && gap >= 3000;
    }
    function foreground(event?: Event, woke = slept()) {
      if (event?.type === "visibilitychange" && document.hidden) {
        // The next return counts anew, however soon it comes.
        window.clearTimeout(turn);
        turn = undefined;
        return;
      }
      // The same event reaches this twice, here and through the session source.
      if (event && event === heardLast) return;
      heardLast = event;
      const back = woke || event?.type === "visibilitychange" || event?.type === "resume" ||
        (event?.type === "pageshow" && (event as PageTransitionEvent).persisted);
      // In this turn, before anything can be drawn, read or tapped.
      if (back) flushSync(cover);
      if (event && ["visibilitychange", "resume", "focus", "pageshow"].includes(event.type)) {
        // A return always asks anew: an answer to an earlier question says nothing about who is here now.
        if (!back && (turn !== undefined || asking)) return;
        window.clearTimeout(turn);
        turn = window.setTimeout(() => { turn = undefined; }, 0);
      }
      asking ||= back;
      check();
    }
    /** The clock, or the first touch, key or text after a sleep. The one that puts the cover up does nothing else. */
    function wake(event?: Event) {
      if (event?.type === "click" || event?.type === "drop" || (event as KeyboardEvent)?.key === "Enter") tapped();
      if (!slept()) {
        if (!event && unknown) uncover();
        return;
      }
      const before = locked();
      foreground(undefined, true);
      // On a cover that was there already, a number works at the first touch.
      if (!event || before || !locked()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    const clock = window.setInterval(wake, 1000);
    const off = live.subscribe(foreground);
    // First in line: what listens inside the page is gone before its turn comes.
    const returns = ["visibilitychange", "resume", "pageshow"];
    const touches = ["pointerdown", "click", "keydown", "beforeinput", "paste", "drop"];
    for (const type of returns) window.addEventListener(type, foreground, true);
    for (const type of touches) window.addEventListener(type, wake, true);
    return () => {
      stop.current();
      window.clearInterval(looking);
      window.clearTimeout(turn);
      messages?.close();
      tabs.close();
      window.removeEventListener("storage", storage);
      off?.();
      window.clearInterval(clock);
      for (const type of returns) window.removeEventListener(type, foreground, true);
      for (const type of touches) window.removeEventListener(type, wake, true);
    };
  }, [live, leaving, gone, cover, end]);

  function leave() {
    const id = owner.current;
    stop.current();
    setLeaving(true);
    setSession(undefined);
    setFailed(false);
    const leaving = id && (signOutNote(id) ?? enteredUnder(id));
    void live.signOut().then(
      async () => {
        if (id) await announceSignOut(id, leaving ?? "");
        location.replace("/sign-in");
      },
      () => setFailed(true)
    );
  }

  // Before everything else, also when a sign-out came first: that says less than what happened.
  if (gone) return <AccountDeleted id={gone} />;
  if (failed || Workspace === null)
    return (
      <main className="tp-auth">
        <AccessSheet
          title={leaving ? "Sign-out paused" : "Check your sign-in"}
          guidance={
            <p role="alert">
              {leaving ? "Sign-out could not be confirmed." : "We couldn’t verify access."}
            </p>
          }
        >
          <Button size="touch" onClick={leaving ? leave : retry}>
            Retry
          </Button>
          {!leaving && (
            <Button asChild size="touch" variant="link">
              <a href="/sign-in">Sign in</a>
            </Button>
          )}
          <HelpLines />
        </AccessSheet>
      </main>
    );
  if (leaving) return <AccessLoading leaving />;
  if ((!session || !Workspace) && !ended && !connecting) return <EntryFrame path={path} />;
  const covered = !ended && shielded && !!session && !!Workspace;
  const again = connecting && (
    <div className="flex items-center justify-center gap-2 text-sm">
      <output>Connecting again...</output>
      <Button size="touch" variant="link" onClick={retry}>Retry</Button>
    </div>
  );
  return (
    <div>
      {!covered && again}
      {covered && <Cover>{again}</Cover>}
      {connecting && !ended && (!session || !Workspace) && <div className="p-4 text-sm"><HelpLines /></div>}
      {connecting && !ended && (!session || !Workspace) && <EntryFrame path={path} />}
      {ended && (
        <main className="tp-auth">
          <AccessSheet title="Sign in again" guidance={
            <p role="alert">Your session ended, so sign in with the same account to return to this page.</p>
          }>
            <Button asChild size="touch">
              <a href="/sign-in" target="_blank" rel="noopener noreferrer">Sign in in a new tab</a>
            </Button>
            <Button size="touch" variant="link" onClick={retry}>Check again</Button>
            <HelpLines />
          </AccessSheet>
        </main>
      )}
      {session && Workspace && (
        <PrivatePage key={session.account.user.id + round.current} locked={ended || shielded} place={place}>
          <FirstWords owner={session.account.user.id}>
            <AgeQuestion owner={session.account.user.id} path={path}>
              <SoundOwner.Provider value={`tempo.print:${session.account.user.id}:`}>
                <Workspace session={session} path={path} mock={false} exit={leave} invalidate={retry} />
              </SoundOwner.Provider>
            </AgeQuestion>
          </FirstWords>
        </PrivatePage>
      )}
    </div>
  );
}
