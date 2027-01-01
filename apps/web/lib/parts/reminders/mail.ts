export type Letter = { to: string; subject: string; text: string; html: string };
export interface Mail {
  send(letter: Letter): Promise<"accepted" | "failed" | "preview">;
}

// Example Resend adapter. Never retain a recipient or claim delivery.
export const previewMail: Mail = { send: async () => "preview" };

export function letter(to: string, origin: string, token: string): Letter {
  const site = new URL(origin);
  if (site.protocol !== "https:" || !/^[a-f0-9-]{36}$/i.test(token)) throw Error("Invalid link");
  const stop = new URL("/api/flow/reminders", site);
  stop.searchParams.set("stop", token);
  const open = new URL("/notifications", site);
  return {
    to,
    subject: "A reminder from Tempo",
    text: `Your first step is ready in Tempo.\n${open}\n\nStop reminder emails: ${stop}`,
    html: `<p><a href="${open}">See your first step in Tempo</a></p><p><a href="${stop}">Stop reminder emails</a></p>`,
  };
}
