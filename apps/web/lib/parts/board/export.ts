// A single JPEG image on one PDF page. Offsets and stream lengths are bytes.
export function pdf(jpeg: Uint8Array, width: number, height: number) {
  const parts: BlobPart[] = [];
  const offsets: number[] = [];
  let size = 0;
  function add(data: string | Uint8Array) {
    const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
    parts.push(bytes.slice().buffer);
    size += bytes.length;
  }
  function object(value: string) {
    offsets.push(size);
    add(`${offsets.length} 0 obj\n<< ${value} >>\n`);
  }
  const scale = Math.min(842 / height, 595 / width);
  const w = Math.round(width * scale),
    h = Math.round(height * scale);
  add("%PDF-1.4\n");
  object("/Type /Catalog /Pages 2 0 R");
  add("endobj\n");
  object("/Type /Pages /Kids [3 0 R] /Count 1");
  add("endobj\n");
  object(
    `/Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Ink 4 0 R >> >> /Contents 5 0 R`
  );
  add("endobj\n");
  object(
    `/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length}`
  );
  add("stream\n");
  add(jpeg);
  add("\nendstream\nendobj\n");
  const paint = `q ${w} 0 0 ${h} 0 0 cm /Ink Do Q\n`;
  object("/Length " + paint.length);
  add("stream\n" + paint + "endstream\nendobj\n");
  const start = size;
  add("xref\n0 6\n0000000000 65535 f \n");
  for (const n of offsets) add(String(n).padStart(10, "0") + " 00000 n \n");
  add(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}

export async function download(svg: SVGSVGElement, format: "png" | "pdf") {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  for (const node of copy.querySelectorAll("[data-guide]")) node.remove();
  copy.removeAttribute("style");
  const bounds = svg.querySelector<SVGGElement>("[data-content]")?.getBBox() ?? svg.getBBox();
  const left = Math.min(0, bounds.x - 12),
    top = Math.min(0, bounds.y - 12);
  const width = Math.ceil(Math.max(320, bounds.x + bounds.width + 12) - left);
  const height = Math.ceil(Math.max(420, bounds.y + bounds.height + 12) - top);
  copy.setAttribute("viewBox", [left, top, width, height].join(" "));
  copy.setAttribute("width", String(width));
  copy.setAttribute("height", String(height));
  const image = new Image();
  image.src = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(copy)], { type: "image/svg+xml" })
  );
  try {
    await image.decode();
    const canvas = document.createElement("canvas");
    const scale = Math.min(2, 4096 / Math.max(width, height));
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No picture");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const file = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject()),
        format === "png" ? "image/png" : "image/jpeg",
        0.96
      )
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      format === "png"
        ? file
        : pdf(new Uint8Array(await file.arrayBuffer()), canvas.width, canvas.height)
    );
    a.download = "board." + format;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  } finally {
    URL.revokeObjectURL(image.src);
  }
}
