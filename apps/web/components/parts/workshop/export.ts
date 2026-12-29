import { word } from "../../../lib/parts/workshop/word";
import type { Preview } from "../../../lib/parts/workshop/model";

function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export async function download(view: Preview, kind: "Word" | "Picture") {
  const lines = [view.title, ...view.lines];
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
  const rows: string[] = [];
  for (const text of lines) {
    c.font = "40px sans-serif";
    let row = "";
    for (const char of text) {
      if (c.measureText(row + char).width > 1040) {
        rows.push(row);
        row = "";
      }
      row += char;
    }
    rows.push(row);
  }
  canvas.height = Math.max(1754, 200 + rows.length * 62);
  if (canvas.height > 16000) throw Error();
  c.fillStyle = "white";
  c.fillRect(0, 0, 1240, canvas.height);
  c.fillStyle = "midnightblue";
  c.font = "40px sans-serif";
  rows.forEach((s, i) => {
    const rtl = /[א-ת]/.test(s);
    c.direction = rtl ? "rtl" : "ltr";
    c.fillText(s, rtl ? 1140 : 100, 130 + i * 62);
  });
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
  if (!blob) throw Error();
  save(blob, "Workshop.png");
}
