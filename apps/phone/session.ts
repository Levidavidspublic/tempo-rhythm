export type Task = { id: string; title: string; done: boolean };
type Screen = "offline" | "email" | "code" | "name" | "waiting" | "today" | "retry";
type State = { screen: Screen; busy: boolean; name: string; email: string; error: string; tasks: Task[] };
export type Phone = {
  resume?(): Promise<boolean | { name: string } | null>;
  request(email: string): Promise<void>;
  verify(email: string, code: string): Promise<boolean | { name: string }>;
  start(name: string): Promise<void>;
  today(): Promise<Task[]>;
  tick(id: string, done: boolean): Promise<void>;
  signOut(): Promise<void>;
};

const initial: State = { screen: "email", name: "", email: "", busy: false, error: "", tasks: [] };

export function createSession(phone: Phone) {
  let state = initial;
  const listeners = new Set<() => void>();
  function update(patch: Partial<State>) {
    state = { ...state, ...patch };
    for (const notify of listeners) notify();
  }
  function handleFailure(error: unknown, message: string) {
    const code = error && typeof error === "object" && "code" in error ? error.code : null;
    if (code === "approval") update({ ...initial, screen: "waiting" });
    else if (code === "session" || code === "expired") update({ ...initial, error: "Please sign in again." });
    else if (code === "invalid-code") update({ error: "That code didn’t work. Try again or ask for another." });
    else update({ error: message });
  }
  async function run(action: () => Promise<void>, message: string) {
    if (state.busy) return;
    update({ busy: true, error: "" });
    try {
      await action();
    } catch (error) {
      handleFailure(error, message);
    } finally {
      update({ busy: false });
    }
  }
  async function load() {
    try {
      update({ screen: "today", tasks: await phone.today() });
    } catch (error) {
      update({ screen: "retry", tasks: [] });
      handleFailure(error, "We couldn’t open Today. Try again.");
    }
  }
  async function enter(result: boolean | { name: string }) {
    if (result === true) await load();
    else if (result === false) update({ ...initial, screen: "waiting" });
    else update({ screen: "name", name: result.name });
  }
  return {
    resume() {
      if (state.screen !== "email" && state.screen !== "offline") return;
      return run(async () => {
        update({ screen: "offline" });
        const result = await phone.resume?.();
        if (result == null) update(initial);
        else await enter(result);
      }, "We couldn’t reconnect. Check your connection and try again.");
    },
    state: () => state,
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => { listeners.delete(notify); };
    },
    back() {
      if (!state.busy && state.screen === "code") update(initial);
    },
    request(email: string) {
      if (state.screen !== "email" && state.screen !== "code") return;
      return run(async () => {
        await phone.request(email.trim());
        update({ email: email.trim(), screen: "code" });
      }, "We couldn’t send a code. Check your email address and try again.");
    },
    verify(code: string) {
      if (state.screen !== "code") return;
      return run(async () => {
        const result = await phone.verify(state.email, code.trim());
        await enter(result);
      }, "We couldn’t sign you in. Check your connection and try again.");
    },
    rename(name: string) {
      if (!state.busy && state.screen === "name") update({ name, error: "" });
    },
    start() {
      if (state.screen !== "name" || !state.name.trim()) return;
      return run(async () => {
        await phone.start(state.name.trim());
        update({ name: "" });
        await load();
      }, "We couldn’t confirm your name. Try again.");
    },
    refresh() {
      if (state.screen === "today" || state.screen === "retry")
        return run(load, "Try again.");
    },
    tick(id: string) {
      const row = state.tasks.find((task) => task.id === id);
      if (state.screen !== "today" || !row) return;
      return run(async () => {
        try {
          await phone.tick(id, !row.done);
        } catch (error) {
          update({ screen: "retry", tasks: [] });
          throw error;
        }
        await load();
      }, "We couldn’t confirm the change. Reload to check.");
    },
    signOut() {
      return run(async () => {
        update({ tasks: [], screen: "retry" });
        await phone.signOut();
        update(initial);
      }, "We couldn’t sign out. Try again.");
    },
  };
}
