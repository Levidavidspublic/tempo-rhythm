import { expect, test } from "bun:test";
import type { Session } from "../../packages/core";
import { phoneFlow } from "./flow";

test("the transport blocks pending accounts and discards late answers after identity or token changes", async () => {
  let calls = 0;
  let bearer = "Bearer " + crypto.randomUUID();
  const account = {user:{id:"first"},profile:{onboardedAt:1}};
  let session = {status:"restricted",account} as Session;
  const server = Bun.serve({hostname:"127.0.0.1",port:0,fetch() {
    calls++;
    if (calls === 1) session = {...session};
    else bearer = "Bearer " + crypto.randomUUID();
    return Response.json({text:"old answer"});
  }});
  try {
    const flow = phoneFlow(() => session, () => bearer, true, server.url.origin);
    await expect(flow.ask({text:"list"})).rejects.toMatchObject({code:"approval"});
    expect(calls).toBe(0);
    session = {status:"approved",account} as Session;
    await expect(flow.ask({text:"list"})).rejects.toBeDefined();
    await expect(flow.ask({text:"list"})).rejects.toBeDefined();
    expect(calls).toBe(2);
  } finally { server.stop(true); }
});
