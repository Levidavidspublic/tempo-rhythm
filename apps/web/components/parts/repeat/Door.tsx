"use client";

import { lazy, Suspense, useState } from "react";
import { Button, type Held, useFlow } from "../../flow/ui";

const Repeat = lazy(() => import("./Repeat"));

/** `hold`: opened from elsewhere. `only`: the rhythm of this one task, and Back closes it. Mount once inside the Tasks Flow and Drafts providers.
 * The editor owns its drafts. Closing refreshes the surrounding task list.
 */
export default function Door({ hold, only }: { hold?: Held; only?: string }) {
  const { reload } = useFlow();
  const own = useState(false);
  const [open, setOpen] = hold ? [hold.shown, hold.show] : own;
  if (process.env.NEXT_PUBLIC_TEMPO_PART_REPEAT !== "1") return null;
  if (!open) return hold ? null : <Button onClick={() => setOpen(true)}>Tasks that come back</Button>;
  return (
    <Suspense fallback={<output>Opening Repeat…</output>}>
      <Repeat
        only={only}
        close={() => {
          setOpen(false);
          reload?.();
        }}
      />
    </Suspense>
  );
}
