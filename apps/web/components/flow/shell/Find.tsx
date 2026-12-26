import { useRef, useState } from "react";
import {
  Command,
  CommandInput,
  CommandItem,
  CommandList,
  CommandEmpty,
} from "@/components/ui/command";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button, Field } from "../ui";
import { type Counts, DestinationList, type Entry, label } from "./Directory";

import { routes, type Screen } from "../routes";
import { parent } from "../Zen";

function Mailbox({ email }: { email: string }) {
  const [invalid, warn] = useState(false);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const raw = new FormData(event.currentTarget).get("address");
        const link = typeof raw === "string" && URL.canParse(raw) ? new URL(raw) : null;
        if (
          !link ||
          link.origin !== location.origin ||
          link.pathname !== "/__inbox" ||
          link.username ||
          link.password ||
          link.searchParams.get("email")?.trim().toLowerCase() !== email.trim().toLowerCase() ||
          !link.searchParams.get("key") ||
          link.searchParams.size !== 2
        ) {
          warn(true);
          return;
        }
        event.currentTarget.reset();
        window.open(link.href, "_blank", "noopener,noreferrer");
      }}
    >
      <p>Paste the personal link you received for this account. It opens in a new tab.</p>
      <Field
        label="Private mailbox link"
        name="address"
        type="password"
        autoComplete="off"
        required
      />
      {invalid && <p role="alert">Use the personal link for this site and email address.</p>}
      <Button className="primary" type="submit">
        Open mailbox
      </Button>
    </form>
  );
}

export default function Find({
  list,
  choose,
  close,
  mailbox,
  more,
  narrow,
  counts,
  email,
  current,
}: {
  list: Entry[];
  choose: (key: Entry) => void;
  close: () => void;
  mailbox: boolean;
  more: boolean;
  narrow: boolean;
  counts: Counts;
  email: string;
  current: Screen;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  const first: Entry[] = ["notifications", "needsYou"];
  const destinations = narrow
    ? [...first.filter((key) => list.includes(key)), ...list.filter((key) => !first.includes(key))]
    : list;
  const [back] = useState(() => document.activeElement);
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          if (!more || !narrow) return;
          event.preventDefault();
          title.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (
            back instanceof HTMLElement &&
            back.isConnected &&
            document.activeElement === document.body
          )
            back.focus();
        }}
      >
        <DialogTitle tabIndex={-1} ref={title}>{mailbox ? "Private mailbox" : more ? "More" : "Find"}</DialogTitle>
        {mailbox ? (
          <Mailbox email={email} />
        ) : more ? (
          <DestinationList list={destinations} choose={choose} counts={counts}
            current={list.includes(current) ? current : parent(current)} />
        ) : (
          <Command label="Find a screen">
            <CommandInput placeholder="Find a screen…" />
            <CommandList>
              <CommandEmpty>Try a different name.</CommandEmpty>
              {list.map((key) => (
                <CommandItem
                  key={key}
                  value={label(key)}
                  keywords={key === "mailbox" || key === "updates" ? [] : [routes[key].en]}
                  onSelect={() => choose(key)}
                >
                  {label(key)}
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        )}
      </DialogContent>
    </Dialog>
  );
}
