import { expect, test } from "bun:test";
import { connect } from "./backend";

test("the SDK keeps verified identity for the gate, list and owner-scoped tick", async () => {
  const user = { id: crypto.randomUUID(), email: "river@example.test", emailVerified: true };
  const id = crypto.randomUUID();
  let approved = false;
  let first = false;
  let profileWrites = 0;
  const profile = { user_id: user.id, name: "River", full_name: null, onboarded_at: 1 };
  const bearer = (exp: number) => "test." + Buffer.from(JSON.stringify({ exp })).toString("base64url") + ".test";
  const fresh = bearer(Math.floor(Date.now() / 1000) + 3600);
  let renewals = 0;
  let reads = 0;
  let writes = 0;
  const task = { id, user_id: user.id, title: "Read a page", priority: "medium", status: "todo",
    created_at: 1, updated_at: 2, deleted_at: null };
  const server = Bun.serve({
    hostname: "127.0.0.1", port: 0,
    async fetch(req) {
      const { pathname, searchParams } = new URL(req.url);
      if (pathname === "/api/auth/email/send-otp") return Response.json({ success: true });
      if (pathname === "/api/auth/sessions") return Response.json({ user, accessToken: approved ? bearer(1) : fresh, refreshToken: "renew" });
      if (pathname === "/api/auth/refresh" && (await req.json()).refreshToken === "renew") {
        renewals++;
        return Response.json({ user, accessToken: fresh });
      }
      if (!req.headers.has("authorization")) return new Response(null, {status: 401});
      if (pathname === "/api/auth/sessions/current")
        return req.headers.get("authorization") === "Bearer " + fresh ? Response.json({user}) : new Response(null, {status: 401});
      if (pathname === "/api/auth/logout") return Response.json({success: true});
      if (searchParams.get("user_id") !== "eq." + user.id) return new Response(null, {status: 403});
      if (pathname.endsWith("/account_gate")) return Response.json([{
        user_id: user.id, email: user.email, approval_status: approved ? "approved" : "pending",
        is_active: true, deleted_at: null, role: "user", user_type: "paid",
      }]);
      if (pathname.endsWith("/profiles")) {
        if (req.method === "PATCH") {
          const patch = await req.json();
          if (!approved || patch.user_id || !patch.name || !patch.onboarded_at)
            return new Response(null, {status: 403});
          profileWrites++;
          profile.name = patch.name;
          profile.onboarded_at = patch.onboarded_at;
          first = false;
        }
        return Response.json([first ? { ...profile, name: null, onboarded_at: null } : profile]);
      }
      if (pathname.endsWith("/tasks")) {
        if (req.method === "PATCH") {
          if (searchParams.get("id") !== "eq." + id) return new Response(null, {status: 403});
          Object.assign(task, await req.json());
          writes++;
          if (searchParams.get("select") !== "id,user_id") return new Response(null, {status: 400});
          return Response.json([{ id, user_id: user.id }]);
        } else reads++;
        return Response.json([task]);
      }
      return Response.json([]);
    },
  });
  try {
    const phone = connect(server.url.origin);
    const code = String(Math.floor(Math.random() * 1e6)).padStart(6, "0");
    await phone.request(user.email);
    expect(await phone.verify(user.email, code)).toBe(false);
    await expect(phone.today()).rejects.toThrow();
    expect(reads).toBe(0);
    await expect(phone.start("Rowan")).rejects.toThrow();
    expect(profileWrites).toBe(0);
    await phone.signOut();
    approved = true;
    await phone.request(user.email);
    expect(await phone.verify(user.email, code)).toBe(true);
    expect(renewals).toBe(1);
    expect(await phone.today()).toEqual([{id, title: task.title, done: false}]);
    await expect(phone.tick(crypto.randomUUID(), true)).rejects.toThrow();
    await phone.tick(id, true);
    expect(writes).toBe(1);
    expect((await phone.today())[0]?.done).toBe(true);
    await phone.signOut();
    await expect(phone.today()).rejects.toThrow();
    first = true;
    await phone.request(user.email);
    expect(await phone.verify(user.email, code)).toEqual({ name: "" });
    await expect(phone.start("   ")).rejects.toThrow();
    expect(profileWrites).toBe(0);
    const before = Date.now();
    await phone.start("  Rowan  ");
    expect(profileWrites).toBe(1);
    expect(profile.name).toBe("Rowan");
    expect(profile.onboarded_at).toBeGreaterThanOrEqual(before);
    expect((await phone.today())[0]?.done).toBe(true);
    await phone.signOut();
    await phone.request(user.email);
    expect(await phone.verify(user.email, code)).toBe(true);
  } finally {
    server.stop(true);
  }
});
