"use client";

import { lazy, Suspense, useState } from "react";
import { Button, useFlow } from "../../flow/ui";

const Repeat = lazy(() => import("./Repeat"));

/** No props. Mount once inside the Tasks Flow and Drafts providers.
 * The editor owns its drafts. Closing refreshes the surrounding task list.
 */
export default function Door() {
  const { reload } = useFlow();
  const [open, setOpen] = useState(false);
  if (process.env.NEXT_PUBLIC_TEMPO_PART_REPEAT !== "1") return null;
  if (!open) return <Button onClick={() => setOpen(true)}>Tasks that come back</Button>;
  return (
    <Suspense fallback={<output>Opening Repeat…</output>}>
      <Repeat
        close={() => {
          setOpen(false);
          reload?.();
        }}
      />
    </Suspense>
  );
}
