import { tempoWaveColors, tempoWaveColorsDark } from "@tempo/ui/theme";
import type { Status } from "../../../lib/parts/switchboard/catalog";

// This standalone HTML response has no global stylesheet.
function palette(c: typeof tempoWaveColors | typeof tempoWaveColorsDark) {
  return `:root{--tp-paper:${c.paper};--tp-ink:${c.ink};--tp-ink-muted:${c.inkMuted};
    --tp-line:${c.line};--tp-accent:${c.accent};--tp-on-accent:${c.onAccent};--tp-caution:${c.caution}}`;
}

const style = `
${palette(tempoWaveColors)}
@media(prefers-color-scheme:dark){${palette(tempoWaveColorsDark)}}
*{box-sizing:border-box}
body{margin:0;color:var(--tp-ink);background:var(--tp-paper);font:1.125rem/1.5 system-ui,sans-serif}
main{max-width:52rem;margin:auto;padding:clamp(1rem,5vw,4rem) 1.25rem 4rem}
header{display:flex;align-items:center;gap:1rem;border-block-start:5px solid;padding-block-start:1.25rem}
svg{width:clamp(4rem,12vw,7rem);flex:none}
h1{font:600 clamp(2rem,6vw,3.8rem)/1.15 Georgia,serif;margin:0;letter-spacing:-.03em}
h2{font-size:1.25rem;margin:1.6rem 0 .45rem}
p{margin:.5rem 0}
a{display:inline-block;background:var(--tp-accent);color:var(--tp-on-accent);padding:.75rem 1rem;margin:.5rem 0;border-radius:.3rem;font-weight:600}
:is(summary,a):focus-visible{outline:3px solid var(--tp-caution);outline-offset:4px}
details{border-block-start:1px solid var(--tp-line);padding-block:.3rem}
details:last-of-type{border-block-end:1px solid var(--tp-line)}
summary{cursor:pointer;padding-block:.8rem;font-weight:650}
summary:hover{text-decoration:underline}
summary span{float:inline-end;margin-inline-start:.5rem}
small{display:block;font:400 1.125rem/1.5 system-ui;color:var(--tp-ink-muted);clear:both}
dl{margin:.75rem 0}
dl div{display:flex;justify-content:space-between;align-items:baseline;gap:.7rem;padding-block:.4rem}
dd{margin:0;font-weight:650}
dt{min-width:0}
code{font:1.125rem/1.4 monospace;overflow-wrap:anywhere;direction:ltr;unicode-bidi:isolate}
section{padding-block:1rem}
p,small,dt,section{unicode-bidi:plaintext}
@media(max-width:30rem){dl div{display:block}dd{color:var(--tp-accent)}}
`;
const print = `<svg aria-hidden="true" viewBox="0 0 100 90" fill="currentColor">
<circle cx="65" cy="28" r="22"/><path fill="var(--tp-paper)" d="M5 77 40 14 92 77Z"/>
<path d="M0 78Q20 59 40 19L84 76 57 59 41 34 31 51 24 53 18 67ZM30 71 42 45 64 77 46 64 40 55Z"/>
<path stroke="currentColor" stroke-width="2" d="M2 82Q22 76 50 82T99 82M18 88Q37 83 63 88"/>
</svg>`;

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function item(row: Status) {
  return `<details name="part"><summary><span>${row.on ? "On" : "Off"}</span>${escapeHtml(row.name)}
    <small>${escapeHtml(row.last)}</small></summary>
    <section><strong>Build switch</strong><br><code>${escapeHtml(row.flag).replaceAll("_", "_<wbr>")}</code>
    <p>Contract · ${escapeHtml(row.contract ?? "ID unknown")}<br>Paid service · ${row.paid ? "Yes" : "No"}</p>
    <dl>${row.checks.map(check => `<div><dt><code>${escapeHtml(check.name)}</code>${check.optional ? " (optional)" : ""}</dt><dd>${check.set ? "SET" : "UNSET"}</dd></div>`).join("")}</dl>
    <p><strong>Try this</strong> · ${escapeHtml(row.step)}</p>
    <p>Kit check · ${escapeHtml(row.kitProof)}</p></section></details>`;
}

export function page(rows: Status[], rtl = false) {
  const count = rows.filter(row => row.on).length;
  return `<!doctype html><html lang="en" dir="${rtl ? "rtl" : "ltr"}"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Switchboard · Tempo</title><style>${style}</style></head>
    <body><main><header>${print}<div>Tempo · Owner<h1>Switchboard</h1></div></header>
    ${rows.length ? `<p>${count} of ${rows.length} parts switched on in this build.</p>
    <p>Open a part to check its settings. Changes need a new build.</p>
    <a href="?names" download="tempo-settings.txt">Download all required names</a>
    <p>For everything on. No values or optional settings.</p>
    <h2>Parts and last site checks</h2>${rows.map(item).join("")}` : "<p>No parts listed yet.</p>"}
    </main></body></html>`;
}
