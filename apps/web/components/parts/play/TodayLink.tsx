import { useEffect, useState } from "react";
import { Button, useFlow } from "../../flow/ui";
import { hidden, todayHint } from "../../../lib/parts/play/device";
export default function TodayLink() {
  const { uid, day, go, mock } = useFlow();
  const [show, set] = useState(false);
  useEffect(() => {
    let live = true;
    const hide = () => set(false);
    window.addEventListener("tempo:quiet-page", hide);
    if (!mock && todayHint(uid) && !hidden())
      import("../../../lib/parts/play/client")
        .then((m) => m.request({ op: "read" }, uid))
        .then(({ data }) => {
          if (live)
            set(
              !hidden() &&
                data.settings.today &&
                data.settings.on &&
                data.quiet !== day &&
                data.rest !== day &&
                data.stamps.filter((s) => !s.hidden && s.day === day).length < data.settings.stop
            );
        })
        .catch(hide);
    return () => {
      live = false;
      window.removeEventListener("tempo:quiet-page", hide);
    };
  }, [uid, day, mock]);
  return show ? (
    <Button onClick={() => go("play" as Parameters<typeof go>[0])}>My journey</Button>
  ) : null;
}
