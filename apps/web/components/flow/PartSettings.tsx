import { lazy, Suspense, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { Book, Snapshot } from "@/lib/parts/play/book";
import { Drafts } from "./Pages";
import { Button, useFlow } from "./ui";

const Start = process.env.NEXT_PUBLIC_TEMPO_PART_START === "1" ? lazy(() => import("../parts/start/Start")) : null;
const Skills = process.env.NEXT_PUBLIC_TEMPO_PART_SKILLS === "1" ? lazy(() => import("../parts/skills/Skills")) : null;
const Accounts = process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS === "1" ? lazy(() => import("../parts/accounts/Accounts")) : null;
const Local = process.env.NEXT_PUBLIC_TEMPO_PART_LOCAL === "1" ? lazy(() => import("../parts/local/Local")) : null;
const Looks = process.env.NEXT_PUBLIC_TEMPO_PART_LOOKS === "1" ? lazy(() => import("../parts/looks/Controls")) : null;
const Controls = process.env.NEXT_PUBLIC_TEMPO_PART_CONTROLS === "1" ? lazy(() => import("../parts/controls/Controls")) : null;
const Medicine = process.env.NEXT_PUBLIC_TEMPO_PART_MEDTIMES === "1" ? lazy(() => import("../parts/medtimes/Medicine")) : null;
const Guide = process.env.NEXT_PUBLIC_TEMPO_PART_GUIDE === "1" ? lazy(() => import("../parts/guide/Call")) : null;
const Ways = process.env.NEXT_PUBLIC_TEMPO_PART_WAYS === "1" ? lazy(() => import("../parts/ways/Ways")) : null;

const Play = process.env.NEXT_PUBLIC_TEMPO_PART_PLAY === "1" ? lazy(async () => {
  const [{ Choices }, { request }, { book: schema }, { hint }] = await Promise.all([
    import("../parts/play/Settings"), import("@/lib/parts/play/client"),
    import("@/lib/parts/play/book"), import("@/lib/parts/play/device"),
  ]);
  return { default: function PlayPreferences() {
    const { uid, day } = useFlow();
    const drafts = useContext(Drafts);
    const scope = "settings:play";
    const [saved, set] = useState<Snapshot>();
    const [pending, keep] = useState<Book>();
    const [error, fail] = useState("");
    const [busy, lock] = useState(false);
    const [attempt, retry] = useState(0);
    useEffect(() => {
      let current = true;
      if (attempt) fail("");
      void request({ op: "read" }, uid).then(snapshot => {
        if (!current) return;
        set(snapshot);
        const draft = drafts?.pages.get(scope);
        if (!draft) return;
        const choice = schema.parse({ ...snapshot.data, ...JSON.parse(draft.body) });
        keep(choice);
        fail("Review your unsaved Play choices.");
      }).catch(() => { if (current) fail("Play settings didn’t load."); });
      return () => { current = false; };
    }, [uid, drafts, attempt]);
    function write(next?: Book) {
      if (!saved || busy) return;
      if (next) {
        keep(next);
        drafts?.pages.set(scope, { title: "", body: JSON.stringify({ settings: next.settings, rest: next.rest, asked: next.asked, start: next.start }), inline: "",
          base: { title: "", body: "" } });
        drafts?.flush();
      }
      lock(true);
      fail("");
      const version = saved.version;
      void request(next ? { op: "save", version, data: next } : { op: "reset", version }, uid)
        .then(snapshot => {
          set(snapshot);
          hint(uid, snapshot.data.settings.on && snapshot.data.settings.today);
          keep(undefined);
          drafts?.pages.delete(scope);
          if (!next && drafts) {
            for (const key of drafts.pages.keys()) if (key.startsWith("play:word:")) drafts.pages.delete(key);
          }
          drafts?.flush();
        }).catch(() => fail("Play settings didn’t save. Review your choices and try again."))
        .finally(() => lock(false));
    }
    const book = pending ?? saved?.data;
    return <fieldset disabled={busy} aria-busy={busy}>
      {error && <p role="alert">{error} <Button onClick={() => {
        if (pending) write(pending);
        else retry(n => n + 1);
      }}>Try again</Button></p>}
      {book ? <>
        <label><input type="checkbox" checked={book.settings.on}
          onChange={e => write({ ...book, asked: true, settings: { ...book.settings, on: e.target.checked } })} />
          Show my journey in Play</label>
        <Choices b={book} day={day} save={write} reset={() => write()} />
      </> : !error && <output>Loading Play settings…</output>}
    </fieldset>;
  } };
}) : null;

function OwnerLink() {
  const [allowed, allow] = useState(false);
  useEffect(() => {
    let active = true;
    void import("@/lib/parts/owner/data").then(({ tempo }) => tempo({ op: "read" }))
      .then(() => { if (active) allow(true); }).catch(() => {});
    return () => { active = false; };
  }, []);
  return allowed ? <div><a href="/owner" aria-describedby="owner-note">Owner</a>
    <p id="owner-note">Review activity and check which features are available.</p></div> : null;
}

function Entry({ name, note, children, initial = false }: {
  name: string; note: string; children: ReactNode; initial?: boolean;
}) {
  const id = useId();
  const [open, show] = useState(initial);
  return <div>
    <Button aria-expanded={open} aria-describedby={id} onClick={() => show(!open)}>{name}</Button>
    <p className="quiet" id={id}>{note}</p>
    {open && <Suspense fallback={<output>Opening…</output>}>{children}</Suspense>}
  </div>;
}

export default function PartSettings({ local = false }: { local?: boolean }) {
  const { screen, mock, account, id, reload, prefs } = useFlow();
  const [resume, start] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const personal = !mock && !account.access?.isAgent;
  if (screen === "integrations") return Ways && personal ? (
    <section className="set-card" data-preferences="">
      <h2>Connected tools and agents</h2>
      <a href="/connect-agent" aria-describedby="agent-note">Connect an agent</a>
      <p id="agent-note">Review each agent’s permissions, see when it last checked in or stop its access.</p>
      <Entry name="Ways" note="Choose how your agent receives new work."><Ways /></Entry>
    </section>
  ) : null;
  if (screen !== "settings") return null;
  return <div data-preferences="">
    {personal && Start && <div>
      <Button ref={trigger} aria-describedby="start-note" aria-haspopup="dialog" onClick={() => start(true)}>Resume Start</Button>
      <p className="quiet" id="start-note">Pick up your introduction where you left off.</p>
      {resume && <Suspense fallback={<output>Opening…</output>}><Start close={() => {
        start(false);
        reload?.();
        trigger.current?.focus();
      }} /></Suspense>}
    </div>}
    {personal && Play && <Entry name="Play settings" note="Choose what counts toward your journey."><Play /></Entry>}
    {!mock && Skills && <Entry name="Skills" note="Find a coaching skill to practise."><Skills /></Entry>}
    {local && Local && <Entry name="Local" note="Choose a model that runs on this device."><Local /></Entry>}
    {personal && Accounts && <Entry key={id === "accounts" ? "open" : "accounts"} name="Accounts" initial={id === "accounts"} note="Choose which of your accounts to use for each room."><Accounts /></Entry>}
    {personal && process.env.NEXT_PUBLIC_TEMPO_PART_PLANS === "1" && <Entry
      name="Plans" note="Check your current plan without making a purchase.">
      <p>{account.premium ? "Premium active" : "Basic plan"}. Purchases are unavailable.</p>
    </Entry>}
    {!account.access?.isAgent && Guide && <Guide lang={prefs.locale === "he" ? "he" : "en"} />}
    {!account.access?.isAgent && Looks && <Entry name="Looks" note="Adjust reading, colours and sound for your account or this device."><Looks /></Entry>}
    {personal && Controls && <Entry key={id.startsWith("controls") ? id : "controls"} name="Controls" initial={id.startsWith("controls")}
      note="Choose how much detail to see and how your coach responds."><Controls setting={id.split(":")[1]} /></Entry>}
    {personal && process.env.NEXT_PUBLIC_TEMPO_PART_OWNER === "1" && <OwnerLink />}
    {personal && Medicine && <Entry name="Medicine times" note="Set the times you want reminders."><Medicine /></Entry>}
  </div>;
}
