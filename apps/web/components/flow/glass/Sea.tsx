import { Sky } from "./Sky";
import { memo, useEffect, useRef } from "react";
import { movement } from "./movement";

export const Swell = memo(function Swell({
  level: c,
  amp: a,
  count: n,
  height,
  seconds,
  place = "wave",
}: {
  level: number;
  amp: number;
  count: number;
  height: number;
  seconds: number;
  /** Two drawings on one page need patterns with names of their own. */
  place?: string;
}) {
  const y = 150 + a * 1.2;
  const length = 1200 / n;
  const id = "print-" + place + "-" + c;
  function point(t: number, amp: number, dy: number) {
    const h = amp * Math.cos(t);
    return [
      (length * t) / (2 * Math.PI) -
        amp * 0.92 * Math.sin(t) +
        Math.max(0, h) * 0.34,
      y + dy - h,
    ];
  }
  function path(dy: number, scale: number) {
    return Array.from(
      { length: 53 },
      (_, i) =>
        (i ? "L" : "M") +
        point(((i - 13) / 26) * 2 * Math.PI, a * scale, a * dy)
          .map((x) => x.toFixed(1))
          .join(" "),
    ).join("");
  }
  // Two irregular curves leave narrow fingers under each breaking crest.
  const top: number[][] = [], lower: number[][] = [];
  for (let i=0;i<=26;i++) {
    const [x,z] = point(-1.25+i*.082,a,0);
    const q = a*(.05+.13*Math.sin(i/26*Math.PI));
    const offset = ((i*37+c*11)%10)/10;
    top.push([x+(i>17?q*.5:0),z-q*(.35+offset*.75)]);
    lower.push([x+(i>16?q*1.1:0),z+q*(i%2?1.5+offset*.8:.25)]);
  }
  function curve(points:number[][]) {
    return points.map(([x,y],i)=>{
      const [u,v] = points[i+1] ?? [x,y];
      return "Q"+[x,y,(x+u)/2,(y+v)/2].map(n=>n.toFixed(1)).join(" ");
    }).join("");
  }
  const foam = "M"+top[0].map(n=>n.toFixed(1)).join(" ")+curve(top)+curve(lower.reverse())+"Z";
  const layers = [
    [0, 1],
    [0.34, 0.86],
    [0.52, 0.8],
    [1.15, 0.62],
    [1.27, 0.6],
    [2.1, 0.42],
    [2.17, 0.42],
  ];
  return (
    <div
      className="print-wave"
      style={{
        height: "calc(" + height + "vh + " + a + "px)",
        animationDuration: seconds + "s,7s",
        animationDelay: "0s,-" + c * 1.7 + "s",
      }}
    >
      <svg width="100%" height="100%" aria-hidden="true">
        <defs>
          <g id={id+"-spray"}>
            <path d={foam} stroke="var(--key)" strokeWidth=".85"/>
            {Array.from({length:9},(_,i)=>{
              const [x,v]=point(.35+i*.1,a,0);
              const z=((i*53+c*17)%17)/17;
              return <circle key={i} cx={(x+a*(.18+z*.62)).toFixed(2)} cy={(v-a*(.35*z-.12+i%3*.1)).toFixed(2)} r={a*(.012+.022*((i*7)%5)/5)}/>;
            })}
          </g>
          <pattern
            id={id}
            width={length}
            height="1500"
            patternUnits="userSpaceOnUse"
          >
            {layers.map(([dy, q], i) => (
              <path
                key={dy}
                d={path(dy, q) + "V1500H-900Z"}
                fill={
                  "var(--w" +
                  (i === 6 ? Math.min(4, c + 1) : c) +
                  (i % 2 ? "b" : "") +
                  ")"
                }
              />
            ))}
            <path d={path(0,1)} fill="none" stroke="var(--key)" strokeWidth="1.1"/>
            {[.1,.17,.24].map(offset=>(
              <path key={offset} d={path(offset,1-offset*.22)} fill="none" stroke="var(--foam)" strokeWidth=".65" opacity=".8"/>
            ))}
            {[0,length].map(x=><use key={x} transform={"translate("+x+" 0)"} href={"#"+id+"-spray"} fill="var(--foam)"/>)}
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={"url(#" + id + ")"} />
      </svg>
    </div>
  );
});
export function Boat() {
  return (
    <svg className="boat" viewBox="0 0 150 70">
      <path
        d="M4 34c30 16 100 18 142-8-8 26-26 36-60 37C50 64 16 58 4 34z"
        fill="var(--foam)"
        stroke="var(--key)"
        strokeWidth="1.25"
      />
      <path
        d="M30 44c30 7 64 6 94-4"
        fill="none"
        stroke="var(--w3)"
        strokeWidth="5"
      />
      <path
        d="M50 41l6-14 6 15M72 43l6-15 6 14M94 40l6-14 6 11"
        fill="var(--w4)"
        stroke="var(--key)"
        strokeWidth="1.25"
      />
    </svg>
  );
}
export function Sea({ still }: { still: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || still) return;
    const reduce = matchMedia(
      "(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (prefers-contrast: more)",
    );
    let timer = 0,
      frame = 0,
      last = 0,
      slow = 0,
      typing = false;
    function sample(now: number) {
      if (!node) return;
      slow =
        last && now - last > movement.maxFrame
          ? slow + 1
          : Math.max(0, slow - 0.2);
      last = now;
      if (slow >= 4) {
        node.dataset.paused = "true";
        node.dataset.slow = "true";
        return;
      }
      frame = requestAnimationFrame(sample);
    }
    function sync() {
      cancelAnimationFrame(frame);
      const paused = reduce.matches || document.hidden || typing || slow >= 4;
      if (node && node.dataset.paused !== String(paused))
        node.dataset.paused = String(paused);
      last = 0;
      if (!paused) frame = requestAnimationFrame(sample);
    }
    function pause() {
      if (!typing) {
        document.documentElement.dataset.printBusy = "true";
        typing = true;
        sync();
      }
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        typing = false;
        delete document.documentElement.dataset.printBusy;
        sync();
      }, movement.typing);
    }
    delete node.dataset.slow;
    sync();
    reduce.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    document.addEventListener("beforeinput", pause, true);
    document.addEventListener("scroll", pause, true);
    return () => {
      delete document.documentElement.dataset.printBusy;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      reduce.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
      document.removeEventListener("beforeinput", pause, true);
      document.removeEventListener("scroll", pause, true);
    };
  }, [still]);
  return (
    <div ref={ref} className="sea" aria-hidden="true" data-still={still}>
      <Sky />
      <svg className="fuji" viewBox="0 0 800 330">
        <path
          d="M0 330C130 290 230 190 306 72c14-20 26-20 40-14 12 5 22-4 36 0 14 4 22 6 32 22C492 200 610 292 800 330z"
          fill="var(--w2)"
        />
        <path
          d="M306 72c14-20 26-20 40-14 12 5 22-4 36 0 14 4 22 6 32 22l44 66-26-14-14 34-26-44-20 40-24-52-22 48-20-30-34 28z"
          fill="var(--foam)"
        />
        <path
          d="M3 327C133 287 233 187 309 69c14-20 26-20 40-14 12 5 22-4 36 0 14 4 22 6 32 22C495 197 613 289 803 327"
          fill="none"
          stroke="var(--key)"
          strokeWidth="1.2"
        />
      </svg>
      {[
        [4, 20, 360, 0],
        [46, 27, 300, -22],
        [70, 38, 420, -40],
      ].map(([l, t, w, delay]) => (
        <svg
          key={l}
          className="mist"
          style={{
            left: l + "%",
            top: t + "%",
            width: w,
            animationDelay: delay + "s",
          }}
          viewBox="0 0 400 70"
        >
          <path
            d="M20 18h230a9 9 0 0 1 0 18h110a8 8 0 0 1 0 16H90a8 8 0 0 1 0-16H20a9 9 0 0 1 0-18z"
            fill="var(--foam)"
            opacity=".82"
          />
        </svg>
      ))}
      <Swell level={1} amp={30} count={6} height={50} seconds={64} />
      <Swell level={2} amp={46} count={4} height={39} seconds={46} />
      <Boat />
      <Swell level={3} amp={64} count={3} height={27} seconds={32} />
      <Swell level={4} amp={54} count={2} height={12} seconds={22} />
      <svg className="grain">
        <defs>
        <filter id="wood" x="0" y="0" width="100%" height="100%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".004 .19"
            numOctaves="2"
            stitchTiles="stitch"
            seed="8"
          />
          <feColorMatrix values="0 0 0 0 .25  0 0 0 0 .2  0 0 0 0 .16  .7 0 0 0 -.27" />
        </filter>
        <pattern id="print-grain" width="360" height="180" patternUnits="userSpaceOnUse">
          <rect width="360" height="180" filter="url(#wood)" />
        </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#print-grain)" />
      </svg>
    </div>
  );
}
