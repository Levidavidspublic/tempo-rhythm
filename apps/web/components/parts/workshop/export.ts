import { tableRows, word } from "../../../lib/parts/workshop/word";
import type { Preview } from "../../../lib/parts/workshop/model";

function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export async function download(view: Preview, kind: "Word" | "Picture") {
  if (kind === "Word") {
    save(
      new Blob([word(view)], {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      }),
      "Workshop.docx"
    );
    return;
  }
  const canvas = document.createElement("canvas");
  canvas.width = 1240;
  const c = canvas.getContext("2d");
  if (!c) throw Error();
  const draw: (() => void)[] = [];
  let y = 90;
  function row(cells: string[], size: number, heading = false, table = false) {
    if (!c) return;
    const width = 1040 / cells.length;
    const padding = table ? Math.min(16, width / 8) : 0;
    const available = width - padding * 2;
    const step = Math.ceil(size * 1.45);
    const top = y;
    const columns = cells.map((text, i) => {
      const font = (heading || (table && !i) ? "bold " : "") + size + "px sans-serif";
      c.font = font;
      const lines: string[] = [];
      let current = "";
      for (const token of text.split(/(\s+)/u)) {
        if (c.measureText(current + token).width > available) {
          if (current.trim()) lines.push(current.trimEnd());
          current = "";
          if (!token.trim()) continue;
        }
        if (c.measureText(token).width <= available) current += token;
        else {
          for (const char of token) {
            if (current && c.measureText(current + char).width > available) {
              lines.push(current);
              current = "";
            }
            current += char;
          }
        }
      }
      lines.push(current.trimEnd());
      return { font, lines, rtl: /^[^a-zא-ת]*[א-ת]/i.test(text) };
    });
    const height = Math.max(...columns.map((col) => col.lines.length)) * step + 2 * padding;
    draw.push(() =>
      columns.forEach(({ font, lines, rtl }, i) => {
        const left = 100 + i * width;
        if (table) c.strokeRect(left, top, width, height);
        c.font = font;
        c.direction = rtl ? "rtl" : "ltr";
        const x = rtl ? left + width - padding : left + padding;
        for (const [j, line] of lines.entries()) {
          c.fillText(line, x, top + padding + size + j * step, available);
        }
      })
    );
    y += height + (table ? 0 : 14);
  }
  row([view.title], 62, true);
  y += 24;
  const rows = tableRows(view);
  if (rows) {
    for (const cells of rows) row(cells, 36, false, true);
  } else
    view.lines.forEach((line, i) => {
      const heading = view.headings.includes(i);
      row([line], heading ? 48 : 40, heading);
    });
  if (y + 90 > 16000) throw Error();
  canvas.height = Math.max(1754, y + 90);
  c.fillStyle = "white";
  c.fillRect(0, 0, 1240, canvas.height);
  c.fillStyle = c.strokeStyle = "midnightblue";
  for (const paint of draw) paint();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
  if (!blob) throw Error();
  save(blob, "Workshop.png");
}
