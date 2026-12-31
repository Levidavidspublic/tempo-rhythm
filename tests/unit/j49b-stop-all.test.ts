import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { control, exchange } from "../../apps/web/lib/server/ops/crew";
import { DEPTH, GAP } from "../../apps/web/lib/server/ops/crew-limits";
import { jobs } from "../../apps/web/lib/server/ops/flow/jobs";

const root = join(import.meta.dir, "../..");
const read = (file: string) => readFileSync(join(root, file), "utf8");

const daily = {
  op: "offer" as const,
  to: "00000000-0000-4000-8000-000000000001",
  goal: "Water the trays",
  deliverable: "A note",
  minutes: 5,
  cents: 0,
  format: "document" as const,
  project: "Garden",
  instructions: "",
  file: "",
  daily: true,
};

test("the agents screen still has one stop button, and the old button stays on the crew screen", () => {
  const map = read("apps/web/components/flow/AgentMap.tsx");
  const crew = read("apps/web/components/flow/AgentControl.tsx");
  expect(map).toContain("Stop all");
  expect(map).toContain("!collaboration && <Button onClick={() => run(stopAll)}>Stop all</Button>");
  expect(crew).toContain("Stop all jobs and repeats");
  expect(read("apps/web/lib/server/ops/crew-limits.ts")).toContain("Each job has Resume");
});

test("stop all does not walk jobs one by one, so a stale job cannot break the stop", () => {
  const stop = read("apps/web/lib/server/ops/flow/stop-all.ts");
  expect(stop).toContain('"stopAll"');
  expect(stop).not.toContain("for (let n = 0; n < 40");
  expect(stop).not.toContain('op: "list"');
});

test("the agents screen stops outside jobs, repeats and the morning wake before the jobs", async () => {
  const prior = process.env.NEXT_PUBLIC_TEMPO_CREW;
  process.env.NEXT_PUBLIC_TEMPO_CREW = "1";
  const calls: string[] = [];
  try {
    const out = await jobs({
      u: "owner",
      op: "stopAll",
      input: {},
      db: async (name, args) => {
        calls.push(`${name}:${String(args.op)}`);
        if (name === "crew") return { id: "crew" };
        return { stopped: true, jobs: 2 };
      },
    });
    expect(calls).toEqual(["crew:stopAll", "flow_jobs:stopAll"]);
    expect(String((out as { message?: string }).message)).toContain("Outside jobs, repeats and the morning wake must be set up again");
  } finally {
    if (prior === undefined) delete process.env.NEXT_PUBLIC_TEMPO_CREW;
    else process.env.NEXT_PUBLIC_TEMPO_CREW = prior;
  }
});

test("the old stop button stops outside jobs first and then this person's jobs", async () => {
  const calls: string[] = [];
  const out = await control("owner", { op: "stopAll" }, async (name, args) => {
    calls.push(`${name}:${String(args.op)}`);
    if (name === "crew") return { id: "crew" };
    return { stopped: true, jobs: 1 };
  });
  expect(calls).toEqual(["crew:stopAll", "flow_jobs:stopAll"]);
  expect(String(out.message)).toContain("Stopped 1 job");
  expect(String(out.message)).toContain("Each job has Resume");
});

test("the 24 hour gap follows the project, and a spaced name is the same project", async () => {
  const seen: string[] = [];
  const db = async (_name: string, args: { a?: { project?: string } }) => {
    const project = String(args.a?.project ?? "");
    seen.push(project);
    if (project === "Garden") return { status: 409, gap: true };
    return { id: "new" };
  };
  const garden = await control("person", daily, db);
  const spaced = await control("person", { ...daily, project: " Garden " }, db);
  const pond = await control("person", { ...daily, project: "Pond" }, db);
  expect(garden).toEqual({ status: 409, help: GAP });
  expect(spaced).toEqual({ status: 409, help: GAP });
  expect(pond).toEqual({ id: "new" });
  expect(seen).toEqual(["Garden", "Garden", "Pond"]);
  expect(GAP).toContain("Wait until the 24 hours have passed");
});

test("the depth sentence is shown only when the database marks the depth limit", async () => {
  const prior = process.env.NEXT_PUBLIC_TEMPO_CREW;
  process.env.NEXT_PUBLIC_TEMPO_CREW = "1";
  try {
    const agent = await control("person", { op: "register", name: "Oak", kind: "outside" }, async () => ({ id: daily.to }));
    const request = new Request("https://example.invalid", {
      headers: { authorization: "Bearer " + agent.token, "A2A-Version": "1.0" },
    });
    const offer = {
      message: {
        role: "ROLE_USER",
        messageId: crypto.randomUUID(),
        parts: [{ data: { skill: "crew", op: "offer", to: daily.to, goal: "Next", minutes: 5, deliverable: "List", id: daily.to } }],
      },
    };
    const depth = await exchange(request, async () => ({ status: 409, depth: true }), offer);
    const other = await exchange(request, async () => ({ status: 409 }), offer);
    expect(depth.status).toBe(409);
    expect(await depth.text()).toContain(DEPTH);
    expect(DEPTH).toContain("Stop a job in the chain, then try again");
    expect(other.status).toBe(409);
    expect(await other.text()).not.toContain(DEPTH);
  } finally {
    if (prior === undefined) delete process.env.NEXT_PUBLIC_TEMPO_CREW;
    else process.env.NEXT_PUBLIC_TEMPO_CREW = prior;
  }
});

test("the card says the rejection in its own status line, and only for rejected", () => {
  const card = read("apps/web/components/flow/ProposalCard.tsx");
  expect(card).toContain("This was rejected in another tab. Nothing was saved.");
  expect(card).toContain('code === "rejected"');
  expect(card).toContain("<output>{said || states[status]}</output>");
  expect(card).not.toContain("MutationObserver");
  expect(card).not.toContain("proposals.list");
  expect(card).not.toContain('getElementById("flow-error")');
});
