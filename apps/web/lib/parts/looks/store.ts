import { fail, type FlowArea } from "../../insforge/flow/contract";
import { callFlow } from "../../insforge/flow/operations";
import { deviceZone } from "../../ai/now";
import { type Looks, defaults, valid } from "./model";

export interface LookStore {
  read(): Promise<Looks>;
  save(before: Looks, value: Looks): Promise<Looks>;
}

// A slow settings service must never keep someone out of the workspace or help.
const send = Object.assign(
  (url: Parameters<typeof fetch>[0], init?: RequestInit) =>
    fetch(url, { ...init, signal: AbortSignal.timeout(6000), cache: "no-store" }),
  { preconnect: fetch.preconnect },
);

async function request(op: string, input = {}) {
  const out = await callFlow("looks" as FlowArea, op, input, send);
  return valid(out) ? out : fail("unavailable");
}

export const accountStore: LookStore = {
  read: () => request("read"),
  async save(before, value) {
    // The existing first-preference trigger uses the last seen zone.
    await callFlow("reach", "seen", { timeZone: deviceZone() }, send);
    return request("save", { before, value });
  },
};

export function exampleStore(): LookStore {
  let saved = defaults;
  return {
    async read() { return saved; },
    async save(_, next) { saved = next; return saved; },
  };
}
