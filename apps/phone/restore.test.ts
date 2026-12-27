import { expect, test } from "bun:test";
import { connect } from "./backend";
import { createSession } from "./session";

test("native OTP, cold restart, rotation, offline retry, pending and logout use verified identity", async () => {
  let stored: string | null = null;
  const vault = {
    read: async () => stored,
    write: async (value: string) => { stored = value; },
    clear: async () => { stored = null; },
  };
  const user = { id: crypto.randomUUID(), email: "reed@example.test", emailVerified: true };
  let approved = true;
  let offline = false;
  let refresh = "";
  let access = "";
  let rotations = 0;
  let reads = 0;
  let questions = 0;
  let cleared = false;
  const server = Bun.serve({
    hostname: "127.0.0.1", port: 0,
    async fetch(req) {
      const {pathname, searchParams} = new URL(req.url);
      if (pathname === "/api/auth/sessions" || pathname === "/api/auth/refresh") {
        if (searchParams.get("client_type") !== "mobile") return new Response(null, {status:400});
        if (pathname.endsWith("refresh")) {
          if (offline) return new Response(null, {status:503});
          if ((await req.json()).refresh_token !== refresh) return new Response(null, {status:401});
          rotations++;
        }
        refresh = crypto.randomUUID();
        access = crypto.randomUUID();
        return Response.json({user, accessToken:access, refreshToken:refresh});
      }
      if (pathname === "/api/chat") {
        questions++;
        if (!approved || req.headers.get("cookie") !== "insforge_access_token=" + access ||
          req.headers.get("x-tempo-session") !== "1" || (await req.json()).op !== "ask")
          return new Response(null, {status:403});
        return Response.json({text:"Your own list.",chatId:null});
      }
      if (req.headers.get("authorization") !== "Bearer " + access) return new Response(null,{status:401});
      if (pathname.endsWith("/current")) return Response.json({user});
      if (pathname.endsWith("/logout")) {
        cleared = stored === null;
        return Response.json({});
      }
      if (searchParams.get("user_id") !== "eq." + user.id) return new Response(null,{status:403});
      if (pathname.endsWith("/account_gate")) return Response.json([{
        user_id:user.id, email:user.email, approval_status:approved ? "approved" : "pending",
        is_active:true, deleted_at:null, role:"user", user_type:"paid",
      }]);
      reads++;
      if (pathname.endsWith("/profiles")) return Response.json([{user_id:user.id, name:"Reed", full_name:null, onboarded_at:1}]);
      return Response.json([]);
    },
  });
  const reopen = () => createSession(connect(server.url.origin, vault, server.url.origin));
  try {
    expect(await connect(server.url.origin, vault).verify(user.email, "123456")).toBe(true);
    expect(stored === refresh && !!refresh).toBe(true);
    const session = reopen();
    offline = true;
    await session.resume();
    expect(session.state().screen).toBe("offline");
    offline = false;
    await session.resume();
    expect(session.state().screen).toBe("today");
    expect(rotations).toBe(1);
    expect(stored === refresh).toBe(true);
    session.write("coach","What is on my list?");
    await session.send("coach");
    expect(session.state().answer).toBe("Your own list.");
    const before = reads;
    approved = false;
    const pending = reopen();
    await pending.resume();
    expect(pending.state().screen).toBe("waiting");
    expect(reads).toBe(before);
    pending.write("coach","What is on my list?");
    await pending.send("coach");
    expect(questions).toBe(1);
    await pending.signOut();
    expect(cleared).toBe(true);
    expect(stored === null).toBe(true);
    const next = reopen();
    await next.resume();
    expect(next.state().screen).toBe("email");
  } finally { server.stop(true); }
});

test("code submission distinguishes transport failure from a rejected code", async () => {
  let offline = true;
  const server = Bun.serve({hostname:"127.0.0.1", port:0, fetch(req, host) {
    if (req.url.endsWith("send-otp")) return Response.json({success:true});
    if (offline) { host.stop(true); return new Response(null); }
    return Response.json({error:"INVALID_OTP"},{status:401});
  }});
  try {
    const session = createSession(connect(server.url.origin));
    await session.request("reed@example.test");
    offline = false;
    await session.verify("123456");
    expect(session.state().error).toContain("code didn’t work");
    offline = true;
    await session.verify("123456");
    expect(session.state().error).toContain("connection");
    expect(session.state().screen).toBe("code");
  } finally { server.stop(true); }
});
