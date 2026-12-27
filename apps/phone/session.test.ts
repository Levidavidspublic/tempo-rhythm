import { expect, test } from "bun:test";
import { createSession } from "./session";

function setup() {
  let approved = false;
  let reads = 0;
  let writes = 0;
  let done = false;
  const session = createSession({
    async request() {},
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
