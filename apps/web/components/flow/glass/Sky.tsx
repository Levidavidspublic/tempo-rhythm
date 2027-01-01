import { useEffect, useRef, useState } from "react";
import { useNewLook } from "../../look/mark";

// The drawing assumes a temperate latitude. No coordinates or network involved.
export function skyAt(date: Date) {
  const hour = date.getHours() + date.getMinutes() / 60;
  const day = (date.getTime() - new Date(date.getFullYear(), 0, 0).getTime()) / 86400000;
  const tilt = -0.409 * Math.cos(2 * Math.PI * (day + 10) / 365.25);
  const half = 12 / Math.PI * Math.acos(-Math.tan(0.5617) * Math.tan(tilt));
  const daylight = Math.abs(hour - 12) <= half;
  const f = daylight ? (hour - 12 + half) / (2 * half)
    : (hour + 12 - half) % 24 / (24 - 2 * half);
  const angle = Math.PI * f;
  // Mean lunar phase from the new moon of 6 January 2000, as in the study.
  const cycles = (date.getTime() / 86400000 - 10962.76) / 29.530588;
  const phase = cycles - Math.floor(cycles);
  const w = Math.cos(phase * 2 * Math.PI) * 96;
  const wax = phase < 0.5;
  return {
    daylight, phase,
    shadow: `M100 4A96 96 0 0 ${wax ? 0 : 1} 100 196A${Math.abs(w)} 96 0 0 ${wax === (w < 0) ? 1 : 0} 100 4Z`,
    x: 6 + f * 88, y: 60 - Math.sin(angle) * 45,
    dusk: daylight ? Math.max(0, 1 - Math.sin(angle) * 2.4) : Math.max(0, .6 - Math.min(f, 1-f)*9),
  };
}

export function Sky() {
  const fresh = useNewLook();
  const [now, setNow] = useState<Date>();
  const [preview, show] = useState<Date>();
  const disc = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const showingHelp = () => document.querySelector('section[role=alert],a[href^="tel:"]');
    const refresh = () => { if (!document.hidden && !showingHelp()) setNow(new Date()); };
    refresh();
    const clock = window.setInterval(refresh, 30000);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let pointer: number | undefined, origin = 0, time = 0;
    function take(e: PointerEvent) {
      if (!disc.current || !e.isPrimary || e.button !== 0 || reduced.matches || showingHelp() ||
        document.querySelector('.tf[data-still=true],.sea[data-still=true],dialog[open]') ||
        !(e.target instanceof Element) || e.target.closest('button,a,input,textarea,select,label,[contenteditable=true],.water-glass,.today-main,.today-day,.dock,.rail,.coach-space,[role=dialog]')) return;
      const b = disc.current.getBoundingClientRect();
      if (Math.hypot(e.clientX-b.x-b.width/2,e.clientY-b.y-b.height/2)>b.width/2) return;
      e.preventDefault();
      pointer = e.pointerId;
      origin = e.clientX;
      time = Date.now();
      e.target.setPointerCapture(pointer);
    }
    function drag(e: PointerEvent) {
      if (pointer === e.pointerId && !showingHelp()) show(new Date(time+86400000*(e.clientX-origin)/window.innerWidth));
    }
    function release() {
      pointer = undefined;
      show(undefined);
      refresh();
    }
    document.addEventListener("visibilitychange", release);
    window.addEventListener("pointerdown", take);
    window.addEventListener("pointermove", drag);
    window.addEventListener("pointerup", releaseDrag);
    window.addEventListener("pointercancel", releaseDrag);
    function releaseDrag(e: PointerEvent) { if (pointer === e.pointerId) release(); }
    return () => {
      clearInterval(clock);
      document.removeEventListener("visibilitychange", release);
      window.removeEventListener("pointerdown", take);
      window.removeEventListener("pointermove", drag);
      window.removeEventListener("pointerup", releaseDrag);
      window.removeEventListener("pointercancel", releaseDrag);
    };
  }, []);
  const date = preview ?? now;
  if (!date) return null;
  const sky = skyAt(date);
  // In the new look the sun belongs to the day colours and the moon to the night ones, in a fixed place beside the
  // title. Dragging them still turns the hours.
  if (fresh && !preview) return <svg ref={disc} viewBox="0 0 200 200" className="sky-disc look-disc">
    <defs><linearGradient id="print-sun" x2="0" y2="1">
      <stop offset=".45" stopColor="var(--look-sun)" /><stop offset="1" stopColor="var(--look-sun-foot)" />
    </linearGradient></defs>
    <circle className="look-sun" cx="100" cy="100" r="98" fill="url(#print-sun)" />
    <g className="look-moon">
      <circle cx="100" cy="100" r="98" fill="var(--look-moon)" />
      <path d="M58 70c10-12 26-10 30 2s-14 20-26 16-10-10-4-18zM116 116c12-6 26 2 24 14s-20 16-28 8-6-18 4-22zM120 52c6-4 14-2 14 5s-10 9-15 5-3-8 1-10z" fill="var(--look-moon-sea)" />
    </g>
  </svg>;
  return <>
    <i className="print-dusk" style={{opacity:sky.dusk}} />
    <svg ref={disc} viewBox="0 0 200 200" className="sky-disc" data-drag={!!preview}
      style={{transform:"translate("+sky.x+"vw,"+sky.y+"dvh)"}}>
      <defs><linearGradient id="print-sun" x2="0" y2="1">
        <stop offset=".45" stopColor="var(--sunred)" /><stop offset="1" stopColor="var(--sunset)" />
      </linearGradient></defs>
      <circle cx="100" cy="100" r="96" fill={sky.daylight ? "url(#print-sun)" : "var(--moon)"} stroke="var(--key)" strokeWidth="1.8"/>
      {!sky.daylight && <>
        <path d="M58 70c10-12 26-10 30 2s-14 20-26 16-10-10-4-18zM116 116c12-6 26 2 24 14s-20 16-28 8-6-18 4-22zM120 52c6-4 14-2 14 5s-10 9-15 5-3-8 1-10z" fill="var(--crater)" opacity=".55" />
        <path d={sky.shadow} fill="var(--w3)" opacity=".8"/>
      </>}
    </svg>
    {preview && <span className="sky-hour">{preview.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</span>}
  </>;
}
