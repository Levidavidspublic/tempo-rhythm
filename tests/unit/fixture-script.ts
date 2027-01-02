import type { Page } from "@playwright/test";

// Keep a single compressed copy in each isolated suite. Passing a multi-MB
// bundle as a string through Playwright serializes it on every fresh page.
let last = "";
let encoded = "";
export async function fixtureScript(page: Page, source: string, type = "module") {
  if (last !== source) {
    encoded = Buffer.from(Bun.gzipSync(source)).toString("base64");
    last = source;
  }
  await page.evaluate(async ({ encoded, type }) => {
    const bytes = (Uint8Array as typeof Uint8Array & { fromBase64(s: string): Uint8Array<ArrayBuffer> }).fromBase64(encoded);
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    const script = document.createElement("script");
    script.type = type;
    script.textContent = await new Response(stream).text();
    let error: Event | string | null = null;
    script.onerror = (event) => { error = event; };
    document.head.appendChild(script);
    if (error) throw error;
  }, { encoded, type });
}
