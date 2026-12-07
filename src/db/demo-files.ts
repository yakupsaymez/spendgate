/**
 * Small but valid invoice files for the demo seed, tests and E2E. Their bytes depend only on the
 * title, so the same title is the same file (one SHA-256) and different titles never collide.
 */

/** A one-page PDF (Helvetica, cross-reference offsets computed) printing `title`. */
export function demoPdf(title: string): Uint8Array<ArrayBuffer> {
  const text = title.replace(/[^A-Za-z0-9 .#_-]/g, "?");
  const content = `BT /F1 18 Tf 72 770 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] " +
      "/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((obj, i) => {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) body += `${String(o).padStart(10, "0")} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(body);
}

// 1×1 grey PNG; bytes after IEND are ignored by decoders, so a trailer makes each file unique.
const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

/** A renderable 1×1 PNG whose bytes carry `title` after the image end. */
export function demoPng(title: string): Uint8Array<ArrayBuffer> {
  const png = Uint8Array.from(Buffer.from(PNG_BASE64, "base64"));
  const tail = new TextEncoder().encode(title);
  const out = new Uint8Array(png.length + tail.length);
  out.set(png);
  out.set(tail, png.length);
  return out;
}
