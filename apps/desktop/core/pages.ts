const STYLE = `
  :root { color-scheme: light dark; }
  body { font-family: sans-serif; margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f6f3ee; color: #1d1a16; }
  main { width: min(32rem, calc(100vw - 2rem)); background: #fff; padding: 1.5rem; border-radius: 12px; box-shadow: 0 8px 24px rgb(0 0 0 / 8%); }
  main { box-sizing: border-box; }
  h1 { font-size: 1.4rem; margin: 0 0 0.5rem; }
  p { line-height: 1.45; }
  label { display: block; margin: 1rem 0 0.35rem; }
  input, textarea { width: 100%; box-sizing: border-box; padding: 0.6rem; font: inherit; }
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
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; form-action 'none';">
  <title>${title}</title>
  <style>${STYLE}</style>
</head>
<body>
  <main>${body}</main>
</body>
</html>`;
}

export function firstStartPage(error = "", canCancel = false): string {
  const note = error ? `<p class="note">${escapeHtml(error)}</p>` : "";
  return page(
    "Tempo Flow",
    `<h1>Welcome to Tempo Flow</h1>
    <p>The shell opens Tempo from a server. Pick one to start.</p>
    ${note}
    <div class="row">
      <button id="hosted">Use Tempo Flow</button>
    </div>
    <form>
      <input type="hidden" name="mode" value="own">
      <label for="address">Use my own server</label>
      <input id="address" name="address" placeholder="https://example.com" autocomplete="off">
      <p class="note">The address must be https, or this same computer.</p>
      <div class="row"><button type="submit">Use my own server</button>${canCancel ? '<button type="button" id="cancel">Cancel</button>' : ""}</div>
    </form>`
  );
}

export function offlinePage(): string {
  return page(
    "No connection",
    `<h1>No connection right now</h1>
    <p>Tempo cannot reach the server. This page will try again by itself.</p>
    <p class="note">Trying again in a few seconds.</p>
`
  );
}

export function shortcutPage(current: string | null): string {
  const value = current ?? "";
  return page(
    "Quick capture shortcut",
    `<h1>Quick capture shortcut</h1>
    <p>This key combination works from any program. Leave it empty to turn it off.</p>
    <form>
      <label for="keys">Shortcut</label>
      <input id="keys" name="keys" value="${escapeHtml(value)}" placeholder="CommandOrControl+Shift+Space" autocomplete="off">
      <div class="row">
        <button type="submit">Save</button>
        <button class="secondary" type="button" id="off">Turn off</button>
      </div>
    </form>`
  );
}

export function capturePage(): string {
  return page(
    "Quick capture",
    `<h1>Quick capture</h1>
    <p id="status" role="status">Checking your account…</p>
    <div id="claim" hidden>Words typed before you signed in. Are they yours?
      <button type="button" id="yes">Yes</button>
      <button type="button" id="decline">Not mine</button>
    </div>
    <form>
      <label for="text">Note</label>
      <textarea id="text" rows="5" autocomplete="off" spellcheck="false" disabled></textarea>
      <div class="row"><button id="send" type="submit" disabled>Save to Pages</button><button type="button" id="another" hidden>New note</button></div>
    </form>`
  );
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
