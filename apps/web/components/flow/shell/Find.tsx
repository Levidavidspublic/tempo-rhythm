import { useEffect, useRef, useState } from "react";
import {
  Command,
  CommandInput,
  CommandItem,
  CommandList,
  CommandGroup,
} from "@/components/ui/command";
import { Help, useHelpGate } from "@/components/coach-crisis/Help";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button, Empty, Field, Loading, Problem, type View } from "../ui";
import { type Counts, DestinationList, type Entry, label, PlaceIcon, matchingPlaces, useFindResults } from "./Directory";

import { CheckSquare, FileText } from "lucide-react";
import { searchItems } from "./search";
import type { Screen } from "../routes";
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
  workspace,
}: {
  workspace: Workspace;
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
        data-help-sheet=""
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
          <Finder list={list} choose={choose} workspace={workspace} />
        )}
      </DialogContent>
    </Dialog>
  );
}

type Workspace = Pick<View, "client" | "uid" | "go">;

function Finder({
  list, choose, workspace: { client, uid, go },
}: {
  list: Entry[];
  choose: (key: Entry) => void;
  workspace: Workspace;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [query, search] = useState("");
  const [items, setItems] = useState<ReturnType<typeof searchItems> | "failed">();
  useEffect(() => {
    if (items !== undefined) return;
    let active = true;
    Promise.all([client.list(uid, "tasks"), client.list(uid, "notes")])
      .then(([tasks, notes]) => {
        if (active) setItems(searchItems({ tasks, notes }));
      })
      .catch(() => {
        if (active) setItems("failed");
      });
    return () => { active = false; };
  }, [client, uid, items]);

  const gate = useHelpGate();
  const [closed, dismiss] = useState(false);
  const warning = query ? gate.read(query) : null;
  const write = (words: string) => {
    gate.reset();
    dismiss(false);
    search(words);
  };
  const term = query.trim();
  const screens = matchingPlaces(list, term);
  const content = Array.isArray(items) ? items : [];
  const matches = term ? content.filter((item) => item.matches(term)) : content.slice(0, 3);
  const { limit, more } = useFindResults(term, screens.length + matches.length);
  const results = matches.length > 0 && limit > screens.length && (
    <CommandGroup heading={term ? "Tasks and pages" : "Recent"}>
      {matches.slice(0, limit - screens.length).map(({ screen, id, title }) => {
        const Icon = screen === "tasks" ? CheckSquare : FileText;
        return (
          <CommandItem key={screen + id} value={screen + id} onSelect={() => go(screen, id)}>
            <Icon aria-hidden="true" />
            <bdi>{title}</bdi>
            <small className="ms-auto">{screen === "tasks" ? "Task" : "Page"}</small>
          </CommandItem>
        );
      })}
    </CommandGroup>
  );
  return (
    <>
      <Command label="Find a screen, task or page" shouldFilter={false}>
        <CommandInput autoComplete="off" ref={input} placeholder="Find a screen, task or page" value={query} onValueChange={write} />
        {warning && <Help folded={closed} typing line={warning.line} hint={warning.hint} close={() => {
          gate.close(warning);
          dismiss(true);
          input.current?.focus();
        }} />}
        <CommandList>
          {screens.length > 0 && (
            <CommandGroup heading="Screens">
              {screens.slice(0, limit).map((key) => (
                <CommandItem key={key} value={key} onSelect={() => choose(key)}>
                  <PlaceIcon entry={key} />
                  {label(key)}
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {results}
          {more}
        </CommandList>
      </Command>
      {!items ? (
        <Loading rows={1}>Finding tasks and pages…</Loading>
      ) : items === "failed" ? (
        <Problem action={{ label: "Try again", onClick: () => {
          setItems(undefined);
          input.current?.focus();
        } }}>Tasks and pages could not load.</Problem>
      ) : !screens.length && !matches.length ? (
        <Empty action={{ label: "Clear search", onClick: () => {
          write("");
          input.current?.focus();
        } }}>Try another name or a word from a page.</Empty>
      ) : null}
    </>
  );
}
