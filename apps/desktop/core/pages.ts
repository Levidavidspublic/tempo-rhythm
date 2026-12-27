import { LOCAL_SCHEME } from "./urls";

const STYLE = `
  :root { color-scheme: light dark; }
  body { font-family: sans-serif; margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f6f3ee; color: #1d1a16; }
  main { width: min(32rem, calc(100vw - 2rem)); background: #fff; padding: 1.5rem; border-radius: 12px; box-shadow: 0 8px 24px rgb(0 0 0 / 8%); }
  h1 { font-size: 1.4rem; margin: 0 0 0.5rem; }
  p { line-height: 1.45; }
  label { display: block; margin: 1rem 0 0.35rem; }
  input { width: 100%; box-sizing: border-box; padding: 0.6rem; font: inherit; }
  .row { display: flex; flex-wrap: wrap; gap: 0.6rem; margin-top: 1rem; }
  button, a.button { font: inherit; padding: 0.55rem 0.9rem; border-radius: 8px; border: 1px solid #1d1a16; background: #1d1a16; color: #fff; text-decoration: none; cursor: pointer; }
  button.secondary, a.secondary { background: #fff; color: #1d1a16; }
  .note { color: #5c564e; font-size: 0.95rem; }
`;

function page(title: string, body: string): string {
	return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data:; form-action ${LOCAL_SCHEME}:;">
  <title>${title}</title>
  <style>${STYLE}</style>
</head>
<body>
  <main>${body}</main>
</body>
</html>`;
}

export function firstStartPage(error = ""): string {
	const note = error ? `<p class="note">${escapeHtml(error)}</p>` : "";
	return page(
		"Tempo Flow",
		`<h1>Welcome to Tempo Flow</h1>
    <p>The shell opens Tempo from a server. Pick one to start.</p>
    ${note}
    <div class="row">
      <a class="button" href="${LOCAL_SCHEME}://choose?mode=hosted">Use Tempo Flow</a>
    </div>
    <form action="${LOCAL_SCHEME}://choose" method="get">
      <input type="hidden" name="mode" value="own">
      <label for="address">Use my own server</label>
      <input id="address" name="address" placeholder="https://example.com" autocomplete="off">
      <p class="note">The address must be https, or this same computer.</p>
      <div class="row"><button type="submit">Use my own server</button></div>
    </form>`,
	);
}

export function offlinePage(): string {
	return page(
		"No connection",
		`<h1>No connection right now</h1>
    <p>Tempo cannot reach the server. This page will try again by itself. Anything you already typed stays in the window when the page comes back.</p>
    <p class="note">Trying again in a few seconds.</p>
    <script>setTimeout(() => { location.href = "${LOCAL_SCHEME}://retry"; }, 4000);</script>`,
	);
}

export function updatePage(href: string): string {
	return page(
		"A new version is here",
		`<h1>A new version is here</h1>
    <p>This copy cannot install the update by itself. You can open the download page.</p>
    <div class="row"><a class="button" href="${escapeHtml(href)}">Open the download page</a></div>`,
	);
}

export function shortcutPage(current: string | null): string {
	const value = current ?? "";
	return page(
		"Quick capture shortcut",
		`<h1>Quick capture shortcut</h1>
    <p>This key combination works from any program. Leave it empty to turn it off.</p>
    <form action="${LOCAL_SCHEME}://shortcut" method="get">
      <label for="keys">Shortcut</label>
      <input id="keys" name="keys" value="${escapeHtml(value)}" placeholder="CommandOrControl+Shift+Space" autocomplete="off">
      <div class="row">
        <button type="submit">Save</button>
        <button class="secondary" type="submit" name="keys" value="">Turn off</button>
      </div>
    </form>`,
	);
}

export function capturePage(): string {
	return page(
		"Quick capture",
		`<h1>Quick capture</h1>
    <p>Write a thought. It stays here until you send it.</p>
    <form action="${LOCAL_SCHEME}://capture" method="get">
      <label for="text">Note</label>
      <input id="text" name="text" autocomplete="off">
      <div class="row"><button type="submit">Send to Tempo</button></div>
    </form>`,
	);
}

function escapeHtml(value: string): string {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;");
}
