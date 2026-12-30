// The installed, offline subset of crew-d/voice-device's VoiceEngine.
export interface Pocket {
  speak(text: string, signal: AbortSignal, started: () => void): Promise<void>;
}
export type Shell = { tempoShell?: { platform: string; version: string }; tempoPocket?: Pocket };
export function desktop(host: Shell) {
  return Boolean(host.tempoShell?.version && host.tempoShell.platform);
}

const local = { Ollama: 11434, "LM Studio": 1234 };
export type Program = keyof typeof local;

export async function askProgram(host: Shell, program: Program, model: string, words: string,
  signal: AbortSignal, request = fetch): Promise<string> {
  if (!desktop(host) || !Object.hasOwn(local, program) || !model.trim() || /cloud/i.test(model))
    throw new Error("Choose an installed model.");
  const response = await request(`http://127.0.0.1:${local[program]}/v1/chat/completions`, {
    method: "POST", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
    cache: "no-store", signal, headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: model.trim(), messages: [{ role: "user", content: words }],
      stream: false, max_tokens: 96 }),
  });
  if (!response.ok) throw new Error("Check the local app.");
  const answer = (await response.json())?.choices?.[0]?.message?.content;
  if (typeof answer !== "string" || !answer.trim()) throw new Error("No reply.");
  return answer;
}

export async function graphics() {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  return !!(await gpu?.requestAdapter());
}
