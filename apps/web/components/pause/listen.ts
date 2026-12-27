type Receive = (text: string | null) => void;

/** The host binds the existing Talk action to this session, including permission and limits. */
export interface PauseTalk {
  tap(receive: Receive): void;
  stop(): void;
}

export function listen(talk: PauseTalk, receive: Receive) {
  let active = true;
  function finish(text: string | null) {
    if (!active) return;
    active = false;
    talk.stop();
    receive(text);
  }
  try {
    talk.tap(finish);
  } catch {
    finish(null);
  }
  return () => {
    if (!active) return;
    active = false;
    talk.stop();
  };
}
