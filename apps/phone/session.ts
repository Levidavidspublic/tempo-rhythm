export type Task = { id: string; title: string; done: boolean };
type Screen = "email" | "code" | "waiting" | "today" | "retry";
type State = { screen: Screen; busy: boolean; email: string; error: string; tasks: Task[] };
export type Phone = {
  request(email: string): Promise<void>;
  verify(email: string, code: string): Promise<boolean>;
  today(): Promise<Task[]>;
  tick(id: string, done: boolean): Promise<void>;
  signOut(): Promise<void>;
};

const initial: State = { screen: "email", email: "", busy: false, error: "", tasks: [] };

export function createSession(phone: Phone) {
  let state = initial;
  const listeners = new Set<() => void>();
  function update(patch: Partial<State>) {
    state = { ...state, ...patch };
    listeners.forEach((notify) => notify());
  }
  function handleFailure(error: unknown, message: string) {
    const code = error && typeof error === "object" && "code" in error ? error.code : null;
    if (code === "approval") update({ screen: "waiting", tasks: [], error: "" });
    else if (code === "session" || code === "expired") update({ ...initial, error: "Please sign in again." });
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
  return {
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
        if (await phone.verify(state.email, code.trim())) await load();
        else update({ screen: "waiting", tasks: [] });
      }, "We couldn’t check that code. Try again or ask for a new one.");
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
