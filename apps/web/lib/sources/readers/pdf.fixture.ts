// ASCII-only fixtures. Offsets and stream lengths are byte counts. No external files.
export function pdf(pages: string[]) {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + 2 * i} 0 R`).join(" ")}] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  for (const text of pages) {
    // Keep even the boundary cases inside the media box. PDF.js clips off-page glyphs.
    const scale = Math.min(100, 4000 / text.length);
    const runs = text.match(/.{1,10000}/g)?.map((run) => `(${run}) Tj`).join(" ");
    const content = text ? `BT /F1 12 Tf ${scale} Tz 40 700 Td ${runs} ET` : "";
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${objects.length + 2} 0 R >>`,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`
    );
  }
  let body = "%PDF-1.7\n";
  let table = "0000000000 65535 f \n";
  for (const [i, object] of objects.entries()) {
    table += `${String(body.length).padStart(10, "0")} 00000 n \n`;
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
  }
  return input(`${body}xref\n0 ${objects.length + 1}\n${table}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`);
}

export function input(value: string) {
  const bytes = new TextEncoder().encode(value);
  return { size: bytes.length, bytes };
}
