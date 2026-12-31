import { lazy, Suspense, useState, useEffect } from "react";
import { Button, useFlow } from "../../flow/ui";
import { calendar } from "@/lib/insforge/flow/dates";
import { exchange } from "@/lib/parts/start/ports";
import { offer, type Visits, type Length } from "@/lib/parts/start/model";

const Start =
  process.env.NEXT_PUBLIC_TEMPO_PART_START === "1" ? lazy(() => import("./Start")) : null;

export function StartDoor() {
  const { uid, day, cal, screen, focus, rows, reload } = useFlow();
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<Length>();
  const [visible, show] = useState(false);
  const zone = cal.timeZone;
  const today = screen === "today";
  const storage = "tempo:start:visits:" + uid;
  const running = !!focus || rows.coach_settings?.some((r) => (r.panicUntil ?? 0) > Date.now());
  useEffect(() => {
    if (!today || running) return;
    let live = true;
    void exchange(uid, undefined, day)
      .then((data) => {
        if (!live) return;
        const visits: Visits = JSON.parse(localStorage.getItem(storage) ?? "{}");
        const [hour, minute] = calendar(zone).time(Date.now()).split(":").map(Number);
        const result = offer(visits, day, hour * 60 + minute, data.sheet, data.quiet);
        // It stays for today until somebody answers it, also after a reload.
        if (result.show) result.visits.open = day;
        localStorage.setItem(storage, JSON.stringify(result.visits));
        setStage(data.sheet?.length);
        show(result.show);
      })
      .catch(() => show(false));
    return () => {
      live = false;
    };
  }, [today, running, day, uid, storage, zone]);
  function close(decline = false) {
    if (today) show(false);
    try {
      const { open: _, ...v }: Visits = JSON.parse(localStorage.getItem(storage) ?? "{}");
      if (decline) v.no = (v.no ?? 0) + 1;
      localStorage.setItem(storage, JSON.stringify(v));
    } catch {
      /* No more prompts without local storage. */
    }
    setOpen(false);
    reload?.();
  }
  if (!Start || (today && !open && (!visible || running))) return null;
  return (
    <>
      <Button className="link" style={{ fontSize: "1.125rem" }} onClick={() => setOpen(true)}>
        {today && stage
          ? stage === "15 minutes"
            ? "Is this still right for you?"
            : stage === "1 minute"
              ? "How much do you want to see?"
              : "What is often hard for you?"
          : "Getting to know Tempo"}
      </Button>
      {today && (
        <Button className="link" style={{ fontSize: "1.125rem" }} onClick={() => close(true)}>
          Not now
        </Button>
      )}
      {open && (
        <Suspense fallback={<output>Opening…</output>}>
          <Start key={uid} followUp={today && !!stage} close={close} />
        </Suspense>
      )}
    </>
  );
}
