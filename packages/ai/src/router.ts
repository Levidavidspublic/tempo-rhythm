// Preview Coach is text-only. No action, tool dispatch, provider fallback or silent retry.
export async function coachReply(text: string, dial: number, transport: (url: string, init: RequestInit) => Promise<Response>) {
  const response = await transport("https://api.mistral.ai/v1/chat/completions", {
    method: "POST", signal: AbortSignal.timeout(30000),
    headers: { authorization: "Bearer " + process.env.MISTRAL_API_KEY },
    body: JSON.stringify({ model: process.env.TEMPO_AI_MODEL, messages: [
      { role: "system", content: "Offer a short, kind suggestion. Never shame or claim to have changed anything. Current accountability dial: " + dial + " / 10. Match tone accordingly." },
      { role: "user", content: text },
    ] }),
  });
  if (!response.ok || response.redirected) throw new Error("Coach unavailable");
  const answer = (await response.json())?.choices?.[0]?.message?.content;
  if (typeof answer !== "string" || !answer.trim()) throw new Error("No reply");
  return answer;
}
