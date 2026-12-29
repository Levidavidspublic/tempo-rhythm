import type { Preview } from "./model";

// Store the three small OOXML parts without compression. No external relationships.
function archive(files: Record<string, string>) {
  const encoder = new TextEncoder();
  const local: number[] = [],
    directory: number[] = [];
  const short = (n: number) => [n & 255, (n >>> 8) & 255];
  const long = (n: number) => [...short(n), ...short(n >>> 16)];
  for (const [path, xml] of Object.entries(files)) {
    const name = encoder.encode(path);
    const bytes = encoder.encode(xml);
    let crc = -1;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    const fields = [
      ...short(20),
      ...short(0),
      ...short(0),
      ...short(0),
      ...short(33),
      ...long(~crc),
      ...long(bytes.length),
      ...long(bytes.length),
      ...short(name.length),
      ...short(0),
    ];
    directory.push(
      ...long(0x02014b50),
      ...short(20),
      ...fields,
      ...short(0),
      ...short(0),
      ...short(0),
      ...long(0),
      ...long(local.length),
      ...name
    );
    local.push(...long(0x04034b50), ...fields, ...name);
    for (const byte of bytes) local.push(byte);
  }
  const count = Object.keys(files).length;
  return new Uint8Array([
    ...local,
    ...directory,
    ...long(0x06054b50),
    ...long(0),
    ...short(count),
    ...short(count),
    ...long(directory.length),
    ...long(local.length),
    ...short(0),
  ]);
}
export function word(view: Preview) {
  const ns = "http://schemas.openxmlformats.org";
  const xml = [view.title, ...view.lines]
    .map((s, i) => {
      const text = s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
      const rtl = /[א-ת]/.test(s);
      const heading = i === 0 || view.headings.includes(i - 1);
      const size = i === 0 || view.format === "Sign" ? 44 : heading ? 32 : 28;
      const page = view.format === "Slides" && i > 1;
      return `<w:p><w:pPr>${page ? "<w:pageBreakBefore/>" : ""}${rtl ? "<w:bidi/>" : ""}<w:spacing w:after="240"/></w:pPr><w:r><w:rPr>${heading ? "<w:b/>" : ""}<w:color w:val="191970"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/>${rtl ? "<w:rtl/>" : ""}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
    })
    .join("");
  return archive({
    "[Content_Types].xml": `<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    "_rels/.rels": `<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    "word/document.xml": `<w:document xmlns:w="${ns}/wordprocessingml/2006/main"><w:body>${xml}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>`,
  });
}
