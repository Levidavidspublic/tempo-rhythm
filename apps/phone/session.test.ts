import { expect, test } from "bun:test";
import { createSession } from "./session";

function setup() {
  let approved = false;
  let reads = 0;
  let writes = 0;
  let done = false;
  const session = createSession({
    async request() {},
    async start() { throw Error(); },
    async verify(_, code) {
      if (!code) throw Error();
      return approved;
    },
    async today() {
      reads++;
      return [{ id: "one", title: "Read a page", done }];
    },
    async tick(_, value) {
      writes++;
      done = value;
    },
    async signOut() {},
  });
  return { session, approve: () => { approved = true; }, counts: () => [reads, writes] };
}

test("a bad code can be retried and waiting never opens the list", async () => {
  const { session, counts } = setup();
  await session.request("river@example.test");
  await session.verify("");
  expect(session.state().screen).toBe("code");
  expect(session.state().error).toBeTruthy();
  await session.verify("test");
  expect(session.state().screen).toBe("waiting");
  await session.tick("one");
  expect(counts()).toEqual([0, 0]);
});

test("only visible tasks can change, one save at a time, then read the result", async () => {
  const { session, approve, counts } = setup();
  approve();
  await session.request("river@example.test");
  await session.verify("test");
  await session.tick("other");
  await Promise.all([session.tick("one"), session.tick("one")]);
  expect(counts()).toEqual([2, 1]);
  expect(session.state().tasks[0]?.done).toBe(true);
  await session.tick("one");
  expect(session.state().tasks[0]?.done).toBe(false);
  await session.signOut();
  await session.request("lake@example.test");
  expect(session.state().tasks).toEqual([]);
});

test("an uncertain save clears stale rows and reload never repeats the write", async () => {
  let writes = 0;
  const session = createSession({
    async request() {},
    async start() { throw Error(); },
    async verify() { return true; },
    async today() { return [{ id: "one", title: "Read a page", done: writes === 1 }]; },
    async tick() { writes++; throw Error(); },
    async signOut() {},
  });
  await session.request("river@example.test");
  await session.verify("test");
  await session.tick("one");
  expect(session.state().tasks).toEqual([]);
  expect(session.state().error).toContain("Reload");
  await session.refresh();
  expect(writes).toBe(1);
  expect(session.state().tasks[0]?.done).toBe(true);
});

test("lost approval replaces existing rows with waiting", async () => {
  let approved = true;
  const session = createSession({
    async request() {},
    async start() { throw Error(); },
    async verify() { return true; },
    async today() {
      if (!approved) throw { code: "approval" };
      return [{ id: "one", title: "Read a page", done: false }];
    },
    async tick() {},
    async signOut() {},
  });
  await session.request("river@example.test");
  await session.verify("test");
  approved = false;
  await session.refresh();
  expect(session.state().screen).toBe("waiting");
  expect(session.state().tasks).toEqual([]);
});

test("first sign-in requires a name, keeps it on failure and waits for one confirmed save", async () => {
  const calls: string[] = [];
  const session = createSession({
    async request() {},
    async verify() { return { name: "River" }; },
    async start(name) {
      calls.push(name);
      if (calls.length === 1) throw Error();
    },
    async today() { calls.push("today"); return []; },
    async tick() { throw Error(); },
    async signOut() {},
  });
  await session.request("river@example.test");
  await session.verify("test");
  expect(session.state().screen).toBe("name");
  expect(session.state().name).toBe("River");
  await session.refresh();
  session.rename("   ");
  await session.start();
  expect(calls).toEqual([]);
  session.rename("  Rowan  ");
  await session.start();
  expect(session.state().error).toBeTruthy();
  expect(session.state().name).toBe("  Rowan  ");
  expect(session.state().screen).toBe("name");
  await Promise.all([session.start(), session.start()]);
  expect(calls).toEqual(["Rowan", "Rowan", "today"]);
  expect(session.state().screen).toBe("today");
  await session.signOut();
  expect(session.state().name).toBe("");
});

test("approval withdrawn at the name step never opens Today", async () => {
  let reads = 0;
  const session = createSession({
    async request() {},
    async verify() { return { name: "" }; },
    async start() { throw { code: "approval" }; },
    async today() { reads++; return []; },
    async tick() {},
    async signOut() {},
  });
  await session.request("river@example.test");
  await session.verify("test");
  session.rename("Rowan");
  await session.start();
  await session.refresh();
  expect(session.state().screen).toBe("waiting");
  expect(reads).toBe(0);
});
