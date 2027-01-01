import { createContext, useCallback, useContext, useEffect, useReducer, useRef } from "react";
import { Help, useHelpGate } from "../../coach-crisis/Help";
import { Drafts } from "../../flow/Pages";
import type { Command } from "../../../lib/parts/rooms/state";
import type { Send } from "./Settings";

function revealHelp(node: HTMLDivElement | null) {
  node?.scrollIntoView({ block: "center", behavior: "instant" });
}

export const RoomHelp = createContext<{
  active: string;
  show: (where: string) => void;
}>({ active: "", show: () => {} });

// The Workspace owns the signed-in tab's drafts, including expiry and sign-out.
// Only words are restored. Never remember consent, checked items or permissions.
export function useTalkText(room: string) {
  return useContext(Drafts)?.pages.get("rooms:talk:" + room)?.fields?.goal ?? "";
}

export function useRoomDraft(scope: string, send: Send, initialGoal = "") {
  const drafts = useContext(Drafts);
  const key = "rooms:" + scope;
  const { active, show } = useContext(RoomHelp);
  const [, refresh] = useReducer((n) => n + 1, 0);
  const gate = useHelpGate();
  const panel = useRef<HTMLDivElement | null>(null);
  const attach = useCallback((node: HTMLDivElement | null) => {
    panel.current = node;
    revealHelp(node);
  }, []);
  const dismissed = useRef<string | undefined>(undefined);
  const current = () => drafts?.pages.get(key)?.fields ?? {};
  const fields: Record<string, string> = initialGoal
    ? { goal: initialGoal, ...current() }
    : current();
  const firstWarning = Object.keys(fields).find((name) => gate.read(fields[name]));
  useEffect(() => {
    if (firstWarning) show(key + ":" + firstWarning);
  }, [key, firstWarning, show]);

  function write(name: string, value: string, fallback = "") {
    const next = { ...current(), [name]: value };
    dismissed.current = undefined;
    gate.reset();
    if (fallback || Object.values(next).some(Boolean))
      drafts?.pages.set(key, {
        title: "",
        body: "",
        inline: "",
        base: { title: "", body: "" },
        fields: next,
      });
    else drafts?.pages.delete(key);
    drafts?.flush();
    const id = key + ":" + name;
    if (gate.read(value)) show(id);
    else if (active === id) show("");
    refresh();
  }

  function field(name: string, fallback = "") {
    return {
      name,
      value: fields[name] ?? fallback,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        write(name, e.target.value, fallback),
    };
  }

  function help(name: string) {
    if (active !== key + ":" + name) return null;
    const warning = gate.read(fields[name] ?? "");
    const talk = scope.startsWith("talk:");
    return (
      <div ref={attach}>
        <Help
          typing
          hint={talk ? warning?.hint : undefined}
          close={() => {
            if (talk && warning?.hint) {
              dismissed.current = fields[name];
              gate.close(warning);
            }
            show("");
          }}
        />
      </div>
    );
  }

  async function save(command: Command) {
    if (firstWarning) {
      show(key + ":" + firstWarning);
      revealHelp(panel.current);
      return false;
    }
    const before = drafts?.pages.get(key);
    if (
      !(await send(command.op === "post" ? { ...command, dismissed: dismissed.current } : command))
    )
      return false;
    // The person may have kept typing or reopened the room while the request ran.
    if (before && drafts?.pages.get(key) === before) {
      drafts.pages.delete(key);
      drafts.flush();
      refresh();
    }
    return true;
  }
  return {
    fields,
    field,
    write,
    help,
    save,
    current,
    openHelp: (name: string) => show(key + ":" + name),
  };
}
