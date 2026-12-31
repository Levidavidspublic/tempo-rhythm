import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { POST as looks } from "../../apps/web/app/api/flow/looks/route";
import { POST as controls } from "../../apps/web/app/api/flow/controls/route";
import * as session from "../../apps/web/lib/access/session";
import * as connect from "../../apps/web/lib/server/ops/connect";
import { defaults } from "../../apps/web/lib/parts/looks/model";
import { callFlow } from "../../apps/web/lib/insforge/flow/operations";
import type { FlowArea } from "../../apps/web/lib/insforge/flow/contract";

const routes = { looks, controls };
type Area = keyof typeof routes;
const flags = {
	looks: "NEXT_PUBLIC_TEMPO_PART_LOOKS",
	controls: "NEXT_PUBLIC_TEMPO_PART_CONTROLS",
};
const person = {
	user: { id: "one", email: "one@example.invalid", emailVerified: true },
	gate: {
		user_id: "one",
		is_active: true,
		deleted_at: null,
		approval_status: "approved",
	},
};
const dark = { ...defaults, theme: "dark" };
const values = { "AI-ALL-ON": "on" };
const lookSave = { op: "save", before: defaults, value: dark };
const controlSave = { op: "save", version: 0, values };

function post(area: Area, body: unknown, headers = {}) {
	const request = new Request("https://example.invalid/api/flow/" + area, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			"x-tempo-session": "1",
			...headers,
		},
		body: JSON.stringify(body),
	});
	return routes[area](request as Parameters<typeof looks>[0]);
}

test("disabled POSTs leave both operations unloaded in a fresh process", () => {
	const probe = Bun.spawnSync(
		[
			process.execPath,
			"-e",
			`
    for (const area of ["looks", "controls"]) {
      const { POST } = await import("./apps/web/app/api/flow/" + area + "/route");
      const response = await POST(new Request("https://example.invalid/api/flow/" + area, { method: "POST" }));
      if (response.status !== 404) throw Error(area);
    }
    console.log(Object.keys(require.cache).filter(path =>
      path.includes("/parts/looks") || path.includes("/parts/controls")).length);
  `,
		],
		{
			cwd: import.meta.dir + "/../..",
			env: { ...process.env, [flags.looks]: "0", [flags.controls]: "0" },
		},
	);
	expect(probe.exitCode).toBe(0);
	expect(probe.stdout.toString().trim()).toBe("0");
});

describe.serial("preference POSTs", () => {
	const original = new Map(
		Object.values(flags).map((key) => [key, process.env[key]]),
	);
	const identify = () =>
		spyOn(session, "readBetaIdentity").mockResolvedValue(person);
	const database = () =>
		spyOn(connect, "rpc").mockRejectedValue(Error("unexpected call"));
	let read: ReturnType<typeof identify>;
	let db: ReturnType<typeof database>;

	beforeEach(() => {
		for (const key of original.keys()) process.env[key] = "1";
		read = identify();
		db = database();
	});
	afterEach(() => {
		read.mockRestore();
		db.mockRestore();
		for (const [key, value] of original) {
			if (value === undefined) delete process.env[key];
			else process.env[key] = value;
		}
	});

	for (const area of ["looks", "controls"] as const) {
		test(
			area + " is absent by default even with its sibling enabled",
			async () => {
				delete process.env[flags[area]];
				const response = await post(area, { op: "read" });
				expect(response.status).toBe(404);
				expect(await response.text()).toBe("");
				expect(read).not.toHaveBeenCalled();
				expect(db).not.toHaveBeenCalled();
			},
		);

		test(area + " requires a same-site approved human session", async () => {
			for (const headers of [
				{ "x-tempo-session": "0" },
				{ "sec-fetch-site": "cross-site" },
				{ authorization: "Bearer practice" },
			])
				expect((await post(area, { op: "read" }, headers)).status).toBe(403);
			for (const gate of [
				null,
				{ ...person.gate, legacy_convex_id: "agent:practice" },
				{ ...person.gate, approval_status: "pending" },
				{ ...person.gate, approval_status: "revoked" },
				{ ...person.gate, user_id: "two" },
			]) {
				read.mockResolvedValue(gate && { ...person, gate });
				expect((await post(area, { op: "read" })).status).toBe(403);
			}
			expect(db).not.toHaveBeenCalled();
		});

		test(
			area +
				" refuses foreign owners, extra fields and oversized values before SQL",
			async () => {
				const save = area === "looks" ? lookSave : controlSave;
				const long = "tasks|".repeat(1000) + "tasks";
				const invalid =
					area === "looks"
						? [
								{ ...lookSave, value: { ...dark, theme: long } },
								{ ...lookSave, value: { ...dark, extra: true } },
							]
						: [
								{ ...controlSave, values: { "AI-ALL-READ": long } },
								{ ...controlSave, values: { unknown: "on" } },
								{ ...controlSave, version: -1 },
								{ op: "example", feature: "COACH", extra: true },
							];
				for (const body of [
					{ op: "read", u: "two" },
					{ ...save, userId: "two" },
					{ op: "proposals.list" },
					...invalid,
				]) {
					const response = await post(area, body);
					expect(response.status).toBe(400);
					expect(await response.json()).toEqual({ error: "validation" });
				}
				expect(db).not.toHaveBeenCalled();
			},
		);
	}

	test("the client saves both starting versions and neither stale retry writes again", async () => {
		const saved = { version: 1, values };
		db.mockResolvedValueOnce(dark)
			.mockResolvedValueOnce(saved)
			.mockResolvedValueOnce({ error: "conflict" })
			.mockResolvedValueOnce(dark)
			.mockResolvedValueOnce({ error: "stale" })
			.mockResolvedValueOnce(saved);
		const send = Object.assign(
			async (url: RequestInfo | URL, init?: RequestInit) => {
				const area = String(url).split("/").pop() as Area;
				expect(init?.method).toBe("POST");
				return routes[area](
					new Request("https://example.invalid" + url, init) as Parameters<
						typeof looks
					>[0],
				);
			},
			{ preconnect: fetch.preconnect },
		);
		await expect(
			callFlow(
				"looks" as FlowArea,
				"save",
				{ before: defaults, value: dark },
				send,
			),
		).resolves.toEqual(dark);
		await expect(
			callFlow("controls" as FlowArea, "save", { version: 0, values }, send),
		).resolves.toEqual(saved);
		for (const [area, body, error, current] of [
			["looks", { ...lookSave, value: defaults }, "conflict", dark],
			["controls", { ...controlSave, values: {} }, "stale", saved],
		] as const) {
			const response = await post(area, body);
			expect(response.status).toBe(409);
			expect(await response.json()).toEqual({ error, current });
			expect(response.headers.get("cache-control")).toContain("no-store");
		}
		expect(db.mock.calls).toEqual([
			[
				"flow_looks",
				{ u: "one", op: "save", a: { before: defaults, value: dark } },
			],
			["part_controls_op", { u: "one", op: "save", a: { version: 0, values } }],
			[
				"flow_looks",
				{ u: "one", op: "save", a: { before: defaults, value: defaults } },
			],
			["flow_looks", { u: "one", op: "read", a: {} }],
			[
				"part_controls_op",
				{ u: "one", op: "save", a: { version: 0, values: {} } },
			],
			["part_controls_op", { u: "one", op: "read", a: {} }],
		]);
	});

	test("reads return client shapes and the practice example uses the saved controls", async () => {
		const saved = { version: 4, values };
		db.mockResolvedValueOnce(dark)
			.mockResolvedValueOnce(saved)
			.mockResolvedValueOnce(saved)
			.mockResolvedValueOnce({ day: 1, month: 1, totalDay: 1, totalMonth: 1 });
		expect(await (await post("looks", { op: "read" })).json()).toEqual(dark);
		expect(await (await post("controls", { op: "read" })).json()).toEqual(
			saved,
		);
		const response = await post("controls", {
			op: "example",
			feature: "COACH",
		});
		expect(response.status).toBe(200);
		expect(await response.json()).toMatchObject({
			text: expect.any(String),
			warning: false,
		});
		expect(db.mock.calls[3]).toEqual([
			"part_controls_op",
			{
				u: "one",
				op: "reserve",
				a: { version: 4, feature: "COACH", cents: 1 },
			},
		]);
	});
});
