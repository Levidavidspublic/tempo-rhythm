import { isIP } from "node:net";
import {
  fetchFrom,
  isBlockedAddress,
  parseLinkUrl,
  resolveHost,
  type LinkDeps,
} from "../../sources/fetch-link";
import { readBodyLimited } from "../../server/read-body";

export async function download(raw: string, deps: LinkDeps = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), deps.timeoutMs ?? 8000);
  const deadline = new Promise<never>((_, reject) =>
    controller.signal.addEventListener("abort", () => reject(Error("Timeout")))
  );
  async function read() {
    const url = parseLinkUrl(raw);
    if (typeof url === "string") throw Error("Address");
    const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
    const addresses = isIP(host) ? [host] : await (deps.resolve ?? resolveHost)(host);
    if (!addresses.length || addresses.some(isBlockedAddress) || controller.signal.aborted)
      throw Error("Address");
    const response = await (deps.connect ?? fetchFrom)(addresses)(url.href, {
      method: "GET",
      signal: controller.signal,
      redirect: "error",
      headers: { accept: "text/calendar, text/plain" },
    });
    // Never forward a private subscription URL, even to another public server.
    if (response.status !== 200) throw Error("Unavailable");
    const body = await readBodyLimited(
      new Request(url, {
        method: "POST",
        body: response.body,
        headers: response.headers,
        duplex: "half",
      } as RequestInit),
      1048576
    );
    if (!body) throw Error("Unreadable");
    return body;
  }
  try {
    return await Promise.race([read(), deadline]);
  } finally {
    clearTimeout(timeout);
    controller.abort();
  }
}
