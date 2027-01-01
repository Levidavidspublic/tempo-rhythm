import { portrait } from "./portraits";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Mic } from "lucide-react";
import { Help } from "@/components/coach-crisis/Help";
import { emergencyAnswer } from "@/lib/ai/crisis";
import { Sheet } from "./Sheet";
import { Quiet } from "./Quiet";

type VoiceAction = { text:string; onUndo:()=>Promise<void> };
// Supply voiceTurn.bind(null, engine) from the device host. Capture and playback
// belong to that host. No recorded samples or second microphone are opened here.
export type VoiceAdapter = {
  turn: (signal:AbortSignal, earlier:readonly string[], show:(words:string,reply:string)=>void)=>Promise<unknown>;
  earlier: readonly string[];
  level: () => number;
  portrait: string;
  action: () => VoiceAction | undefined;
  subscribeWords?: (receive:(text:string)=>void)=>()=>void;
};

function VoiceView({voice, row, thread}:{voice:VoiceAdapter;row:HTMLElement;thread:HTMLElement}) {
  const running=useRef<AbortController | null>(null);
  const ball=useRef<HTMLDivElement>(null);
  const [phase,set]=useState("");
  const [heard,listen]=useState("");
  const [reply,say]=useState("");
  const [action,save]=useState<VoiceAction>();
  const [error,warn]=useState("");
  const [urgent,help]=useState(false);
  const stop = useCallback(()=>{
    running.current?.abort();
    running.current=null;
  },[]);
  function finish(){
    stop();
    set("");
    listen("");
    say("");
    warn("");
    if (!urgent) save(voice.action());
  }
  useEffect(()=>{
    function hide(){ if(document.hidden){stop();set("");listen("");say("");} }
    document.addEventListener("visibilitychange",hide);
    return ()=>{stop();document.removeEventListener("visibilitychange",hide);};
  },[stop]);
  useEffect(()=>{
    if(!phase || !ball.current) return;
    let frame=0;
    const reduce=matchMedia("(prefers-reduced-motion: reduce)");
    function sample(){
      if(!ball.current) return;
      const level=reduce.matches || document.querySelector(".tf[data-still=true]") ? 0 : Math.max(0,Math.min(1,voice.level()));
      ball.current.style.setProperty("--volume",String(level));
      frame=requestAnimationFrame(sample);
    }
    sample();
    return ()=>cancelAnimationFrame(frame);
  },[phase,voice]);
  async function begin(){
    stop();
    const controller=new AbortController();
    running.current=controller;
    const {signal}=controller;
    set("Listening");listen("");say("");warn("");
    const release=voice.subscribeWords?.(text=>{if(!signal.aborted) say(text);});
    try {
      await voice.turn(signal,voice.earlier,(words,answer)=>{
        if(signal.aborted)return;
        if(emergencyAnswer(answer)){
          stop();set("");help(true);return;
        }
        listen(words);
        if (!release) say(answer);
        set(answer ? voice.portrait : "Thinking");
      });
      if(!signal.aborted)set("Your turn");
    } catch {
      if(!signal.aborted){set("Voice unavailable");warn("You can still type your message.");}
    } finally {release?.();}
  }
  if(urgent)return <Help close={()=>help(false)}/>;
  return <>
    {createPortal(<Quiet aria-label="Talk" onClick={()=>void begin()}><Mic/></Quiet>,row)}
    {phase && <Sheet title={phase} close={finish}>
      <div className="voice-ball" ref={ball}>
        <img src={portrait(voice.portrait)} alt=""/>
        <i/>
      </div>
      <p dir="auto">{heard}</p><p aria-live="polite" dir="auto">{reply}</p>
      {error && <p role="alert">{error}</p>}
      <Quiet onClick={finish}>Finish</Quiet>
      {!error && <Quiet onClick={()=>void begin()}>{phase==="Your turn"?"Speak again":"Interrupt"}</Quiet>}
    </Sheet>}
    {action && createPortal(<div className="print-artifact">
      <p>{action.text}</p>
      <Quiet onClick={async()=>{try{await action.onUndo();save(undefined);}catch{warn("Couldn’t undo the action.");}}}>Undo</Quiet>
      {error && <p role="alert">{error}</p>}
    </div>,thread)}
  </>;
}

export function Expandable({
  children,
  title,
}: {
  children: ReactNode;
  title: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [wide, set] = useState(false);
  useEffect(() => {
    if (!wide) return;
    const node = ref.current;
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        set(false);
      }
    };
    node?.addEventListener("keydown", close);
    return () => node?.removeEventListener("keydown", close);
  }, [wide]);
  return (
    <div ref={ref} className="print-artifact" data-wide={wide}>
      <Quiet aria-expanded={wide} onClick={() => set(!wide)}>
        {wide ? "Collapse" : "Open it big"}
      </Quiet>
      <h3>{title}</h3>
      {children}
    </div>
  );
}

type Item = { label: string; value: number };
function LocalCard({ items, chart }: { items: Item[]; chart: boolean }) {
  const [done, set] = useState<number[]>([]);
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <Expandable
      title={chart ? "Chart from your draft" : "Checklist from your draft"}
    >
      {items.map(({ label, value }, i) =>
        chart ? (
          <div key={i} className="print-bar">
            {label} {value}
            <meter min={0} max={max} value={value} />
          </div>
        ) : (
          <label key={i}>
            <input
              type="checkbox"
              checked={done.includes(i)}
              onChange={(e) =>
                set(
                  e.target.checked ? [...done, i] : done.filter((n) => n !== i),
                )
              }
            />{" "}
            {label}
          </label>
        ),
      )}
      {!chart && <progress value={done.length} max={items.length} />}
    </Expandable>
  );
}

// Mount beside the existing composer without moving it or owning its draft.
export function CoachTools({ voice }: { voice?: VoiceAdapter }) {
  const [chat, attach] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const update = () =>
      attach(
        document.querySelector<HTMLElement>(
          ".coach-space[data-component=UniversalChat]:not([hidden])",
        ),
      );
    update();
    const watch = new MutationObserver(update);
    watch.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["hidden"],
    });
    return () => watch.disconnect();
  }, []);
  return chat ? <Tools chat={chat} voice={voice} /> : null;
}
function Tools({ chat, voice }: { chat: HTMLElement; voice?: VoiceAdapter }) {
  const [panel, set] = useState<HTMLElement | null>(null);
  const [card, show] = useState<{ items: Item[]; chart: boolean }>();
  const [note, tell] = useState("");
  const [preview, read] = useState<{ chip: HTMLElement; text?: string; picture?: string }>();
  const thread = chat.querySelector<HTMLElement>(".coach-scroll");
  const row = chat.querySelector<HTMLElement>(".coach-row");
  const input = chat.querySelector<HTMLInputElement>("input[type=file]");
  useEffect(() => {
    if (!thread) return;
    const update = () =>
      set(thread.querySelector<HTMLElement>(
        // Device dictation, when it is on, stands between the two.
        ".coach-tools + .stack, .coach-tools + [aria-label='Device dictation'] + .stack",
      ));
    update();
    const watch = new MutationObserver(update);
    watch.observe(thread, { childList: true });
    return () => watch.disconnect();
  }, [thread]);
  useEffect(() => {
    if (!input) return;
    if (!thread) return;
    let cancel = () => {};
    function load() {
      const file = input?.files?.[0];
      if (!file || !thread || file.size > 10485760) return;
      cancel();
      const picture = /^image\/(png|jpeg|gif|webp)$/.test(file.type);
      if (!picture && !/[.](md|txt|markdown)$/i.test(file.name)) return;
      const chips = () => Array.from(thread.querySelectorAll<HTMLElement>(".tp-upload-chips li"));
      const previous = new Set(chips());
      let chip: HTMLElement | undefined;
      let url: string | undefined;
      let live = true;
      const watch = new MutationObserver(() => {
        if (chip) {
          if (!chip.isConnected) cancel();
          return;
        }
        const target = chips().find(el => !previous.has(el) && el.firstElementChild?.textContent === file.name);
        if (!target) return;
        chip = target;
        clearTimeout(timeout);
        if (picture) {
          url = URL.createObjectURL(file);
          read({chip, picture:url});
        } else {
          void file.slice(0,600).text().then(text => {
            if (live && text) read({chip:target,text});
          }).catch(() => {});
        }
      });
      const timeout = window.setTimeout(() => cancel(), 60000);
      watch.observe(thread, {childList:true, subtree:true});
      cancel = () => {
        live = false;
        watch.disconnect();
        clearTimeout(timeout);
        if (url) URL.revokeObjectURL(url);
        read(undefined);
      };
    }
    input.addEventListener("change", load, true);
    return () => {
      cancel();
      input.removeEventListener("change", load, true);
    };
  }, [input, thread]);
  if (!thread || !row) return null;
  function make(chart: boolean) {
    const text = chat.querySelector("textarea")?.value.trim();
    const lines = text?.split(/\n+/).filter((s) => s.trim()) ?? [];
    const items = lines.map((label) => {
      const parts = chart ? label.match(/^(.+?)\s+(\d+(?:\.\d+)?)$/) : null;
      return {
        label: parts?.[1] ?? label,
        value: parts ? Number(parts[2]) : 0,
      };
    });
    if (
      !items.length ||
      (chart &&
        items.some(
          (item, i) => item.label === lines[i] || !Number.isFinite(item.value),
        ))
    ) {
      tell(
        chart
          ? "Write one name and number per line in Message."
          : "Write one item per line in Message.",
      );
      return;
    }
    tell("");
    show({ items, chart });
    chat.querySelector<HTMLButtonElement>("button[aria-label=Add]")?.click();
    requestAnimationFrame(() => thread?.scrollTo({ top: thread.scrollHeight }));
  }
  return (
    <>
      {panel &&
        createPortal(
          <div className="print-tools">
            {input && (
              <Quiet
                onClick={() => {
                  const before = input.accept;
                  input.accept = "image/png,image/jpeg,image/gif,image/webp";
                  input.click();
                  input.accept = before;
                }}
              >
                Add a picture
              </Quiet>
            )}
            <Quiet onClick={() => make(false)}>Make a checklist</Quiet>
            <Quiet onClick={() => make(true)}>Make a chart</Quiet>
            {note && <output>{note}</output>}
          </div>,
          panel,
        )}
      {preview && createPortal(
        <details className="print-preview">
          <summary>Local preview</summary>
          {preview.picture ? (
            <img src={preview.picture} alt="Selected attachment" />
          ) : <p dir="auto">{preview.text}</p>}
        </details>, preview.chip
      )}
      {card && createPortal(<LocalCard key={JSON.stringify(card)} {...card} />, thread)}
      {voice && <VoiceView voice={voice} row={row} thread={thread}/>}
    </>
  );
}
