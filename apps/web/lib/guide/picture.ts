// 512 KiB at flowRoute. Base64 of 370 KiB leaves over 18 KiB for the goal and steps.
export const maxBytes = 370 * 1024;
export const maxSide = 4096;
export const prefix = "data:image/png;base64,";
export const maxEncoded = 4 * Math.floor(maxBytes / 3);

/** A fresh opaque canvas strips source metadata. Keep pixels before sacrificing resolution. */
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
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      if (scale === Math.min(1, maxSide / Math.max(width, height))) {
        const png = canvas.toDataURL("image/png");
        if (png.startsWith(prefix) && png.length <= prefix.length + maxEncoded) return png;
      }
      for (const quality of [0.92, 0.82, 0.72, 0.62, 0.52, 0.42, 0.32]) {
        const jpeg = canvas.toDataURL("image/jpeg", quality);
        if (jpeg.startsWith("data:image/jpeg;base64,") && jpeg.length <= 23 + maxEncoded)
          return jpeg;
      }
      scale *= 0.88;
    } while (Math.max(canvas.width, canvas.height) > 256);
    throw Error();
  } finally {
    canvas.width = 0;
  }
}
