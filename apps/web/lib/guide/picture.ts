// The shared route accepts 512 KiB including JSON and base64.
export const maxBytes = 340 * 1024;
export const maxSide = 1280;
export const prefix = "data:image/png;base64,";
export const maxEncoded = prefix.length + 4 * Math.ceil(maxBytes / 3);

/** Draw a new, opaque, metadata-free picture. Never create an object URL or a preview. */
export function picture(source: HTMLVideoElement | ImageBitmap) {
  const width = "videoWidth" in source ? source.videoWidth : source.width;
  const height = "videoHeight" in source ? source.videoHeight : source.height;
  if (!width || !height) throw Error();
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw Error();
  try {
    let scale = Math.min(1, maxSide / Math.max(width, height));
    do {
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/png");
      if (data.startsWith(prefix) && data.length <= maxEncoded) return data;
      scale *= 0.75;
    } while (Math.max(canvas.width, canvas.height) > 256);
    throw Error();
  } finally {
    canvas.width = 0;
  }
}
