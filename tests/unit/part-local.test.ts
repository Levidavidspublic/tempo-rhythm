import { expect, test } from "bun:test";
import { askProgram, desktop, type Pocket } from "../../apps/web/lib/parts/local/device";
import { download, saved, total, verify } from "../../apps/web/lib/parts/local/files";

const shell = { tempoShell: { version: "example", platform: "linux" } };
const signal = new AbortController().signal;
test("only installed desktop programs get the current words, never cookies or redirects", async () => {
  expect(desktop({})).toBe(false);
  for (const program of ["Ollama", "LM Studio"] as const) {
    const request = (async (url: string, init: RequestInit) => {
      expect(url).toBe("http://127.0.0.1:" + (program === "Ollama" ? 11434 : 1234) + "/v1/chat/completions");
      expect(init).toMatchObject({ redirect: "error", credentials: "omit", referrerPolicy: "no-referrer" });
      expect(JSON.parse(String(init.body)).messages).toEqual([{ role: "user", content: "rain" }]);
      return Response.json({ choices: [{ message: { content: "umbrella" } }] });
    }) as typeof fetch;
    expect(await askProgram(shell, program, "small", "rain", signal, request)).toBe("umbrella");
  }
});
test("no network on unsupported host, address or cloud model", async () => {
  let calls = 0;
  const request = (async () => { calls++; return new Response(); }) as typeof fetch;
  await expect(askProgram({}, "Ollama", "small", "rain", signal, request)).rejects.toThrow();
  await expect(askProgram(shell, "https://example.org" as "Ollama", "small", "rain", signal, request)).rejects.toThrow();
  await expect(askProgram(shell, "Ollama", "large:cloud", "rain", signal, request)).rejects.toThrow();
  expect(calls).toBe(0);
});
test("reject missing replies and permission errors", async () => {
  for (const response of [Response.json({}), new Response(null, {status:403})]) {
    const request = (async () => response) as typeof fetch;
    await expect(askProgram(shell, "Ollama", "small", "rain", signal, request)).rejects.toThrow();
  }
});
const tiny = [{ name: "one", bytes: 2 }, { name: "two", bytes: 2 }];
function store() {
  const values = new Map<string, Response>();
  return { match: async (k: string) => values.get(k), put: async (k: string, v: Response) => { values.set(k, v); } } as unknown as Cache;
}
test("consent size, pause, reopen, resume and no repeat transfer", async () => {
  expect(Math.ceil(total / 1e6)).toBe(207);
  const cache = store();
  const controller = new AbortController();
  let calls = 0;
  const request = (async () => {
    if (++calls === 2) controller.abort();
    return new Response("ok");
  }) as typeof fetch;
  expect(await saved(cache, tiny)).toBe(0);
  await expect(download(cache, controller.signal, () => {}, request, tiny)).rejects.toThrow();
  expect(await saved(cache, tiny)).toBe(2);
  await download(cache, signal, () => {}, request, tiny);
  await download(cache, signal, () => {}, request, tiny);
  expect(await saved(cache, tiny)).toBe(4);
  expect(calls).toBe(3);
});
test("incomplete or tampered files cannot become ready", async () => {
  const cache = store();
  await expect(download(cache, signal, () => {}, (async () => new Response("x")) as typeof fetch, tiny)).rejects.toThrow();
  expect(await saved(cache, tiny)).toBe(0);
  await expect(verify({ ...tiny[0], hash: "wrong" }, new ArrayBuffer(2))).rejects.toThrow();
});
test("voice-device speak contract accepts a cancellable offline example", async () => {
  const example: Pocket = { async speak(_text, stop, started) { stop.throwIfAborted(); started(); } };
  let count = 0;
  await example.speak("Open a book", signal, () => count++);
  await expect(example.speak("Stop", AbortSignal.abort(), () => count++)).rejects.toThrow();
  expect(count).toBe(1);
});
