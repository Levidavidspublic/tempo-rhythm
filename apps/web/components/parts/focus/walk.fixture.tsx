import { useState } from "react";
import { createRoot } from "react-dom/client";
import { practice } from "@/lib/insforge/flow/practice";
import { operations } from "@/lib/insforge/flow/operations";
import { calendar } from "@/lib/insforge/flow/dates";
import { Context, type View } from "../../flow/ui";
import { Drafts, openDrafts } from "../../flow/Pages";
import Focus from "./Focus";

const { client, account } = practice();
const drafts = openDrafts(null);
const uid = account.user.id;
function Example() {
  const [focus, setFocus] = useState<View["focus"]>();
  const [rows, load] = useState<Pick<View["rows"], "notes">>({ notes: [] });
  const [key, remount] = useState(0);
  const [busy, lock] = useState(false);
  const current = rows.notes.find(n => n.body.includes("Focus · "));
  const view: Partial<View> = {
    ...operations(client, uid, () => {}),
    device: { largeText: false, readingMode: false, plainMode: false, reducedMotion: false },
    uid, client, account, rows: rows as View["rows"], mock: true, cal: calendar("Asia/Jerusalem"), focus, setFocus,
    async run(write: () => Promise<unknown>, after?: () => void) {
      lock(true);
      try {
        await write();
        load({ notes: await client.list(uid, "notes") });
        after?.();
      } finally { lock(false); }
    },
  };
  return <Context.Provider value={view as View}>
    <fieldset style={{ gridColumn: "1 / -1" }} disabled={busy}><Drafts.Provider value={drafts}><Focus key={key} /></Drafts.Provider></fieldset>
    <button type="button" onClick={() => { setFocus(undefined); remount(key + 1); }}>Reopen</button>
    <button type="button" disabled={!current} onClick={async () => {
      if (!current) return;
      await client.update(uid, "notes", current._id, { body: current.body + "\nAdded in Journal" });
      load({ notes: await client.list(uid, "notes") });
      remount(key + 1);
    }}>Edit Journal</button>
    <div hidden id="journal" data-body={rows.notes.map(n => n.body).join("\n")} />
  </Context.Provider>;
}
createRoot(document.getElementById("root")!).render(<Example />);
