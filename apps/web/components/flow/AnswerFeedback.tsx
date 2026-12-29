import { useEffect, useRef, useState } from "react";
import { Button } from "./ui";

type Retry = { message: string; done: (yes: boolean) => void };

/** A flow action can hold the page fieldset disabled until the person decides. */
export function AnswerFeedback() {
  const box = useRef<HTMLDialogElement>(null);
  const [label, show] = useState("");
  const [question, ask] = useState<Retry>();
  useEffect(() => {
    const element = box.current!;
    let active: Retry | undefined;
    function failure(e: Event) {
      if (active) return;
      e.preventDefault();
      active = (e as CustomEvent<Retry>).detail;
      ask(active);
      element.returnValue = "";
      element.showModal();
    }
    function close() {
      active?.done(element.returnValue === "yes");
      active = undefined;
      ask(undefined);
    }
    let timer: ReturnType<typeof setTimeout>;
    function answered(e: Event) {
      show((e as CustomEvent<string>).detail);
      clearTimeout(timer);
      timer = setTimeout(() => show(""), 6000);
    }
    element.addEventListener("close", close);
    window.addEventListener("tempo-key-failure", failure);
    window.addEventListener("tempo-answer", answered);
    return () => {
      clearTimeout(timer);
      active?.done(false);
      element.removeEventListener("close", close);
      window.removeEventListener("tempo-key-failure", failure);
      window.removeEventListener("tempo-answer", answered);
    };
  }, []);
  return <>
    {label && <output className="answer-receipt">{label}</output>}
    <dialog ref={box} aria-label="Your provider couldn’t answer" className="answer-question">
      <p>{question?.message}</p>
      <div className="line">
        <Button onClick={() => box.current?.close()}>Go back</Button>
        <Button onClick={() => box.current?.close("yes")}>Use Tempo this time</Button>
      </div>
    </dialog>
  </>;
}
