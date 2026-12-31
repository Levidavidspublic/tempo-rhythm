// Provider API references checked 2026-12-29. Custom IDs come from that address's GET /models.
export const jobs = { chat: "Chat", plans: "Plans and lists", voice: "Voice", agents: "Agents" };
export type Job = keyof typeof jobs;
export type Choice = { id: string | null; version: number | null; provider: string; model: string };
export type Choices = Partial<Record<Job, Choice>>;
export const services = {
  tempo: "Tempo", anthropic: "Anthropic", openai: "OpenAI", google: "Google",
  deepseek: "DeepSeek", custom: "Another address",
};
export const catalog: Record<string, { text: string[]; voice: string[] }> = {
  tempo: { text: ["quick", "deep"], voice: ["quick", "deep"] },
  anthropic: { text: ["claude-haiku-5-5", "claude-sonnet-5-6", "claude-opus-5-6"], voice: [] },
  openai: { text: ["gpt-5.4-mini", "gpt-5.4"], voice: [] },
  google: { text: ["gemini-helium", "gemini-4-neon"], voice: ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"] },
  deepseek: { text: ["deepseek-flash", "deepseek-v4-pro"], voice: [] },
};
export function available(job: Job, provider: string, custom: string[] = []) {
  if (provider === "custom" && job !== "voice") return custom;
  return Object.hasOwn(catalog, provider) ? catalog[provider][job === "voice" ? "voice" : "text"] : [];
}
export function serviceName(id: string) {
  return Object.hasOwn(services, id) ? services[id as keyof typeof services] : id;
}
export function answerName(provider: string, model: string) {
  return serviceName(provider) + " · " + (provider === "tempo" ? model === "deep" ? "Deep" : "Quick" : model);
}
