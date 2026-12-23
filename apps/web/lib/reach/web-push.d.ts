// web-push 4 has no types of its own. Only what lib/reach/push.ts uses.
declare module "web-push" {
  export function generateVAPIDKeys(): { publicKey: string; privateKey: string };
  export function generateRequestDetails(
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload: string,
    options: {
      vapidDetails: { subject: string; publicKey: string; privateKey: string };
      TTL?: number;
      urgency?: "very-low" | "low" | "normal" | "high";
      topic?: string;
    }
  ): { method: string; headers: Record<string, string | number>; body: Buffer; endpoint: string };
}
