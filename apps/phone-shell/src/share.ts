export type SharePayload = {
  text?: string;
  url?: string;
  fileName?: string;
  mime?: string;
};

export type ShareOpen = {
  path: "/brain-dump";
  fill: string;
  save: false;
};

export function shareFill(payload: SharePayload): string {
  const parts: string[] = [];
  const text = payload.text?.trim();
  const url = payload.url?.trim();
  if (text) parts.push(text);
  if (url && url !== text) parts.push(url);
  if (payload.fileName?.trim()) {
    const kind = payload.mime?.startsWith("image/") ? "Picture" : "File";
    parts.push(`${kind}: ${payload.fileName.trim()}`);
  }
  return parts.join("\n");
}

export function openShare(payload: SharePayload): ShareOpen | null {
  const fill = shareFill(payload);
  if (!fill) return null;
  return { path: "/brain-dump", fill, save: false };
}

export function captureSelector(): string {
  return ".capture textarea";
}
