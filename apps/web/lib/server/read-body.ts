/**
 * Reads a request body as text, up to `maxBytes` real bytes, and stops reading past that.
 * Returns null when the body is larger, or when it cannot be read to its end. Used before any
 * authentication, so an anonymous caller cannot make a route buffer a large body.
 * `cut`: gets what arrived up to `maxBytes` when the answer is null, and whether the body broke off.
 */
export async function readBodyLimited(
  request: Request,
  maxBytes: number,
  cut?: (arrived: string, broke: boolean) => void
): Promise<string | null> {
  const declared = Number(request.headers.get("content-length"));
  if (!cut && Number.isFinite(declared) && declared > maxBytes) {
    return null;
  }
  if (!request.body) {
    return "";
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  const text = () => {
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return new TextDecoder().decode(bytes);
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (total + value.byteLength > maxBytes) {
        if (cut) {
          chunks.push(value.subarray(0, maxBytes - total));
          total = maxBytes;
          cut(text(), false);
        }
        await reader.cancel();
        return null;
      }
      total += value.byteLength;
      chunks.push(value);
    }
  } catch {
    // The body broke off before its end, for example the caller went away mid-send.
    cut?.(text(), true);
    return null;
  } finally {
    reader.releaseLock();
  }
  return text();
}
