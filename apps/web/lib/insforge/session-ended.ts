const NAME = "tempo:session-ended";

/**
 * Tells the other open tabs whose session the server has clearly ended. It carries only the account ID. The tab that
 * tells does not hear itself. A browser without channels finds out at each tab's own next check.
 */
export function sessionEndedChannel(onEnded: (id: unknown) => void) {
  let channel: BroadcastChannel | undefined;
  try {
    channel = new BroadcastChannel(NAME);
    channel.onmessage = (event) => onEnded(event.data);
  } catch {
    // As above.
  }
  return {
    tell: (id: string) => channel?.postMessage(id),
    close: () => channel?.close(),
  };
}
