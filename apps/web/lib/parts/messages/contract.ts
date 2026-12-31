export const channels = ["mail", "telegram"] as const;
export type Channel = typeof channels[number];
export type Letter = { id: string; destination: string; text: string };
export type Incoming = (Letter & { edited?: boolean; subject?: string })
  | { ignored: true; text?: never; destination?: never };
export type Adapter = {
  channel: Channel;
  address: string;
  read(headers: Headers, raw: string): Incoming | null;
  send(letter: Letter): Promise<void>;
};
export const whatsapp = { label: "WhatsApp", status: "Not yet" } as const;

export function example(channel: Channel, sent: Letter[]): Adapter {
  return {
    channel, address: channel === "mail" ? "inbox@example.invalid" : "@example",
    read: () => null,
    async send(letter) { sent.push(letter); },
  };
}

export type Link = { channel: Channel; destination: string; morning: boolean; reminders: boolean };
export type Thought = { id: string; channel: Channel; body: string; archived: boolean };
export type Inbox = {
  links: Link[];
  items: Thought[];
  addresses: Partial<Record<Channel, string>>;
  code?: string;
};
export type CaptureBox = { owner: string; draft: string; edit(text: string): void; locked: boolean };
