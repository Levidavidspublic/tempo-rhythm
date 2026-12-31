import { useEffect, useRef, useState } from "react";
import { Content } from "@radix-ui/react-dialog";
import { Dialog, DialogDescription, DialogOverlay, DialogPortal, DialogTitle } from "@/components/ui/dialog";
import { openPlace, type Place } from "./StopLink";
import type { Screen } from "./routes";
import { Button } from "./ui";

/** `stop`: the setting that asked for it. Without `done` there is nothing to try again. */
type Retry = { message: string; stop?: Place; done?: (yes: boolean) => void };

export function AnswerFeedback({ go }: { go: (screen: Screen, id?: string) => void }) {
  const active = useRef<Retry | undefined>(undefined);
  const [label, show] = useState("");
  const [question, ask] = useState<Retry>();
  function settle(yes: boolean) {
    const current = active.current;
    active.current = undefined;
    ask(undefined);
    current?.done?.(yes);
  }
  useEffect(() => {
    function failure(e: Event) {
      if (active.current) return;
      e.preventDefault();
      active.current = (e as CustomEvent<Retry>).detail;
      ask(active.current);
    }
    let timer: ReturnType<typeof setTimeout>;
    function answered(e: Event) {
      show((e as CustomEvent<string>).detail);
      clearTimeout(timer);
      timer = setTimeout(() => show(""), 6000);
    }
    window.addEventListener("tempo-key-failure", failure);
    window.addEventListener("tempo-stopped", failure);
    window.addEventListener("tempo-answer", answered);
    return () => {
      clearTimeout(timer);
      active.current?.done?.(false);
      active.current = undefined;
      window.removeEventListener("tempo-key-failure", failure);
      window.removeEventListener("tempo-stopped", failure);
      window.removeEventListener("tempo-answer", answered);
    };
  }, []);
  return <>
    {label && <output className="answer-receipt">{label}</output>}
    {question && <Dialog open onOpenChange={open => !open && settle(false)}>
      {/* DialogContent's default portal is inside the fieldset disabled until we answer. */}
      <DialogPortal container={document.querySelector(".tf")}>
        <DialogOverlay />
        <Content className="answer-question fixed top-1/2 left-1/2 z-50 grid -translate-x-1/2 -translate-y-1/2 gap-4 max-h-[90dvh] overflow-y-auto"
          onInteractOutside={event => event.preventDefault()}>
          <DialogTitle>{question.stop ? "A setting stopped this answer" : "Your provider couldn’t answer"}</DialogTitle>
          <DialogDescription>{question.message}</DialogDescription>
          <div className="line">
            <Button onClick={() => settle(false)}>Go back</Button>
            {question.stop && <Button onClick={() => {
              const place = openPlace(question.stop!);
              settle(false);
              go(...place);
            }}>Open this setting</Button>}
            {question.done && <Button onClick={() => settle(true)}>Use Tempo this time</Button>}
          </div>
        </Content>
      </DialogPortal>
    </Dialog>}
  </>;
}
